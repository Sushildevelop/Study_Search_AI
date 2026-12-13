"""Create an administrator account.

    python scripts/create_admin.py                                   # asks for email, name and password
    python scripts/create_admin.py --email admin@example.com --name "Site Admin"

Run from `backend/` with the same environment as the API (`.env`, MongoDB reachable). The password is read from the
ADMIN_PASSWORD environment variable or prompted for. This is a prompt-friendly wrapper around
`python -m app.cli create-admin`; validation and account creation live there.
"""

import argparse
from pathlib import Path
import sys

# Make `app` importable when this file is run directly rather than as a module.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import cli  # noqa: E402


def _ask(label: str) -> str:
    if not sys.stdin.isatty():
        raise SystemExit(f"Pass --{label.lower()} when running non-interactively.")
    value = input(f"{label}: ").strip()
    if not value:
        raise SystemExit(f"{label} is required.")
    return value


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a StudySearch AI administrator account.")
    parser.add_argument("--email")
    parser.add_argument("--name")
    args = parser.parse_args()

    email = args.email or _ask("Email")
    name = args.name or _ask("Name")
    sys.argv = [sys.argv[0], "create-admin", "--email", email, "--name", name]
    cli.main()


if __name__ == "__main__":
    main()
