"""Isolated Phase 3 integration tests (auth, profiles, eval tokens, user isolation).

How DB isolation works without touching/damaging development data:
- Each test runs inside an outer PostgreSQL transaction on `engine.connect()`.
- The FastAPI `get_db` dependency uses a SQLAlchemy Session bound to that
  connection with `join_transaction_mode="create_savepoint"`.
- When a route calls `db.commit()`, it only commits a SAVEPOINT inside the test.
- When the test finishes, the outer transaction rolls back cleanly — leaving
  ZERO test users or tokens in `twiggy_genie`!
"""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import engine, get_db
from app.main import app
from app.models import AuthToken, User
from app.security import hash_token


@pytest.fixture()
def db_session(monkeypatch):
    """Yield an isolated SQLAlchemy session that always rolls back after the test."""
    # Use a test-only secret key so tests work regardless of local .env SECRET_KEY.
    monkeypatch.setattr(settings, "secret_key", "test-only-secret-key-not-for-production-32bytes")
    monkeypatch.setattr(settings, "simulator_enabled", False)

    connection = engine.connect()
    outer_tx = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        outer_tx.rollback()
        connection.close()


@pytest.fixture()
def client(db_session: Session):
    """FastAPI TestClient wired to the isolated rollback session."""

    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        # Don't re-enter MCP StreamableHTTPSessionManager lifespan per test;
        # MCP lifespan & wire protocol are tested in tests/test_phase5_mcp.py.
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_db, None)


def _signup(client: TestClient, email: str, password: str = "SafePass!123", **overrides):
    body = {
        "email": email,
        "password": password,
        "full_name": "Test User",
        "city": "Bengaluru",
        "address_line": "12 MG Road",
        "lat": 12.9716,
        "lng": 77.5946,
        "diet": "veg",
        "allergens": ["peanuts", "milk"],
        "default_budget": "500.00",
    }
    body.update(overrides)
    return client.post("/api/auth/signup", json=body)


def test_signup_success_hashes_password_and_token(client: TestClient, db_session: Session) -> None:
    res = _signup(client, "alice@example.com")
    assert res.status_code == 201
    data = res.json()

    assert data["token_type"] == "bearer"
    assert isinstance(data["token"], str) and len(data["token"]) >= 32
    assert "password_hash" not in data["user"]
    assert "token_hash" not in data
    assert data["user"]["email"] == "alice@example.com"
    assert data["user"]["diet"] == "veg"
    # Synonyms normalized to canonical allergen codes.
    assert data["user"]["allergens"] == ["dairy", "peanut"]
    assert Decimal(str(data["user"]["default_budget"])) == Decimal("500.00")

    # Verify DB stores Argon2 hash (not plain password) and HMAC-SHA256 hash (not raw token).
    user_row = db_session.execute(
        select(User).where(User.email == "alice@example.com")
    ).scalar_one()
    assert user_row.password_hash != "SafePass!123"
    assert user_row.password_hash.startswith("$argon2")

    token_row = db_session.execute(
        select(AuthToken).where(AuthToken.user_id == user_row.id)
    ).scalar_one()
    assert token_row.token_hash != data["token"]
    assert len(token_row.token_hash) == 64
    assert token_row.token_hash == hash_token(data["token"])


def test_signup_requires_explicit_diet(client: TestClient) -> None:
    res = client.post(
        "/api/auth/signup",
        json={
            "email": "nodiet@example.com",
            "password": "SafePass!123",
            "city": "Pune",
        },
    )
    assert res.status_code == 422


def test_signup_duplicate_email_rejected(client: TestClient) -> None:
    assert _signup(client, "dup@example.com").status_code == 201
    res = _signup(client, "DUP@example.com")
    assert res.status_code == 409


def test_login_success_and_wrong_password_rejected(client: TestClient) -> None:
    assert _signup(client, "bob@example.com", password="CorrectPassword!9").status_code == 201

    ok = client.post(
        "/api/auth/login",
        json={"email": "bob@example.com", "password": "CorrectPassword!9"},
    )
    assert ok.status_code == 200
    assert "token" in ok.json()
    assert "password_hash" not in ok.json()["user"]

    bad = client.post(
        "/api/auth/login",
        json={"email": "bob@example.com", "password": "WrongPassword!0"},
    )
    assert bad.status_code == 401
    assert bad.json()["detail"] == "Invalid email or password."


def test_missing_and_invalid_bearer_token_rejected(client: TestClient) -> None:
    missing = client.get("/api/profile/me")
    assert missing.status_code == 401

    invalid = client.get(
        "/api/profile/me",
        headers={"Authorization": "Bearer totally-not-a-valid-token"},
    )
    assert invalid.status_code == 401


def test_revoked_and_expired_token_rejected(client: TestClient, db_session: Session) -> None:
    signup_res = _signup(client, "charlie@example.com")
    token = signup_res.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Works before logout/expiry.
    assert client.get("/api/profile/me", headers=headers).status_code == 200

    # Simulate expiry directly inside the isolated rollback transaction.
    token_row = db_session.execute(
        select(AuthToken).where(AuthToken.token_hash == hash_token(token))
    ).scalar_one()
    token_row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db_session.flush()
    assert client.get("/api/profile/me", headers=headers).status_code == 401

    # Fresh login, then logout -> token is revoked.
    login_token = client.post(
        "/api/auth/login",
        json={"email": "charlie@example.com", "password": "SafePass!123"},
    ).json()["token"]
    login_headers = {"Authorization": f"Bearer {login_token}"}
    assert client.post("/api/auth/logout", headers=login_headers).status_code == 200
    assert client.get("/api/profile/me", headers=login_headers).status_code == 401


def test_eval_token_creates_fresh_user_and_supports_all_diets(
    client: TestClient, db_session: Session
) -> None:
    for diet in ("veg", "jain", "eggetarian", "nonveg"):
        res = client.post(
            "/api/eval/token",
            json={
                "diet": diet,
                "allergens": ["peanuts", "fish"],
                "city": "Chennai",
                "budget": 500,
            },
        )
        assert res.status_code == 200
        body = res.json()
        # Exact official contract: {"token": "..."}
        assert list(body.keys()) == ["token"]
        tok = body["token"]

        me = client.get("/api/profile/me", headers={"Authorization": f"Bearer {tok}"})
        assert me.status_code == 200
        profile = me.json()
        assert profile["is_eval_user"] is True
        assert profile["diet"] == diet
        assert profile["city"] == "Chennai"
        assert profile["allergens"] == ["fish", "peanut"]
        assert Decimal(str(profile["default_budget"])) == Decimal("500.00")

        # Raw token is never stored in DB.
        stored = db_session.execute(
            select(AuthToken).where(AuthToken.token_hash == hash_token(tok))
        ).scalar_one()
        assert stored.purpose == "eval"
        assert stored.token_hash != tok

    # Two calls create two separate fresh users.
    r1 = client.post("/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Chennai"})
    r2 = client.post("/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Chennai"})
    id1 = client.get(
        "/api/profile/me", headers={"Authorization": f"Bearer {r1.json()['token']}"}
    ).json()["id"]
    id2 = client.get(
        "/api/profile/me", headers={"Authorization": f"Bearer {r2.json()['token']}"}
    ).json()["id"]
    assert id1 != id2


def test_eval_token_rejects_bad_inputs_and_user_id_spoof(client: TestClient) -> None:
    bad_allergen = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": ["unicorn_dust"], "city": "Chennai"},
    )
    assert bad_allergen.status_code == 422

    bad_city = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Atlantis"},
    )
    assert bad_city.status_code == 422

    spoof_uid = client.post(
        "/api/eval/token",
        json={
            "diet": "veg",
            "allergens": [],
            "city": "Chennai",
            "user_id": "00000000-0000-0000-0000-000000000000",
        },
    )
    assert spoof_uid.status_code == 422


def test_user_isolation_profile_and_allergens(client: TestClient) -> None:
    res_a = _signup(client, "usera@example.com", allergens=["peanut"], city="Bengaluru")
    res_b = _signup(client, "userb@example.com", allergens=["shellfish"], city="Mumbai")
    assert res_a.status_code == 201 and res_b.status_code == 201

    tok_a = res_a.json()["token"]
    id_a = res_a.json()["user"]["id"]
    id_b = res_b.json()["user"]["id"]
    headers_a = {"Authorization": f"Bearer {tok_a}"}

    # Removed URL-ID routes are completely unavailable (404).
    assert client.get(f"/api/profile/{id_b}", headers=headers_a).status_code == 404
    assert (
        client.patch(
            f"/api/profile/{id_b}",
            headers=headers_a,
            json={"city": "Delhi", "diet": "nonveg"},
        ).status_code
        == 404
    )
    assert client.get(f"/api/profile/{id_b}/allergens", headers=headers_a).status_code == 404
    # Even passing own ID in the URL is unavailable.
    assert client.get(f"/api/profile/{id_a}", headers=headers_a).status_code == 404

    # Passing user_id/id via query parameter is rejected (400).
    assert client.get(f"/api/profile/me?user_id={id_b}", headers=headers_a).status_code == 400
    assert client.get(f"/api/profile/me/allergens?user_id={id_b}", headers=headers_a).status_code == 400
    assert (
        client.patch(
            f"/api/profile/me?id={id_b}",
            headers=headers_a,
            json={"city": "Delhi"},
        ).status_code
        == 400
    )

    # Passing user_id in request body is rejected (422).
    assert (
        client.patch(
            "/api/profile/me",
            headers=headers_a,
            json={"user_id": id_b, "city": "Delhi"},
        ).status_code
        == 422
    )
    assert (
        client.put(
            "/api/profile/me/allergens",
            headers=headers_a,
            json={"user_id": id_b, "allergens": []},
        ).status_code
        == 422
    )

    # User A CAN read & update only their own profile and allergens.
    me_a = client.get("/api/profile/me", headers=headers_a)
    assert me_a.status_code == 200
    assert me_a.json()["id"] == id_a

    upd = client.patch(
        "/api/profile/me",
        headers=headers_a,
        json={"city": "Pune", "diet": "jain", "allergens": ["tree_nut", "fish"], "default_budget": "750.50"},
    )
    assert upd.status_code == 200
    assert upd.json()["city"] == "Pune"
    assert upd.json()["diet"] == "jain"
    assert upd.json()["allergens"] == ["fish", "tree_nut"]
    assert Decimal(str(upd.json()["default_budget"])) == Decimal("750.50")

    put_alg = client.put(
        "/api/profile/me/allergens",
        headers=headers_a,
        json={"allergens": ["dairy"]},
    )
    assert put_alg.status_code == 200
    assert put_alg.json()["user_id"] == id_a
    assert put_alg.json()["allergens"] == ["dairy"]

    # User B's profile and allergens remain completely untouched.
    headers_b = {"Authorization": f"Bearer {res_b.json()['token']}"}
    b_profile = client.get("/api/profile/me", headers=headers_b).json()
    assert b_profile["id"] == id_b
    assert b_profile["city"] == "Mumbai"
    assert b_profile["allergens"] == ["shellfish"]


def test_user_id_routes_not_registered_in_openapi() -> None:
    schema = app.openapi()
    paths = set(schema["paths"].keys())
    assert "/api/profile/{user_id}" not in paths
    assert "/api/profile/{user_id}/allergens" not in paths
    assert "/api/profile/me" in paths
    assert "/api/profile/me/allergens" in paths


def test_missing_secret_key_fails_safely(client: TestClient, monkeypatch) -> None:
    monkeypatch.setattr(settings, "secret_key", "")
    res = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Chennai", "budget": 500},
    )
    assert res.status_code == 503
    assert "SECRET_KEY" in res.json()["detail"]
