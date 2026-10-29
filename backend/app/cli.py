"""Operational commands.

    python -m app.cli create-admin --email admin@example.com --name "Site Admin"
    python -m app.cli billing-create-plan     # once per Razorpay account/mode; prints RAZORPAY_PRO_PLAN_ID
    python -m app.cli billing-reconcile       # re-sync subscriptions with Razorpay (also run by the billing worker)
    python -m app.cli sync-indexes            # after an upgrade that changes MongoDB indexes; run from one process
    python -m app.cli ncert-reingest [--book-id ID]   # re-chunk and re-embed documents (after a chunking or model change)
    python -m app.cli rag-search --query "What is photosynthesis?" [--class-level 10] [--subject Science]
    python -m app.cli rag-eval --dataset evaluation/ncert.jsonl --mode retrieval|answer [--k 5] [--out report.json]

The admin password is read from the ADMIN_PASSWORD environment variable or prompted for interactively.
"""

import argparse
import asyncio
import json
from getpass import getpass
import os
import sys

from pydantic import TypeAdapter, ValidationError
from pymongo.errors import OperationFailure

from app.core.config import settings
from app.core.database import close_mongodb, connect_mongodb, sync_indexes
from app.core.exceptions import AppError
from app.schemas.auth import FullName, NewPassword, NormalizedEmail
from app.services.billing.plans import pro_plan
from app.services.billing.razorpay import RazorpayError, close_razorpay_client, get_razorpay_client
from app.services.billing.subscriptions import reconcile_subscriptions
from app.services.users import create_initial_admin


def _read_password() -> str:
    password = os.environ.get("ADMIN_PASSWORD")
    if password:
        return password
    if not sys.stdin.isatty():
        raise SystemExit("Set ADMIN_PASSWORD when running non-interactively.")
    password = getpass("Password: ")
    if password != getpass("Confirm password: "):
        raise SystemExit("Passwords do not match.")
    return password


async def _create_admin(email: str, name: str, password: str) -> None:
    await connect_mongodb()
    try:
        user = await create_initial_admin(email, name, password)
        print(f"Admin account created: {user.email}")
    except AppError as exc:
        raise SystemExit(exc.detail) from exc
    finally:
        await close_mongodb()


async def _billing_create_plan() -> None:
    if not (settings.razorpay_key_id and settings.razorpay_key_secret):
        raise SystemExit("Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET first.")
    plan = pro_plan()
    try:
        created = await get_razorpay_client().create_plan(
            name=f"{settings.app_name} {plan.name}",
            amount_paise=plan.amount_paise,
            currency=plan.currency,
            description=plan.description,
        )
    except RazorpayError as exc:
        raise SystemExit(f"Razorpay rejected the plan: {exc.message}") from exc
    finally:
        await close_razorpay_client()
    print(f"Created Razorpay plan for {plan.amount_paise / 100:.2f} {plan.currency}/month.")
    print(f"RAZORPAY_PRO_PLAN_ID={created['id']}")


async def _billing_reconcile() -> None:
    if not settings.billing_enabled:
        raise SystemExit("Billing is not configured.")
    await connect_mongodb()
    try:
        report = await reconcile_subscriptions()
        print(f"Checked {report.checked}, updated {report.updated}, "
              f"expired checkouts {report.expired_checkouts}, failed {report.failed}.")
    finally:
        await close_razorpay_client()
        await close_mongodb()


async def _ncert_reingest(book_id: str | None) -> None:
    """Queue a fresh ingestion job for every document (or one book's). The worker rebuilds both stores."""
    from beanie import PydanticObjectId

    from app.ingestion.queue import enqueue_ingestion_job
    from app.models.ncert import IngestionJob, IngestionStatus, NCERTDocument

    await connect_mongodb()
    try:
        filters = [NCERTDocument.ingestion_status != IngestionStatus.PROCESSING]
        if book_id:
            filters.append(NCERTDocument.book_id == PydanticObjectId(book_id))
        documents = await NCERTDocument.find(*filters).to_list()
        for document in documents:
            job = await IngestionJob(book_id=document.book_id, document_id=document.id, requested_by="cli:ncert-reingest").insert()
            await enqueue_ingestion_job(str(job.id))
        print(f"Queued {len(documents)} documents for re-ingestion.")
    finally:
        await close_mongodb()


async def _rag_search(query: str, class_level: int | None, subject: str | None, k: int) -> None:
    """Print ranked chunk ids with a snippet: for labelling evaluation data and debugging retrieval."""
    from app.core.qdrant import close_qdrant
    from app.rag.retrieval import RetrievalFilters, resolve_subjects
    from app.rag.service import RAGService

    await connect_mongodb()
    try:
        filters = RetrievalFilters(class_level=class_level, subjects=await resolve_subjects(subject))
        result = await RAGService().retrieve(query, filters)
        for rank, candidate in enumerate(result.candidates[:k], start=1):
            dense = f"{candidate.dense_score:.3f}" if candidate.dense_score is not None else "  -  "
            print(f"{rank:2}. {candidate.chunk_id}  fused={candidate.fused_score:.4f} dense={dense} "
                  f"lexical_rank={candidate.lexical_rank or '-'}  p.{candidate.page_number}  {candidate.book_name}")
            print(f"    {candidate.content[:160]}")
        print(f"embed {result.embed_ms} ms, search {result.search_ms} ms, context {result.context_ms} ms")
    finally:
        await close_qdrant()
        await close_mongodb()


async def _rag_eval(dataset: str, mode: str, k: int, out: str | None) -> None:
    from app.agents.orchestrator import AgenticRAGOrchestrator
    from app.core.qdrant import close_qdrant
    from app.rag.evaluation import EvalCase, evaluate_answers, evaluate_retrieval, load_dataset, write_report
    from app.rag.service import RAGService

    cases = load_dataset(dataset)
    await connect_mongodb()
    try:
        if mode == "retrieval":
            rag = RAGService()

            async def retrieve(question, filters):
                return [candidate.chunk_id for candidate in (await rag.retrieve(question, filters)).candidates]

            report = await evaluate_retrieval(cases, retrieve, k=k)
        else:
            async def answer(case: EvalCase) -> dict:
                state = await AgenticRAGOrchestrator().run(
                    case.question, class_level=case.class_level, subject=case.subject,
                    language=case.language, book_id=case.book_id,
                )
                tokens = state.diagnostics.get("tokens", {})
                return {
                    "abstained": not state.evidence_found or state.stop_reason == "model_abstained",
                    "grounded": state.grounded,
                    "cited_chunk_ids": [citation.chunk_id for citation in state.citations],
                    "tokens": tokens.get("prompt", 0) + tokens.get("completion", 0),
                }

            report = await evaluate_answers(cases, answer)
    finally:
        await close_qdrant()
        await close_mongodb()
    summary = {key: value for key, value in report.items() if key not in {"rows", "by_tag"}}
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    if out:
        write_report(report, out)
        print(f"Full report written to {out}")


async def _sync_indexes() -> None:
    try:
        await sync_indexes()
    except OperationFailure as exc:
        message = (exc.details or {}).get("errmsg", str(exc))
        if exc.code == 11000:
            raise SystemExit(f"Duplicate rows block a unique index. Remove them and run again.\n{message}") from exc
        raise SystemExit(f"Index sync failed: {message}") from exc
    finally:
        await close_mongodb()
    print("MongoDB indexes match the models.")


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    create_admin = commands.add_parser("create-admin", help="Create an administrator account")
    create_admin.add_argument("--email", required=True)
    create_admin.add_argument("--name", required=True)
    commands.add_parser("billing-create-plan", help="Create the monthly Pro plan in Razorpay")
    commands.add_parser("billing-reconcile", help="Re-sync open subscriptions with Razorpay")
    commands.add_parser("sync-indexes", help="Drop changed MongoDB indexes and create the current ones")
    reingest = commands.add_parser("ncert-reingest", help="Queue documents for re-chunking and re-embedding")
    reingest.add_argument("--book-id")
    rag_search = commands.add_parser("rag-search", help="Show ranked chunks for a query (labelling, debugging)")
    rag_search.add_argument("--query", required=True)
    rag_search.add_argument("--class-level", type=int)
    rag_search.add_argument("--subject")
    rag_search.add_argument("--k", type=int, default=10)
    rag_eval = commands.add_parser("rag-eval", help="Evaluate retrieval or answers against a labelled dataset")
    rag_eval.add_argument("--dataset", required=True)
    rag_eval.add_argument("--mode", choices=["retrieval", "answer"], default="retrieval")
    rag_eval.add_argument("--k", type=int, default=5)
    rag_eval.add_argument("--out")
    args = parser.parse_args()

    if args.command == "billing-create-plan":
        asyncio.run(_billing_create_plan())
    elif args.command == "billing-reconcile":
        asyncio.run(_billing_reconcile())
    elif args.command == "sync-indexes":
        asyncio.run(_sync_indexes())
    elif args.command == "ncert-reingest":
        asyncio.run(_ncert_reingest(args.book_id))
    elif args.command == "rag-search":
        asyncio.run(_rag_search(args.query, args.class_level, args.subject, args.k))
    elif args.command == "rag-eval":
        asyncio.run(_rag_eval(args.dataset, args.mode, args.k, args.out))

    if args.command == "create-admin":
        try:
            email = TypeAdapter(NormalizedEmail).validate_python(args.email)
            name = TypeAdapter(FullName).validate_python(args.name)
            password = TypeAdapter(NewPassword).validate_python(_read_password())
        except ValidationError as exc:
            raise SystemExit(f"Invalid input: {exc.errors()[0]['msg']}") from exc
        asyncio.run(_create_admin(email, name, password))


if __name__ == "__main__":
    main()
