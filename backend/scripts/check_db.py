"""Small read-only script to verify PostgreSQL connectivity from the terminal.

Usage (from project root):
    backend\\.venv\\Scripts\\python.exe backend\\scripts\\check_db.py
"""

import sys
from pathlib import Path

# Add backend/ to Python import path so `from app...` works when run directly.
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.config import settings  # noqa: E402
from app.database import EXPECTED_DATABASE_NAME, check_db_connection  # noqa: E402


def main() -> int:
    if not settings.db_password or settings.db_password == "CHANGE_ME":
        print("NOT CONFIGURED: DB_PASSWORD is missing or still set to CHANGE_ME.")
        print("Next step: copy backend/.env.example to backend/.env")
        print("and set your local PostgreSQL password there (never share it in chat).")
        return 1

    try:
        info = check_db_connection()
    except Exception as exc:
        # Do NOT print settings.db_password or raw URL so secrets never leak.
        print(f"CONNECTION FAILED ({type(exc).__name__}): could not reach PostgreSQL.")
        print("Check that:")
        print(f"  1. PostgreSQL service is running on {settings.db_host}:{settings.db_port}")
        print(f"  2. The database '{EXPECTED_DATABASE_NAME}' exists")
        print("  3. DB_USER and DB_PASSWORD in backend/.env are correct")
        return 1

    print(f"SELECT 1 result: {info['select_1']}")
    print(f"SELECT current_database() result: {info['database']}")

    if info["select_1"] != 1 or not info["database_matches"]:
        print(
            f"ERROR: expected database '{EXPECTED_DATABASE_NAME}', "
            f"but connected to '{info['database']}'."
        )
        return 1

    print(f"CONNECTION OK! Verified database '{EXPECTED_DATABASE_NAME}'.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
