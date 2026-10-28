"""Operational commands.

    python -m app.cli create-admin --email admin@example.com --name "Site Admin"
    python -m app.cli billing-create-plan     # once per Razorpay account/mode; prints RAZORPAY_PRO_PLAN_ID
    python -m app.cli billing-reconcile       # re-sync subscriptions with Razorpay (also run by the billing worker)
    python -m app.cli sync-indexes            # after an upgrade that changes MongoDB indexes; run from one process

The admin password is read from the ADMIN_PASSWORD environment variable or prompted for interactively.
"""

import argparse
import asyncio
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
    args = parser.parse_args()

    if args.command == "billing-create-plan":
        asyncio.run(_billing_create_plan())
    elif args.command == "billing-reconcile":
        asyncio.run(_billing_reconcile())
    elif args.command == "sync-indexes":
        asyncio.run(_sync_indexes())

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
