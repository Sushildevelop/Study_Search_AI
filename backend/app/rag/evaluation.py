"""Offline RAG evaluation against a human-labelled dataset.

Dataset: JSON Lines, one case per line (see ``backend/evaluation/README.md``)::

    {"id": "sci10-001", "question": "What is a balanced chemical equation?", "class_level": 10,
     "subject": "Science", "relevant_chunk_ids": ["<chunk_id>", ...], "answerable": true,
     "tags": ["en", "definition"]}

Two modes:
* ``retrieval`` — embeds and searches only (cheap): Recall@k, Precision@k, MRR, nDCG@k, latency.
* ``answer`` — the full orchestrator: adds abstention accuracy, citation precision/recall, grounded rate,
  tokens and end-to-end latency.

Relevance labels are chunk ids of *child* chunks. LLM-free metrics only: these numbers do not depend on a
judge model, so a change in them is a change in the system.
"""

from collections import defaultdict
from collections.abc import Awaitable, Callable
import json
import math
from pathlib import Path
import time

from pydantic import BaseModel, Field

from app.rag.retrieval import RetrievalFilters, resolve_subjects


class EvalCase(BaseModel):
    id: str
    question: str
    language: str | None = None
    class_level: int | None = Field(default=None, ge=1, le=12)
    subject: str | None = None
    book_id: str | None = None
    relevant_chunk_ids: list[str] = Field(default_factory=list)
    # False for questions the corpus cannot answer; the system should abstain on them.
    answerable: bool = True
    expected_answer: str | None = None
    tags: list[str] = Field(default_factory=list)


def load_dataset(path: str | Path) -> list[EvalCase]:
    cases = []
    for number, line in enumerate(Path(path).read_text(encoding="utf-8").splitlines(), start=1):
        if line.strip() and not line.lstrip().startswith("//"):
            try:
                cases.append(EvalCase.model_validate_json(line))
            except ValueError as exc:
                raise ValueError(f"{path}:{number}: invalid case: {exc}") from exc
    if not cases:
        raise ValueError(f"{path} contains no cases")
    return cases


# --- Metrics (binary relevance) ------------------------------------------------------------------------


def recall_at_k(ranked: list[str], relevant: set[str], k: int) -> float:
    return len(set(ranked[:k]) & relevant) / len(relevant) if relevant else 0.0


def precision_at_k(ranked: list[str], relevant: set[str], k: int) -> float:
    top = ranked[:k]
    return len(set(top) & relevant) / len(top) if top else 0.0


def reciprocal_rank(ranked: list[str], relevant: set[str]) -> float:
    for rank, chunk_id in enumerate(ranked, start=1):
        if chunk_id in relevant:
            return 1.0 / rank
    return 0.0


def ndcg_at_k(ranked: list[str], relevant: set[str], k: int) -> float:
    dcg = sum(1.0 / math.log2(rank + 1) for rank, chunk_id in enumerate(ranked[:k], start=1) if chunk_id in relevant)
    ideal = sum(1.0 / math.log2(rank + 1) for rank in range(1, min(len(relevant), k) + 1))
    return dcg / ideal if ideal else 0.0


def percentile(values: list[float], pct: float) -> float:
    """Nearest-rank percentile."""
    if not values:
        return 0.0
    ordered = sorted(values)
    return ordered[max(0, math.ceil(pct / 100 * len(ordered)) - 1)]


def _mean(values: list[float]) -> float:
    return round(sum(values) / len(values), 4) if values else 0.0


def _latency(values: list[float]) -> dict:
    return {f"p{p}": round(percentile(values, p), 1) for p in (50, 95, 99)}


# --- Runners -------------------------------------------------------------------------------------------

Retriever = Callable[[str, RetrievalFilters], Awaitable[list[str]]]


async def evaluate_retrieval(cases: list[EvalCase], retrieve: Retriever, *, k: int = 5) -> dict:
    """``retrieve`` returns ranked child chunk ids for a query. Unanswerable cases are skipped here."""
    rows: list[dict] = []
    latencies: list[float] = []
    for case in cases:
        if not case.answerable or not case.relevant_chunk_ids:
            continue
        filters = RetrievalFilters(class_level=case.class_level, subjects=await resolve_subjects(case.subject), book_id=case.book_id)
        started = time.perf_counter()
        ranked = await retrieve(case.question, filters)
        latencies.append((time.perf_counter() - started) * 1000)
        relevant = set(case.relevant_chunk_ids)
        rows.append({
            "id": case.id, "tags": case.tags,
            f"recall@{k}": recall_at_k(ranked, relevant, k), f"precision@{k}": precision_at_k(ranked, relevant, k),
            "mrr": reciprocal_rank(ranked, relevant), f"ndcg@{k}": ndcg_at_k(ranked, relevant, k),
        })
    metrics = [f"recall@{k}", f"precision@{k}", "mrr", f"ndcg@{k}"]
    return {
        "mode": "retrieval", "k": k, "cases": len(rows),
        "metrics": {name: _mean([row[name] for row in rows]) for name in metrics},
        "by_tag": _by_tag(rows, metrics),
        "latency_ms": _latency(latencies),
        "rows": rows,
    }


Answerer = Callable[[EvalCase], Awaitable[dict]]


async def evaluate_answers(cases: list[EvalCase], answer: Answerer) -> dict:
    """``answer`` returns {"abstained", "grounded", "cited_chunk_ids", "tokens"} for a case."""
    rows: list[dict] = []
    latencies: list[float] = []
    tokens = 0
    for case in cases:
        started = time.perf_counter()
        result = await answer(case)
        latencies.append((time.perf_counter() - started) * 1000)
        tokens += result.get("tokens", 0)
        cited = set(result.get("cited_chunk_ids", []))
        relevant = set(case.relevant_chunk_ids)
        row = {
            "id": case.id, "tags": case.tags, "answerable": case.answerable,
            "abstained": result["abstained"], "grounded": result["grounded"],
            # Correct behaviour: answer the answerable, abstain on the rest.
            "correct_abstention": float(result["abstained"] != case.answerable),
        }
        if case.answerable and relevant:
            row["citation_precision"] = len(cited & relevant) / len(cited) if cited else 0.0
            row["citation_recall"] = len(cited & relevant) / len(relevant)
        rows.append(row)
    answerable = [row for row in rows if row["answerable"]]
    unanswerable = [row for row in rows if not row["answerable"]]
    cited_rows = [row for row in rows if "citation_precision" in row]
    return {
        "mode": "answer", "cases": len(rows),
        "metrics": {
            "abstention_accuracy": _mean([row["correct_abstention"] for row in rows]),
            "answered_rate_on_answerable": _mean([float(not row["abstained"]) for row in answerable]),
            "abstained_rate_on_unanswerable": _mean([float(row["abstained"]) for row in unanswerable]),
            "grounded_rate_on_answerable": _mean([float(row["grounded"]) for row in answerable]),
            "citation_precision": _mean([row["citation_precision"] for row in cited_rows]),
            "citation_recall": _mean([row["citation_recall"] for row in cited_rows]),
        },
        "by_tag": _by_tag(rows, ["correct_abstention"]),
        "latency_ms": _latency(latencies),
        "tokens_total": tokens,
        "tokens_per_case": round(tokens / len(rows), 1) if rows else 0.0,
        "rows": rows,
    }


def _by_tag(rows: list[dict], metrics: list[str]) -> dict:
    grouped: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        for tag in row["tags"]:
            grouped[tag].append(row)
    return {tag: {"cases": len(items), **{m: _mean([r[m] for r in items if m in r]) for m in metrics}} for tag, items in sorted(grouped.items())}


def write_report(report: dict, path: str | Path) -> None:
    Path(path).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
