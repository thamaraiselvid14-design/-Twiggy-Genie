"""Stage 5 tests: Admin RBAC security, audit logs, safe dish defaults & lifecycle enforcement."""

from __future__ import annotations

from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import engine, get_db
from app.main import app
from app.models import AdminAuditLog, Dish, User
from app.security import hash_password


def test_admin_schema_models_and_constraints() -> None:
    """Offline metadata test verifying additive Stage 5 columns & audit table."""
    from app.database import Base

    assert "admin_audit_logs" in Base.metadata.tables
    assert "role" in Base.metadata.tables["users"].c
    assert "is_active" in Base.metadata.tables["users"].c
    assert "is_active" in Base.metadata.tables["dishes"].c
    for fkc in Base.metadata.tables["admin_audit_logs"].foreign_key_constraints:
        assert fkc.ondelete == "RESTRICT"


def test_admin_routes_reject_unauthenticated() -> None:
    app.dependency_overrides[get_db] = lambda: (yield None)
    try:
        tc = TestClient(app)
        for path in (
            "/api/admin/auth/me",
            "/api/admin/overview",
            "/api/admin/restaurants",
            "/api/admin/dishes",
            "/api/admin/orders",
            "/api/admin/customers",
            "/api/admin/analytics",
        ):
            assert tc.get(path).status_code == 401, path
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_public_signup_cannot_assign_admin_role(monkeypatch) -> None:
    monkeypatch.setattr(settings, "secret_key", "test-only-secret-key-not-for-production-32bytes")
    app.dependency_overrides[get_db] = lambda: (yield None)
    try:
        tc = TestClient(app)
        res = tc.post(
            "/api/auth/signup",
            json={
                "email": "sneaky@example.com",
                "password": "Password123!",
                "city": "Bengaluru",
                "diet": "veg",
                "role": "admin",
            },
        )
        assert res.status_code == 422
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.skipif(
    not settings.db_password or settings.db_password == "CHANGE_ME",
    reason="Live DB_PASSWORD not configured in backend/.env",
)
def test_admin_rbac_crud_safety_and_analytics_live(monkeypatch) -> None:
    monkeypatch.setattr(settings, "secret_key", "test-only-secret-key-not-for-production-32bytes")
    monkeypatch.setattr(settings, "simulator_enabled", False)

    conn = engine.connect()
    tx = conn.begin()
    session = Session(bind=conn, join_transaction_mode="create_savepoint")

    def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        tc = TestClient(app)
        # Seed customer & admin inside rolled-back tx
        cust = User(
            email="cust@example.com",
            password_hash=hash_password("CustPass!123"),
            full_name="Customer One",
            is_eval_user=False,
            role="customer",
            is_active=True,
            city="Bengaluru",
            diet="veg",
        )
        adm = User(
            email="adm@example.com",
            password_hash=hash_password("AdminPass!123"),
            full_name="Admin One",
            is_eval_user=False,
            role="admin",
            is_active=True,
            city="Bengaluru",
            diet="veg",
        )
        session.add_all([cust, adm])
        session.flush()

        # Customer blocked from admin login and all admin endpoints
        assert tc.post("/api/admin/auth/login", json={"email": "cust@example.com", "password": "CustPass!123"}).status_code == 403
        cust_tok = tc.post("/api/auth/login", json={"email": "cust@example.com", "password": "CustPass!123"}).json()["token"]
        assert tc.get("/api/admin/overview", headers={"Authorization": f"Bearer {cust_tok}"}).status_code == 403

        # Admin login succeeds
        adm_login = tc.post("/api/admin/auth/login", json={"email": "adm@example.com", "password": "AdminPass!123"})
        assert adm_login.status_code == 200
        h = {"Authorization": f"Bearer {adm_login.json()['token']}"}

        # Overview & analytics use real DB rows
        ov = tc.get("/api/admin/overview", headers=h).json()
        assert ov["total_restaurants"] == 120 and ov["total_dishes"] == 3000
        an = tc.get("/api/admin/analytics", headers=h).json()
        assert len(an["restaurants_by_city"]) == 6

        # Dish creation defaults safely to unverified & UNKNOWN fish status
        created = tc.post(
            "/api/admin/dishes",
            headers=h,
            json={
                "restaurant_id": "R001",
                "name": "Test Curry",
                "veg_type": "veg",
                "spice_level": 2,
                "price": "199.00",
                "prep_minutes": 15,
            },
        )
        assert created.status_code == 201
        d_body = created.json()
        assert d_body["allergens_source_status"] == "EMPTY_LIST"
        assert d_body["source_allergens_verified"] is False
        assert d_body["fish_status"] == "UNKNOWN"

        # Dish edit cannot touch allergen/fish safety flags
        assert tc.patch(
            f"/api/admin/dishes/{d_body['id']}",
            headers=h,
            json={"fish_status": "VERIFIED_FREE"},
        ).status_code == 422

        # Deactivating dish blocks cart add
        assert tc.patch(f"/api/admin/dishes/{d_body['id']}", headers=h, json={"is_active": False}).status_code == 200
        assert tc.post("/api/cart/items", headers={"Authorization": f"Bearer {cust_tok}"}, json={"dish_id": d_body["id"], "quantity": 1}).status_code == 400

        # Customer list never leaks hashes
        customers = tc.get("/api/admin/customers", headers=h).text
        assert "password_hash" not in customers and "token_hash" not in customers

        # Audit logs recorded
        audits = session.execute(select(AdminAuditLog)).scalars().all()
        assert len(audits) >= 3
    finally:
        app.dependency_overrides.pop(get_db, None)
        session.close()
        tx.rollback()
        conn.close()
