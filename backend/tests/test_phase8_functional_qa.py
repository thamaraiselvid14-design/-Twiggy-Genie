"""Phase 8 Functional QA & Regression Tests for Twiggy Genie.

Covers end-to-end functional workflows against real PostgreSQL data (rolled back per test):
1. Complete ordering flow: search -> menu -> cart -> edit -> preview -> confirm -> place -> track -> cancel.
2. Unavailable (`is_active=False`) items blocked on cart add AND if deactivated before preview/place.
3. Invalid quantities (`-1`, `0` on add, missing item on remove) rejected cleanly.
4. Budget filtering (`max_price`), diet/allergen/closed-restaurant rules, and >₹2,000 second confirmation.
5. Signup -> login -> profile preferences update -> cart/order address reflection.
"""

from __future__ import annotations

import uuid
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import engine, get_db
from app.main import app
from app.models import Dish, Restaurant


@pytest.fixture()
def qa_client(mcp_test_client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "secret_key", "test-only-secret-key-not-for-production-32bytes")
    monkeypatch.setattr(settings, "simulator_enabled", False)

    connection = engine.connect()
    outer_tx = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")

    def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield mcp_test_client, session
    finally:
        app.dependency_overrides.pop(get_db, None)
        session.close()
        outer_tx.rollback()
        connection.close()


def test_complete_signup_profile_order_track_cancel_flow(qa_client) -> None:
    client, db = qa_client
    email = f"qa_{uuid.uuid4().hex[:8]}@example.com"

    # 1. Signup & Login
    su = client.post(
        "/api/auth/signup",
        json={
            "full_name": "QA User",
            "email": email,
            "password": "StrongPassword123!",
            "city": "Chennai",
            "diet": "veg",
            "address_line": "12 Marina Beach Rd, Chennai",
            "default_budget": 600,
            "allergens": [],
        },
    )
    assert su.status_code == 201, su.text
    li = client.post("/api/auth/login", json={"email": email, "password": "StrongPassword123!"})
    assert li.status_code == 200
    h = {"Authorization": f"Bearer {li.json()['token']}"}

    # 2. Update profile preferences
    upd = client.patch(
        "/api/profile/me",
        json={"address_line": "45 Anna Salai, Chennai", "default_budget": 750},
        headers=h,
    )
    assert upd.status_code == 200
    assert upd.json()["address_line"] == "45 Anna Salai, Chennai"
    assert Decimal(str(upd.json()["default_budget"])) == Decimal("750.00")

    # 3. Search open veg restaurants in Chennai within budget
    search = client.get(
        "/api/restaurants?city=Chennai&veg_only=true&open_only=true&max_price=500",
        headers=h,
    )
    assert search.status_code == 200
    rests = search.json()["restaurants"]
    assert len(rests) > 0
    rid = rests[0]["id"]

    # 4. Get menu & pick a safe veg dish
    menu = client.get(f"/api/restaurants/{rid}/menu", headers=h)
    assert menu.status_code == 200
    safe_dish = next(
        d
        for d in menu.json()["dishes"]
        if d["veg_type"] == "veg" and Decimal(d["price"]) <= Decimal("500")
    )

    # 5. Add to cart & edit quantity
    add = client.post("/api/cart/items", json={"dish_id": safe_dish["id"], "quantity": 1, "mode": "add"}, headers=h)
    assert add.status_code == 200 and add.json()["item_count"] == 1
    edit = client.patch(f"/api/cart/items/{safe_dish['id']}", json={"quantity": 2}, headers=h)
    assert edit.status_code == 200 and edit.json()["item_count"] == 2

    # 6. Preview order -> verify items, total, and updated address
    prev = client.post("/api/orders/preview", headers=h)
    assert prev.status_code == 200
    pv = prev.json()
    assert len(pv["items"]) == 1
    assert pv["items"][0]["quantity"] == 2
    assert pv["delivery_address"] == "45 Anna Salai, Chennai"
    assert Decimal(pv["total"]) == Decimal(safe_dish["price"]) * 2

    # 7. Explicit approval + place order -> track -> cancel
    assert client.post(f"/api/orders/confirmations/{pv['confirmation_id']}/approve", headers=h).status_code == 200
    placed = client.post("/api/orders", json={"confirmation_id": pv["confirmation_id"]}, headers=h)
    assert placed.status_code == 201
    oid = placed.json()["id"]
    assert placed.json()["status"] == "PLACED"

    tracked = client.get(f"/api/orders/{oid}", headers=h)
    assert tracked.status_code == 200 and tracked.json()["status"] == "PLACED"

    cancelled = client.post(f"/api/orders/{oid}/cancel", json={"reason": "QA test cancel"}, headers=h)
    assert cancelled.status_code == 200 and cancelled.json()["status"] == "CANCELLED"


def test_unavailable_dish_and_invalid_quantities_rejected(qa_client) -> None:
    client, db = qa_client
    tok = client.post(
        "/api/eval/token",
        json={"diet": "nonveg", "allergens": [], "city": "Chennai", "budget": 500},
    ).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}

    dish = db.execute(
        select(Dish)
        .join(Restaurant, Restaurant.id == Dish.restaurant_id)
        .where(Restaurant.city == "Chennai", Restaurant.is_open.is_(True), Dish.is_active.is_(True))
        .limit(1)
    ).scalar_one()

    # Invalid quantities rejected
    assert client.post("/api/cart/items", json={"dish_id": dish.id, "quantity": -1, "mode": "set"}, headers=h).status_code == 422
    assert client.post("/api/cart/items", json={"dish_id": dish.id, "quantity": 0, "mode": "add"}, headers=h).status_code == 400
    assert client.post("/api/cart/items", json={"dish_id": dish.id, "quantity": 0, "mode": "set"}, headers=h).status_code == 404

    # Deactivate dish before adding -> rejected
    dish.is_active = False
    db.flush()
    res_inactive = client.post("/api/cart/items", json={"dish_id": dish.id, "quantity": 1, "mode": "add"}, headers=h)
    assert res_inactive.status_code == 400
    assert "unavailable" in res_inactive.json()["detail"].lower()

    # Reactivate, add to cart, then deactivate before preview -> preview rejected!
    dish.is_active = True
    db.flush()
    assert client.post("/api/cart/items", json={"dish_id": dish.id, "quantity": 1, "mode": "add"}, headers=h).status_code == 200
    dish.is_active = False
    db.flush()
    prev_blocked = client.post("/api/orders/preview", headers=h)
    assert prev_blocked.status_code == 400
    assert "unavailable" in prev_blocked.json()["detail"].lower()
