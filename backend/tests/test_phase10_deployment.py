"""Phase 10 Deployment Config & Eval Protection Tests."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings, build_database_url, settings
from app.main import app
from app.routers import auth as auth_router

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent


def test_build_database_url_supports_render_database_url() -> None:
    cfg = Settings(
        database_url="postgres://user_x:pass_x@dpg-host.oregon-postgres.render.com:5432/twiggy_genie",
        _env_file=None,
    )
    url = build_database_url(cfg)
    assert url.drivername == "postgresql+psycopg"
    assert url.host == "dpg-host.oregon-postgres.render.com"
    assert url.database == "twiggy_genie"


def test_deployment_files_exist_without_secrets() -> None:
    render_yaml = (PROJECT_ROOT / "render.yaml").read_text(encoding="utf-8")
    vercel_json = (PROJECT_ROOT / "frontend" / "vercel.json").read_text(encoding="utf-8")
    fe_env = (PROJECT_ROOT / "frontend" / ".env.example").read_text(encoding="utf-8")

    assert "twiggy-genie-api" in render_yaml
    assert "twiggy-genie-db" in render_yaml
    assert "AIza" not in render_yaml and "AIza" not in fe_env
    assert '"/index.html"' in vercel_json
    assert "VITE_API_BASE_URL" in fe_env


def test_eval_token_rate_limit_and_disable_switch(mcp_test_client: TestClient, monkeypatch) -> None:
    auth_router._EVAL_RATE_BUCKETS.clear()

    # Disable switch returns 503 safely
    monkeypatch.setattr(settings, "eval_token_enabled", False)
    r_disabled = mcp_test_client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Chennai", "budget": 500},
    )
    assert r_disabled.status_code == 503

    # Rate limit of 1/min blocks second call from same IP with 429
    monkeypatch.setattr(settings, "eval_token_enabled", True)
    monkeypatch.setattr(settings, "eval_token_rate_limit_per_minute", 1)
    r_ok = mcp_test_client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Chennai", "budget": 500},
    )
    assert r_ok.status_code == 200
    r_limited = mcp_test_client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Chennai", "budget": 500},
    )
    assert r_limited.status_code == 429
    auth_router._EVAL_RATE_BUCKETS.clear()


def test_mcp_allows_render_hostname_and_unwraps_exception_group(monkeypatch) -> None:
    from app import mcp_server as mcp_mod
    from app.services import agent as agent_service

    # In-process ASGI app is wired by app.main
    assert agent_service._inprocess_asgi_app is app

    # RENDER_EXTERNAL_HOSTNAME and PUBLIC_BASE_URL host are allowed in MCP TransportSecurity
    monkeypatch.setenv("RENDER_EXTERNAL_HOSTNAME", "twiggy-genie-api-ghgl.onrender.com")
    monkeypatch.setattr(settings, "public_base_url", "https://custom-host.onrender.com")
    asgi = mcp_mod.build_mcp_asgi_app()
    assert asgi is not None

    # ExceptionGroup unwrapping redacts secrets & tokens
    monkeypatch.setattr(settings, "gemini_api_key", "AIzaFakeSecretForRedactionTest123")
    eg = ExceptionGroup(
        "outer",
        [RuntimeError("Failed with Bearer super_secret_token_value and AIzaFakeSecretForRedactionTest123")],
    )
    unwrapped = agent_service._unwrap_exception_types_and_messages(eg)
    assert len(unwrapped) == 1
    assert "RuntimeError" in unwrapped[0]
    assert "super_secret_token_value" not in unwrapped[0]
    assert "AIzaFakeSecretForRedactionTest123" not in unwrapped[0]
    assert "[REDACTED]" in unwrapped[0]
