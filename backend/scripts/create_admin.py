"""Local CLI script to securely bootstrap a Twiggy Genie admin account.

There is intentionally NO public admin registration API endpoint.
Passwords are read via getpass (or ADMIN_INIT_PASSWORD env var) and hashed
with Argon2id — never hardcoded or printed.

Usage (from backend/):
    .\\.venv\\Scripts\\python.exe scripts\\create_admin.py --email admin@example.com --name "Platform Admin"
"""

from __future__ import annotations

import argparse
import getpass
import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import select  # noqa: E402

from app.database import SessionLocal, _require_password_configured  # noqa: E402
from app.models import User  # noqa: E402
from app.security import hash_password, normalize_city, normalize_email  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Create or promote a local admin account.")
    parser.add_argument("--email", required=True, help="Admin email address.")
    parser.add_argument("--name", default="Platform Admin", help="Admin display name.")
    parser.add_argument("--city", default="Bengaluru", help="Official city.")
    args = parser.parse_args()

    _require_password_configured()
    email = normalize_email(args.email)
    city = normalize_city(args.city)

    password = os.environ.get("ADMIN_INIT_PASSWORD") or getpass.getpass(
        "Enter admin password (min 10 characters): "
    )
    if len(password) < 10:
        print("ERROR: Admin password must be at least 10 characters.", file=sys.stderr)
        return 1

    with SessionLocal() as db:
        existing = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
        if existing is not None:
            existing.role = "admin"
            existing.is_active = True
            existing.password_hash = hash_password(password)
            existing.full_name = args.name
            db.commit()
            print(f"Updated existing account '{email}' to active admin.")
            return 0

        admin = User(
            email=email,
            password_hash=hash_password(password),
            full_name=args.name,
            is_eval_user=False,
            role="admin",
            is_active=True,
            city=city,
            diet="veg",
        )
        db.add(admin)
        db.commit()
        print(f"Created active admin account '{email}'.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
