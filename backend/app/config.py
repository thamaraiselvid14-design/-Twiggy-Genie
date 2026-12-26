"""Central configuration loaded from environment variables (and backend/.env).

We keep secrets like DB_PASSWORD, SECRET_KEY, and GEMINI_API_KEY out of Python
source code so they are never accidentally committed to GitHub or logged.
"""

from decimal import Decimal
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Application settings read from environment variables or backend/.env."""

    app_name: str = "Twiggy Genie API"
    app_env: str = "development"
    public_base_url: str = "http://127.0.0.1:8000"
    mcp_allowed_hosts: str = "127.0.0.1:*,localhost:*,[::1]:*"
    frontend_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # PostgreSQL settings (loaded from backend/.env; never hardcode passwords).
    # Production hosts (e.g. Render) may supply DATABASE_URL instead of discrete DB_* fields.
    database_url: str = ""
    db_host: str = "localhost"
    db_port: int = 5432
    db_name: str = "twiggy_genie"
    db_user: str = "postgres"
    db_password: str = ""

    # Secret key used for HMAC-SHA256 hashing of opaque Bearer tokens & approvals.
    secret_key: str = ""
    auth_token_ttl_hours: int = 24
    eval_token_ttl_hours: int = 24
    eval_token_enabled: bool = True
    eval_token_rate_limit_per_minute: int = 60

    # Gemini AI agent settings (server-side ONLY — never exposed to browser).
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_timeout_seconds: float = 30.0
    gemini_max_retries: int = 2
    agent_max_tool_calls_per_turn: int = 5
    order_approval_ttl_minutes: int = 5
    # Optional known pricing (None = do not invent cost estimates).
    gemini_input_cost_per_1m_usd: Decimal | None = None
    gemini_output_cost_per_1m_usd: Decimal | None = None

    # Approved configurable defaults (no hardcoded DB thresholds for money rules).
    default_delivery_fee_inr: Decimal = Decimal("0.00")
    simulator_enabled: bool = True
    simulator_step_seconds: int = 20
    confirmation_ttl_minutes: int = 10
    high_value_threshold_inr: Decimal = Decimal("2000.00")
    eta_road_factor: float = 1.3
    eta_speed_kmh: int = 20
    eta_pickup_buffer_minutes: int = 2

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


settings = Settings()


def build_database_url(cfg: Settings = settings) -> URL:
    """Safely build the SQLAlchemy URL object (supports DATABASE_URL or discrete DB_* fields)."""
    raw_url = (cfg.database_url or "").strip()
    if raw_url:
        parsed = make_url(raw_url)
        return parsed.set(drivername="postgresql+psycopg")
    return URL.create(
        drivername="postgresql+psycopg",
        username=cfg.db_user,
        password=cfg.db_password or None,
        host=cfg.db_host,
        port=cfg.db_port,
        database=cfg.db_name,
    )
