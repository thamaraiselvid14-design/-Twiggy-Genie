"""Stage 2 tests: public read-only catalog endpoints + safe JSON 503 error handlers."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.database import get_db
from app.main import app


def test_public_meta_returns_exact_seeded_allergens(mcp_test_client: TestClient) -> None:
    res = mcp_test_client.get("/api/public/meta")
    assert res.status_code == 200, res.text
    data = res.json()
    codes = {a["code"] for a in data["allergens"]}
    assert codes == {"dairy", "egg", "fish", "gluten", "peanut", "shellfish", "soy", "tree_nut"}
    assert "sesame" not in codes
    assert set(data["cities"]) == {
        "Bengaluru",
        "Chennai",
        "Delhi",
        "Hyderabad",
        "Mumbai",
        "Pune",
    }
    assert set(data["diets"]) == {"veg", "jain", "eggetarian", "nonveg"}


def test_public_stats_and_restaurants_return_real_db_data(mcp_test_client: TestClient) -> None:
    stats = mcp_test_client.get("/api/public/stats")
    assert stats.status_code == 200
    s = stats.json()
    assert s["total_restaurants"] == 120
    assert s["total_dishes"] == 3000
    assert s["total_cities"] == 6

    listing = mcp_test_client.get("/api/public/restaurants?city=Chennai&open_only=true&limit=10")
    assert listing.status_code == 200
    body = listing.json()
    assert body["count"] >= 1
    assert all(r["city"] == "Chennai" and r["is_open"] is True for r in body["restaurants"])
    assert all(r["description_is_untrusted_data"] is True for r in body["restaurants"])
    assert "user" not in body

    menu = mcp_test_client.get("/api/public/restaurants/R001")
    assert menu.status_code == 200
    m = menu.json()
    assert m["restaurant"]["id"] == "R001"
    assert len(m["dishes"]) == 25
    assert "is_safe_for_user" not in m["dishes"][0]


def test_public_invalid_city_and_missing_restaurant(mcp_test_client: TestClient) -> None:
    assert mcp_test_client.get("/api/public/restaurants?city=Atlantis").status_code == 422
    assert mcp_test_client.get("/api/public/restaurants/R999").status_code == 404


def test_missing_db_password_returns_safe_json_503_not_500(monkeypatch) -> None:
    """Prove Quick Eval & auth return JSON 503 (never bare 500) when DB_PASSWORD is unset."""
    monkeypatch.setattr(settings, "db_password", "")
    # Ensure no test override bypasses get_db()
    saved_overrides = dict(app.dependency_overrides)
    app.dependency_overrides.pop(get_db, None)
    try:
        tc = TestClient(app, raise_server_exceptions=False)
        for path, body in (
            ("/api/eval/token", {"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500}),
            ("/api/auth/login", {"email": "a@example.com", "password": "Password123!"}),
        ):
            r = tc.post(path, json=body)
            assert r.status_code == 503, f"{path}: expected 503, got {r.status_code} ({r.text})"
            payload = r.json()
            assert "DB_PASSWORD" in payload["detail"]
            assert "CHANGE_ME" not in payload["detail"]
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(saved_overrides)
