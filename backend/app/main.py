"""Twiggy Genie — FastAPI entry point (Phase 6: Commerce API + MCP Server + Gemini Agent)."""

from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError, ProgrammingError, SQLAlchemyError

from app.config import settings
from app.database import EXPECTED_DATABASE_NAME, check_db_connection
from app.mcp_server import build_mcp_asgi_app, mcp_server
from app.routers import admin, agent, auth, cart, orders, profile, public, restaurants
from app.services import agent as agent_service
from app.services.simulator import simulator

logger = logging.getLogger(__name__)

mcp_asgi_app = build_mcp_asgi_app()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Run MCP session manager + single-worker order simulator in one shared lifespan."""
    async with mcp_server.session_manager.run():
        simulator.start()
        try:
            yield
        finally:
            simulator.stop()


app = FastAPI(
    title=settings.app_name,
    version="0.6.0",
    description=(
        "Twiggy Commerce API, Official MCP Server (mcp==2.4.0 at /mcp), "
        "and Gemini AI Agent (Phase 6)."
    ),
    lifespan=lifespan,
)

cors_origins = [o.strip() for o in settings.frontend_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(public.router)
app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(profile.router)
app.include_router(restaurants.router)
app.include_router(cart.router)
app.include_router(orders.router)
app.include_router(agent.router)
agent_service._inprocess_asgi_app = app


@app.exception_handler(RuntimeError)
async def handle_runtime_config_error(_request: Request, exc: RuntimeError) -> JSONResponse:
    """Return safe JSON 503 when server config (e.g. DB_PASSWORD/SECRET_KEY) is missing."""
    logger.error("Server runtime configuration error: %s", exc)
    msg = str(exc)
    if "DB_PASSWORD" in msg:
        detail = (
            "Database is not configured on the server yet. "
            "Set DB_PASSWORD in backend/.env and restart the backend."
        )
    elif "SECRET_KEY" in msg:
        detail = (
            "Authentication secret is not configured on the server yet. "
            "Set SECRET_KEY in backend/.env and restart the backend."
        )
    else:
        detail = "Service is temporarily unavailable due to a server configuration error."
    return JSONResponse(status_code=503, content={"detail": detail})


@app.exception_handler(OperationalError)
async def handle_database_connection_error(
    _request: Request, exc: OperationalError
) -> JSONResponse:
    """Return 503 only for genuine database connectivity/operational failures."""
    logger.error("Database operational error (%s)", type(exc).__name__)
    return JSONResponse(
        status_code=503,
        content={
            "detail": (
                "Database connection is temporarily unavailable. "
                "Please verify PostgreSQL is running and backend/.env is configured."
            )
        },
    )


@app.exception_handler(ProgrammingError)
async def handle_database_schema_error(
    _request: Request, exc: ProgrammingError
) -> JSONResponse:
    """Never disguise missing tables/columns (unapplied migrations) as connection loss."""
    orig_code = getattr(getattr(exc, "orig", None), "sqlstate", None)
    logger.error("Database schema/query error (%s, sqlstate=%s)", type(exc).__name__, orig_code)
    if orig_code in ("42703", "42P01"):
        detail = (
            "Database schema is out of date. Run 'alembic upgrade head' in backend/ "
            "and restart the backend server."
        )
    else:
        detail = "Database query failed on the server. Check backend logs for details."
    return JSONResponse(status_code=500, content={"detail": detail})


@app.exception_handler(SQLAlchemyError)
async def handle_database_error(_request: Request, exc: SQLAlchemyError) -> JSONResponse:
    """Keep SQL internals in server logs and return a safe JSON error."""
    logger.error("Database error (%s)", type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected database error occurred. Check backend logs."},
    )


@app.get("/")
def root() -> dict[str, str]:
    """Simple welcome endpoint to confirm the API server is running."""
    return {
        "service": settings.app_name,
        "status": "running",
        "phase": "6",
        "mcp_endpoint": "/mcp",
    }


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness check: confirms FastAPI is responding (does not touch DB)."""
    return {"status": "ok"}


@app.get("/health/db")
def health_db() -> dict[str, str | int]:
    """Readiness check: confirms PostgreSQL responds and is `twiggy_genie`."""
    try:
        info = check_db_connection()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Database connection failed ({type(exc).__name__}). "
            "Check that PostgreSQL is running and backend/.env is configured.",
        ) from exc

    if info["select_1"] != 1 or not info["database_matches"]:
        expected_db = info.get("expected_database", EXPECTED_DATABASE_NAME)
        raise HTTPException(
            status_code=503,
            detail=(
                f"Connected database check failed: expected '{expected_db}', "
                f"got '{info['database']}'."
            ),
        )

    return {
        "status": "ok",
        "select_1": int(info["select_1"]),
        "database": str(info["database"]),
    }


# Mounted LAST so FastAPI routes (/, /health, /api/*, /docs) match first.
app.mount("/", mcp_asgi_app)
