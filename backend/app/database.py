"""PostgreSQL engine, session factory, and connectivity helper (SQLAlchemy 2.0 + Psycopg 3).

Phase 1 scope: connectivity check only (no application tables or migrations yet).
"""

from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import build_database_url, settings

EXPECTED_DATABASE_NAME = "twiggy_genie"


class Base(DeclarativeBase):
    """Base class that Phase 2 database models will inherit from."""


# SQLAlchemy 2.0 engine built with URL.create (driver: postgresql+psycopg).
# Creating the engine does NOT connect immediately; connections happen on demand.
engine = create_engine(
    build_database_url(settings),
    pool_pre_ping=True,  # checks stale connections before reusing them
)

# Session factory used by FastAPI requests via get_db().
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)


def _require_password_configured() -> None:
    """Fail fast with a safe message when neither DATABASE_URL nor DB_PASSWORD is set."""
    if (settings.database_url or "").strip():
        return
    if not settings.db_password or settings.db_password == "CHANGE_ME":
        raise RuntimeError(
            "DB_PASSWORD is not configured. Copy backend/.env.example to backend/.env "
            "and set your local PostgreSQL password there."
        )


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields one database session per request."""
    _require_password_configured()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_expected_database_name() -> str:
    """Return the expected database name (from DATABASE_URL when set, else DB_NAME/twiggy_genie)."""
    return build_database_url(settings).database or EXPECTED_DATABASE_NAME


def check_db_connection() -> dict[str, str | int | bool]:
    """Run harmless read-only checks against PostgreSQL.

    Executes both:
      1. SELECT 1
      2. SELECT current_database()
    Verifies the connected database name matches the configured database.
    Never returns or logs the password or raw connection URL.
    """
    _require_password_configured()
    expected_db = get_expected_database_name()
    with engine.connect() as conn:
        select_1_result = conn.execute(text("SELECT 1")).scalar_one()
        current_db = str(conn.execute(text("SELECT current_database()")).scalar_one())

    return {
        "select_1": int(select_1_result),
        "database": current_db,
        "expected_database": expected_db,
        "database_matches": current_db == expected_db,
    }
