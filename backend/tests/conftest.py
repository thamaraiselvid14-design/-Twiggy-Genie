"""Shared pytest fixtures for Twiggy Genie backend tests."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


@pytest.fixture(scope="session")
def mcp_test_client():
    """Single lifespan-managed TestClient shared across MCP & Agent test modules.

    `mcp==2.4.0`'s StreamableHTTPSessionManager can only enter `.run()` once per
    server instance, so sharing one session-scoped client lets both Phase 5 and
    Phase 6 test modules run together against the REAL `/mcp` ASGI server.
    """
    orig_secret = settings.secret_key
    orig_sim = settings.simulator_enabled
    settings.secret_key = "test-only-secret-key-not-for-production-32bytes"
    settings.simulator_enabled = False
    try:
        with TestClient(app, base_url="http://127.0.0.1:8000") as tc:
            yield tc
    finally:
        settings.secret_key = orig_secret
        settings.simulator_enabled = orig_sim
