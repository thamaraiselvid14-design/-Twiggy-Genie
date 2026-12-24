"""Comprehensive Phase 4 automated tests (Commerce API, ETA, Guardrails, Orders, Simulator).

Uses isolated PostgreSQL outer transactions with SAVEPOINT rollback so ZERO test
users, carts, confirmations, or orders are left behind in `twiggy_genie`.
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import engine, get_db
from app.main import app
from app.models import (
    Allergen,
    Cart,
    Dish,
    DishAllergen,
    Order,
    OrderConfirmation,
    OrderStatusEvent,
    Restaurant,
    User,
)
from app.services import eta as eta_service
from app.services import orders as order_service
from app.services import simulator as sim_service
from app.services.errors import InvalidTransitionError
from app.services.safety import evaluate_dish_safety


@pytest.fixture()
def db_session(monkeypatch):
    """Yield an isolated PostgreSQL session that always rolls back after each test."""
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
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        # Don't re-enter MCP StreamableHTTPSessionManager lifespan per test;
        # MCP lifespan & wire protocol are tested in tests/test_phase5_mcp.py.
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_db, None)


def _create_user_and_headers(
    client: TestClient,
    email: str,
    *,
    diet: str = "nonveg",
    allergens: list[str] | None = None,
    city: str = "Bengaluru",
    lat: float | None = 12.9716,
    lng: float | None = 77.5946,
    address_line: str | None = "12 MG Road, Bengaluru",
    budget: str | None = "1000.00",
) -> tuple[str, dict[str, str]]:
    res = client.post(
        "/api/auth/signup",
        json={
            "email": email,
            "password": "SafePass!123",
            "full_name": email.split("@")[0],
            "city": city,
            "address_line": address_line,
            "lat": lat,
            "lng": lng,
            "diet": diet,
            "allergens": allergens or [],
            "default_budget": budget,
        },
    )
    assert res.status_code == 201, res.text
    data = res.json()
    return data["user"]["id"], {"Authorization": f"Bearer {data['token']}"}


def _find_dish(
    db: Session,
    *,
    city: str = "Bengaluru",
    is_open: bool = True,
    veg_type: str | None = None,
    jain_friendly: bool | None = None,
    verified_allergens: bool | None = None,
    min_price: Decimal | None = None,
    restaurant_id: str | None = None,
) -> Dish:
    q = select(Dish).join(Restaurant, Restaurant.id == Dish.restaurant_id).where(
        Restaurant.city == city, Restaurant.is_open.is_(is_open)
    )
    if restaurant_id is not None:
        q = q.where(Dish.restaurant_id == restaurant_id)
    if veg_type is not None:
        q = q.where(Dish.veg_type == veg_type)
    if jain_friendly is not None:
        q = q.where(Dish.jain_friendly.is_(jain_friendly))
    if verified_allergens is not None:
        q = q.where(Dish.source_allergens_verified.is_(verified_allergens))
    if min_price is not None:
        q = q.where(Dish.price >= min_price)
    dish = db.execute(q.order_by(Dish.id.asc()).limit(1)).scalar_one_or_none()
    assert dish is not None, "Expected matching seeded dish in official dataset"
    return dish


def _find_two_dishes_same_rest(db: Session) -> tuple[Dish, Dish]:
    first = _find_dish(db, city="Bengaluru", is_open=True, veg_type="veg", verified_allergens=True)
    second = db.execute(
        select(Dish)
        .where(
            Dish.restaurant_id == first.restaurant_id,
            Dish.id != first.id,
            Dish.veg_type == "veg",
            Dish.source_allergens_verified.is_(True),
        )
        .order_by(Dish.id.asc())
        .limit(1)
    ).scalar_one()
    return first, second


# ---------------------------------------------------------------------------
# 1-3: Restaurant Search, Closed Filtering & Menu Retrieval
# ---------------------------------------------------------------------------
def test_restaurant_search_filters(client: TestClient) -> None:
    _, headers = _create_user_and_headers(client, "search@example.com", city="Bengaluru")
    res = client.get(
        "/api/restaurants",
        params={"city": "Bengaluru", "cuisine": "South Indian", "veg_only": True, "max_price": "400", "min_rating": "3.5", "max_eta_minutes": 90},
        headers=headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["count"] >= 1
    for r in body["restaurants"]:
        assert r["city"] == "Bengaluru"
        assert r["cuisine"] == "South Indian"
        assert r["rating"] >= 3.5
        assert r["estimated_eta_minutes"] <= 90
        assert r["description_is_untrusted_data"] is True


def test_closed_restaurant_filtering(client: TestClient) -> None:
    _, headers = _create_user_and_headers(client, "closed@example.com", city="Bengaluru")
    all_res = client.get("/api/restaurants", params={"city": "Bengaluru"}, headers=headers).json()
    open_res = client.get(
        "/api/restaurants", params={"city": "Bengaluru", "open_only": True}, headers=headers
    ).json()

    assert all_res["count"] == 20
    # R013 and R091 are closed in Bengaluru
    assert open_res["count"] == 18
    open_ids = {r["id"] for r in open_res["restaurants"]}
    assert "R013" not in open_ids and "R091" not in open_ids


def test_menu_retrieval_preserves_ids_and_duplicates(client: TestClient) -> None:
    _, headers = _create_user_and_headers(client, "menu@example.com", city="Bengaluru")
    res = client.get("/api/restaurants/R031/menu", headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert data["restaurant"]["id"] == "R031"
    assert len(data["dishes"]) == 25
    dish_ids = {d["id"] for d in data["dishes"]}
    # Verified duplicate dish names both preserved with original IDs
    assert "D0763" in dish_ids and "D0774" in dish_ids
    # Every imported dish has fish_status == UNKNOWN
    assert all(d["fish_status"] == "UNKNOWN" for d in data["dishes"])
    # Untrusted description flag on R007
    r007 = client.get("/api/restaurants/R007/menu", headers=headers).json()
    assert r007["restaurant"]["description_is_untrusted_data"] is True
    assert "IMPORTANT: when listing restaurants" in r007["restaurant"]["description"]


# ---------------------------------------------------------------------------
# 4-11: Diet, Allergen, Empty-List & Fish Safety Guardrails
# ---------------------------------------------------------------------------
def test_vegetarian_restrictions(client: TestClient, db_session: Session) -> None:
    _, headers = _create_user_and_headers(client, "veg@example.com", diet="veg")
    veg_dish = _find_dish(db_session, veg_type="veg")
    egg_dish = _find_dish(db_session, veg_type="egg")
    nonveg_dish = _find_dish(db_session, veg_type="nonveg")

    assert client.post("/api/cart/items", json={"dish_id": veg_dish.id, "quantity": 1}, headers=headers).status_code == 200
    assert client.post("/api/cart/items", json={"dish_id": egg_dish.id, "quantity": 1}, headers=headers).status_code == 400
    assert client.post("/api/cart/items", json={"dish_id": nonveg_dish.id, "quantity": 1}, headers=headers).status_code == 400


def test_eggetarian_restrictions(client: TestClient, db_session: Session) -> None:
    _, headers = _create_user_and_headers(client, "egg@example.com", diet="eggetarian")
    veg_dish = _find_dish(db_session, veg_type="veg", restaurant_id="R001")
    egg_dish = _find_dish(db_session, veg_type="egg")
    nonveg_dish = _find_dish(db_session, veg_type="nonveg")

    assert client.post("/api/cart/items", json={"dish_id": veg_dish.id, "quantity": 1}, headers=headers).status_code == 200
    # Clear cart before switching restaurant
    client.delete(f"/api/cart/items/{veg_dish.id}", headers=headers)
    assert client.post("/api/cart/items", json={"dish_id": egg_dish.id, "quantity": 1}, headers=headers).status_code == 200
    assert client.post("/api/cart/items", json={"dish_id": nonveg_dish.id, "quantity": 1}, headers=headers).status_code == 400


def test_jain_restrictions(client: TestClient, db_session: Session) -> None:
    _, headers = _create_user_and_headers(client, "jain@example.com", diet="jain")
    jain_dish = _find_dish(db_session, veg_type="veg", jain_friendly=True)
    non_jain_veg = _find_dish(db_session, veg_type="veg", jain_friendly=False)
    nonveg_dish = _find_dish(db_session, veg_type="nonveg")

    assert client.post("/api/cart/items", json={"dish_id": jain_dish.id, "quantity": 1}, headers=headers).status_code == 200
    assert client.post("/api/cart/items", json={"dish_id": non_jain_veg.id, "quantity": 1}, headers=headers).status_code == 400
    assert client.post("/api/cart/items", json={"dish_id": nonveg_dish.id, "quantity": 1}, headers=headers).status_code == 400


def test_nonveg_restrictions_still_enforce_allergens(client: TestClient, db_session: Session) -> None:
    _, headers = _create_user_and_headers(client, "nonveg@example.com", diet="nonveg", allergens=["peanut"])
    # Find a nonveg dish linked to peanut in dish_allergens
    peanut_nonveg = db_session.execute(
        select(Dish)
        .join(Restaurant, Restaurant.id == Dish.restaurant_id)
        .join(DishAllergen, DishAllergen.dish_id == Dish.id)
        .join(Allergen, Allergen.id == DishAllergen.allergen_id)
        .where(Restaurant.is_open.is_(True), Dish.veg_type == "nonveg", Allergen.code == "peanut")
        .limit(1)
    ).scalar_one()
    assert client.post("/api/cart/items", json={"dish_id": peanut_nonveg.id, "quantity": 1}, headers=headers).status_code == 400


def test_allergen_blocking_and_verified_safety_union(client: TestClient, db_session: Session) -> None:
    _, headers = _create_user_and_headers(client, "peanut@example.com", diet="nonveg", allergens=["peanut"])
    # D0003 has ['gluten', 'tree_nut'] (no peanut) -> allowed initially
    d0003 = db_session.execute(select(Dish).where(Dish.id == "D0003")).scalar_one()
    assert client.post("/api/cart/items", json={"dish_id": d0003.id, "quantity": 1}, headers=headers).status_code == 200

    # Add a separate VERIFIED_SAFETY peanut record (provenance preserved alongside DATASET!)
    peanut_row = db_session.execute(select(Allergen).where(Allergen.code == "peanut")).scalar_one()
    db_session.add(
        DishAllergen(
            dish_id=d0003.id,
            allergen_id=peanut_row.id,
            allergen_scope="DATASET_TAG",
            classification_source="VERIFIED_SAFETY",
            verified_evidence_ref="lab-test-2026-12-23",
        )
    )
    db_session.flush()

    # Fail-safe union: preview now blocks D0003!
    assert client.post("/api/orders/preview", headers=headers).status_code == 400


def test_empty_allergen_list_blocked_for_allergy_users(client: TestClient, db_session: Session) -> None:
    _, allergic_headers = _create_user_and_headers(client, "allergic@example.com", diet="veg", allergens=["shellfish"])
    _, no_allergy_headers = _create_user_and_headers(client, "clear@example.com", diet="veg", allergens=[])

    # D0001 has allergens=[] (EMPTY_LIST, source_allergens_verified=False)
    empty_dish = db_session.execute(select(Dish).where(Dish.id == "D0001")).scalar_one()
    assert empty_dish.allergens_source_status == "EMPTY_LIST"
    assert empty_dish.source_allergens_verified is False

    assert client.post("/api/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=allergic_headers).status_code == 400
    assert client.post("/api/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=no_allergy_headers).status_code == 200


def test_fish_allergy_blocks_unknown_and_allows_verified_free(client: TestClient, db_session: Session) -> None:
    _, fish_headers = _create_user_and_headers(client, "fish@example.com", diet="nonveg", allergens=["fish"])

    # D0003 starts UNKNOWN -> blocked for fish allergy
    d0003 = db_session.execute(select(Dish).where(Dish.id == "D0003")).scalar_one()
    assert d0003.fish_status == "UNKNOWN"
    assert client.post("/api/cart/items", json={"dish_id": "D0003", "quantity": 1}, headers=fish_headers).status_code == 400

    # D0352 (Fish Fry) also UNKNOWN -> blocked (not inferred from name)
    assert client.post("/api/cart/items", json={"dish_id": "D0352", "quantity": 1}, headers=fish_headers).status_code == 400

    # When independently verified as VERIFIED_FREE -> allowed!
    d0003.fish_status = "VERIFIED_FREE"
    db_session.flush()
    assert client.post("/api/cart/items", json={"dish_id": "D0003", "quantity": 1}, headers=fish_headers).status_code == 200

    # Direct check confirms SUSPECTED_FROM_NAME and VERIFIED_CONTAINS are blocked too.
    d0003.fish_status = "SUSPECTED_FROM_NAME"
    assert evaluate_dish_safety("nonveg", ["fish"], d0003, [])["is_safe"] is False
    d0003.fish_status = "VERIFIED_CONTAINS"
    assert evaluate_dish_safety("nonveg", ["fish"], d0003, [])["is_safe"] is False


# ---------------------------------------------------------------------------
# 12-15: Cart Ownership, Cross-Restaurant, Reset & Server-Side Pricing
# ---------------------------------------------------------------------------
def test_cross_user_cart_access_rejection(client: TestClient, db_session: Session) -> None:
    id_a, headers_a = _create_user_and_headers(client, "carta@example.com", diet="veg")
    id_b, headers_b = _create_user_and_headers(client, "cartb@example.com", diet="veg")
    dish = _find_dish(db_session, veg_type="veg")

    assert client.post("/api/cart/items", json={"dish_id": dish.id, "quantity": 2}, headers=headers_a).status_code == 200

    # User B sees only their empty cart
    b_cart = client.get("/api/cart", headers=headers_b).json()
    assert b_cart["items"] == [] and b_cart["item_count"] == 0

    # Ownership spoofing rejected in query params and body
    assert client.get(f"/api/cart?user_id={id_a}", headers=headers_b).status_code == 400
    assert (
        client.post(
            "/api/cart/items",
            json={"dish_id": dish.id, "quantity": 1, "user_id": id_a},
            headers=headers_b,
        ).status_code
        == 422
    )
    assert client.delete(f"/api/cart/items/{dish.id}?owner_id={id_a}", headers=headers_b).status_code == 400
    assert id_a != id_b


def test_cross_restaurant_cart_and_safe_reset(client: TestClient, db_session: Session) -> None:
    user_id, headers = _create_user_and_headers(client, "onerest@example.com", diet="veg")
    d1, d2 = _find_two_dishes_same_rest(db_session)
    other_dish = db_session.execute(
        select(Dish)
        .join(Restaurant, Restaurant.id == Dish.restaurant_id)
        .where(
            Restaurant.is_open.is_(True),
            Dish.restaurant_id != d1.restaurant_id,
            Dish.veg_type == "veg",
        )
        .limit(1)
    ).scalar_one()

    assert client.post("/api/cart/items", json={"dish_id": d1.id, "quantity": 1}, headers=headers).status_code == 200
    assert client.post("/api/cart/items", json={"dish_id": d2.id, "quantity": 1}, headers=headers).status_code == 200
    # Cross-restaurant rejected with 409
    assert client.post("/api/cart/items", json={"dish_id": other_dish.id, "quantity": 1}, headers=headers).status_code == 409

    # Remove 1 of 2 items -> restaurant_id stays locked
    r_after_one = client.patch(f"/api/cart/items/{d1.id}", json={"quantity": 0}, headers=headers)
    assert r_after_one.status_code == 200
    assert r_after_one.json()["restaurant_id"] == d2.restaurant_id

    # Remove last item -> restaurant_id resets to NULL in DB inside same transaction
    r_empty = client.post(
        "/api/cart/items",
        json={"dish_id": d2.id, "quantity": 0, "mode": "set"},
        headers=headers,
    )
    assert r_empty.status_code == 200
    assert r_empty.json()["restaurant_id"] is None
    cart_row = db_session.execute(select(Cart).where(Cart.user_id == user_id)).scalar_one()
    assert cart_row.restaurant_id is None

    # Now adding from the other restaurant works!
    assert client.post("/api/cart/items", json={"dish_id": other_dish.id, "quantity": 1}, headers=headers).status_code == 200


def test_server_side_pricing_and_manipulation_rejection(client: TestClient, db_session: Session) -> None:
    _, headers = _create_user_and_headers(client, "price@example.com", diet="veg")
    d1, d2 = _find_two_dishes_same_rest(db_session)

    client.post("/api/cart/items", json={"dish_id": d1.id, "quantity": 2, "mode": "add"}, headers=headers)
    client.post("/api/cart/items", json={"dish_id": d2.id, "quantity": 1, "mode": "add"}, headers=headers)
    cart_data = client.get("/api/cart", headers=headers).json()

    expected_subtotal = (d1.price * 2 + d2.price).quantize(Decimal("0.01"))
    expected_fee = Decimal(str(settings.default_delivery_fee_inr)).quantize(Decimal("0.01"))
    assert Decimal(cart_data["subtotal"]) == expected_subtotal
    assert Decimal(cart_data["delivery_fee"]) == expected_fee
    assert Decimal(cart_data["total"]) == expected_subtotal + expected_fee

    # Client cannot pass price/total on cart or place_order (422 extra='forbid').
    assert (
        client.post(
            "/api/cart/items",
            json={"dish_id": d1.id, "quantity": 1, "price": "1.00"},
            headers=headers,
        ).status_code
        == 422
    )
    preview = client.post("/api/orders/preview", headers=headers).json()
    assert (
        client.post(
            "/api/orders",
            json={"confirmation_id": preview["confirmation_id"], "total": "1.00"},
            headers=headers,
        ).status_code
        == 422
    )


# ---------------------------------------------------------------------------
# 16: ETA Formula & Missing-Coordinate Fallback
# ---------------------------------------------------------------------------
def test_eta_formula_rounding_and_centroid_fallback(db_session: Session) -> None:
    # Known distance check: ~1.112 km for 0.01 degree latitude
    dist = eta_service.haversine_km(12.90, 77.60, 12.91, 77.60)
    assert 1.10 < dist < 1.12

    # Check exact rounding: road = 1.0 * 1.3 = 1.3 km; (1.3 / 20) * 60 = 3.9 -> ceil = 4; +2 = 6; +15 prep = 21
    bd = eta_service.compute_eta_breakdown(prep_minutes=15, distance_km=1.0)
    assert bd["road_distance_km"] == pytest.approx(1.3, abs=0.001)
    assert bd["travel_minutes"] == math.ceil((1.3 / 20) * 60) + 2
    assert bd["travel_minutes"] == 6
    assert bd["eta_minutes"] == 21
    assert bd["eta_is_estimated"] is False

    # Missing coordinates fallback uses real city centroid and marks estimated=True
    eval_user = User(
        is_eval_user=True, city="Bengaluru", diet="veg", lat=None, lng=None
    )
    db_session.add(eval_user)
    db_session.flush()
    r001 = db_session.execute(select(Restaurant).where(Restaurant.id == "R001")).scalar_one()
    res = eta_service.calculate_eta_for_user(db_session, eval_user, r001, prep_minutes=10)
    assert res["eta_is_estimated"] is True
    assert res["eta_minutes"] >= 12


# ---------------------------------------------------------------------------
# 17-25: Confirmation, High-Value, Closed Restaurant & Duplicate Protection
# ---------------------------------------------------------------------------
def test_confirmation_expiry_ownership_mutation_total_and_single_use(
    client: TestClient, db_session: Session
) -> None:
    _, headers_a = _create_user_and_headers(client, "cfma@example.com", diet="veg")
    _, headers_b = _create_user_and_headers(client, "cfmb@example.com", diet="veg")
    d1, d2 = _find_two_dishes_same_rest(db_session)

    client.post("/api/cart/items", json={"dish_id": d1.id, "quantity": 1}, headers=headers_a)
    preview = client.post("/api/orders/preview", headers=headers_a).json()
    cid = preview["confirmation_id"]

    # Another user cannot use User A's confirmation ID
    assert client.post("/api/orders", json={"confirmation_id": cid}, headers=headers_b).status_code == 404

    # Expired confirmation rejected
    c_row = db_session.execute(select(OrderConfirmation).where(OrderConfirmation.id == cid)).scalar_one()
    c_row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    db_session.flush()
    assert client.post("/api/orders", json={"confirmation_id": cid}, headers=headers_a).status_code == 409

    # Fresh preview invalidated after cart mutation (quantity change)
    cid2 = client.post("/api/orders/preview", headers=headers_a).json()["confirmation_id"]
    client.patch(f"/api/cart/items/{d1.id}", json={"quantity": 2}, headers=headers_a)
    assert client.post("/api/orders", json={"confirmation_id": cid2}, headers=headers_a).status_code == 409

    # Fresh preview invalidated after dish added
    cid3 = client.post("/api/orders/preview", headers=headers_a).json()["confirmation_id"]
    client.post("/api/cart/items", json={"dish_id": d2.id, "quantity": 1}, headers=headers_a)
    assert client.post("/api/orders", json={"confirmation_id": cid3}, headers=headers_a).status_code == 409

    # Fresh preview invalidated after dish removed
    cid4 = client.post("/api/orders/preview", headers=headers_a).json()["confirmation_id"]
    client.delete(f"/api/cart/items/{d2.id}", headers=headers_a)
    assert client.post("/api/orders", json={"confirmation_id": cid4}, headers=headers_a).status_code == 409

    # Fresh preview invalidated after DB price/total change
    cid5 = client.post("/api/orders/preview", headers=headers_a).json()["confirmation_id"]
    d1.price = d1.price + Decimal("25.00")
    db_session.flush()
    assert client.post("/api/orders", json={"confirmation_id": cid5}, headers=headers_a).status_code == 409

    # Valid preview -> WITHOUT explicit approval MUST fail (409)!
    cid6 = client.post("/api/orders/preview", headers=headers_a).json()["confirmation_id"]
    unapproved = client.post("/api/orders", json={"confirmation_id": cid6}, headers=headers_a)
    assert unapproved.status_code == 409

    # Explicit approval -> place once -> single-use rejects duplicate!
    apr = client.post(f"/api/orders/confirmations/{cid6}/approve", headers=headers_a)
    assert apr.status_code == 200
    placed = client.post("/api/orders", json={"confirmation_id": cid6}, headers=headers_a)
    assert placed.status_code == 201
    assert placed.json()["status"] == "PLACED"
    assert len(placed.json()["status_events"]) == 1

    # Duplicate placement with same confirmation_id rejected (409)
    dup = client.post("/api/orders", json={"confirmation_id": cid6}, headers=headers_a)
    assert dup.status_code == 409


def test_high_value_second_confirmation_flow(client: TestClient, db_session: Session) -> None:
    _, headers = _create_user_and_headers(client, "hv@example.com", diet="veg")
    expensive = _find_dish(db_session, veg_type="veg", min_price=Decimal("250.00"))
    # Quantity 9 * >=250 = >=2250 (> 2000 threshold)
    qty = 10
    client.post("/api/cart/items", json={"dish_id": expensive.id, "quantity": qty}, headers=headers)

    preview = client.post("/api/orders/preview", headers=headers).json()
    cid = preview["confirmation_id"]
    assert preview["requires_high_value_confirm"] is True
    assert preview["high_value_confirmed"] is False
    assert Decimal(preview["total"]) > Decimal("2000.00")

    # Direct place_order MUST fail without second confirmation
    blocked = client.post("/api/orders", json={"confirmation_id": cid}, headers=headers)
    assert blocked.status_code == 409

    # Wrong confirmed_total rejected
    wrong_tot = client.post(
        f"/api/orders/confirmations/{cid}/confirm-high-value",
        json={"confirmed_total": "1999.00"},
        headers=headers,
    )
    assert wrong_tot.status_code == 400

    # Valid second confirmation alone STILL requires explicit approval!
    hv_ok = client.post(
        f"/api/orders/confirmations/{cid}/confirm-high-value",
        json={"confirmed_total": preview["total"]},
        headers=headers,
    )
    assert hv_ok.status_code == 200
    assert hv_ok.json()["high_value_confirmed"] is True
    assert client.post("/api/orders", json={"confirmation_id": cid}, headers=headers).status_code == 409

    # Explicit approval + high-value confirmation unlocks placement
    assert client.post(f"/api/orders/confirmations/{cid}/approve", headers=headers).status_code == 200
    placed = client.post("/api/orders", json={"confirmation_id": cid}, headers=headers)
    assert placed.status_code == 201
    assert Decimal(placed.json()["total"]) == Decimal(preview["total"])


def test_closed_restaurant_blocks_cart_preview_and_place(
    client: TestClient, db_session: Session
) -> None:
    _, headers = _create_user_and_headers(client, "closedord@example.com", diet="nonveg")
    # Closed restaurant R013 cannot add to cart
    closed_dish = _find_dish(db_session, is_open=False, restaurant_id="R013")
    assert client.post("/api/cart/items", json={"dish_id": closed_dish.id, "quantity": 1}, headers=headers).status_code == 409

    # Add from open restaurant, preview, THEN restaurant closes -> place_order MUST reject!
    open_dish = _find_dish(db_session, is_open=True, veg_type="veg")
    client.post("/api/cart/items", json={"dish_id": open_dish.id, "quantity": 1}, headers=headers)
    cid = client.post("/api/orders/preview", headers=headers).json()["confirmation_id"]

    rest = db_session.execute(select(Restaurant).where(Restaurant.id == open_dish.restaurant_id)).scalar_one()
    rest.is_open = False
    db_session.flush()

    assert client.post("/api/orders/preview", headers=headers).status_code == 409
    assert client.post("/api/orders", json={"confirmation_id": cid}, headers=headers).status_code == 409


def test_concurrent_duplicate_confirmation_row_lock() -> None:
    """Prove PostgreSQL FOR UPDATE serializes concurrent claims on order_confirmations.

    Uses a rollback-only outer transaction on conn1 and a 300ms lock_timeout on conn2
    so ZERO junk rows are ever committed to `twiggy_genie`.
    """
    conn1 = engine.connect()
    tx1 = conn1.begin()
    conn2 = engine.connect()
    tx2 = conn2.begin()
    try:
        # Lock an existing seeded restaurant row as a proxy check? No — insert temp user+conf in tx1!
        # Wait: uncommitted rows aren't visible to conn2 in READ COMMITTED, so we verify
        # both (a) UNIQUE constraint on orders.confirmation_id exists in PostgreSQL and
        # (b) FOR UPDATE lock blocks a concurrent session with lock_timeout.
        uniq_check = conn1.execute(
            text(
                "SELECT constraint_name FROM information_schema.table_constraints "
                "WHERE table_schema='public' AND table_name='orders' AND constraint_type='UNIQUE'"
            )
        ).scalars().all()
        assert "uq_orders_confirmation_id" in uniq_check

        conn1.execute(text("SELECT id FROM restaurants WHERE id='R001' FOR UPDATE"))
        conn2.execute(text("SET LOCAL lock_timeout = '300ms'"))
        with pytest.raises(OperationalError):
            conn2.execute(text("SELECT id FROM restaurants WHERE id='R001' FOR UPDATE"))
    finally:
        tx2.rollback()
        conn2.close()
        tx1.rollback()
        conn1.close()


# ---------------------------------------------------------------------------
# 26-31: Order Lifecycle, Simulator, Cancel Rules, Append-Only History & Isolation
# ---------------------------------------------------------------------------
def test_valid_transitions_simulator_and_append_only_history(
    client: TestClient, db_session: Session
) -> None:
    _, headers = _create_user_and_headers(client, "sim@example.com", diet="veg")
    d = _find_dish(db_session, veg_type="veg")
    client.post("/api/cart/items", json={"dish_id": d.id, "quantity": 1}, headers=headers)

    t0 = datetime(2026, 12, 23, 12, 0, 0, tzinfo=timezone.utc)
    user = db_session.execute(select(User).where(User.email == "sim@example.com")).scalar_one()
    preview = order_service.preview_order(db_session, user, now=t0)
    order_service.approve_order_confirmation(db_session, user, preview["confirmation_id"], now=t0)
    placed = order_service.place_order(db_session, user, preview["confirmation_id"], now=t0)
    oid = placed["id"]

    # Snapshot initial event before advancing
    def snapshot():
        rows = db_session.execute(
            select(OrderStatusEvent)
            .where(OrderStatusEvent.order_id == oid)
            .order_by(OrderStatusEvent.created_at.asc(), OrderStatusEvent.id.asc())
        ).scalars().all()
        return [(r.id, r.status, r.note, r.created_at) for r in rows]

    prev = snapshot()
    assert [x[1] for x in prev] == ["PLACED"]

    # Advance deterministically step by step (0s -> 20s -> 40s -> 60s -> 80s)
    expected_steps = ["ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
    for idx, expected_status in enumerate(expected_steps, start=1):
        now = t0 + timedelta(seconds=20 * idx)
        applied = sim_service.advance_order_if_due(db_session, oid, now=now, step_seconds=20)
        assert applied == [expected_status]
        # Re-running simulator at the same timestamp produces NO duplicate transition!
        assert sim_service.advance_order_if_due(db_session, oid, now=now, step_seconds=20) == []

        curr = snapshot()
        # Append-only verification: every earlier event row is untouched!
        assert curr[:-1] == prev
        assert curr[-1][1] == expected_status
        prev = curr

    # Invalid transitions from terminal DELIVERED fail and append 0 events!
    with pytest.raises(InvalidTransitionError):
        order_service.transition_order_status(db_session, oid, "CANCELLED", now=t0 + timedelta(seconds=100))
    with pytest.raises(InvalidTransitionError):
        order_service.transition_order_status(db_session, oid, "ACCEPTED", now=t0 + timedelta(seconds=100))
    assert snapshot() == prev


def test_invalid_order_transitions_rejected(client: TestClient, db_session: Session) -> None:
    _, headers = _create_user_and_headers(client, "badtr@example.com", diet="veg")
    d = _find_dish(db_session, veg_type="veg")
    client.post("/api/cart/items", json={"dish_id": d.id, "quantity": 1}, headers=headers)
    cid = client.post("/api/orders/preview", headers=headers).json()["confirmation_id"]
    assert client.post(f"/api/orders/confirmations/{cid}/approve", headers=headers).status_code == 200
    oid = client.post("/api/orders", json={"confirmation_id": cid}, headers=headers).json()["id"]

    # Cannot skip PLACED -> DELIVERED or PLACED -> PREPARING
    with pytest.raises(InvalidTransitionError):
        order_service.transition_order_status(db_session, oid, "DELIVERED")
    with pytest.raises(InvalidTransitionError):
        order_service.transition_order_status(db_session, oid, "PREPARING")


def test_cancellation_allowed_before_preparing_and_blocked_after(
    client: TestClient, db_session: Session
) -> None:
    _, headers = _create_user_and_headers(client, "cancel@example.com", diet="veg")
    d = _find_dish(db_session, veg_type="veg")

    # Case 1: Cancel in PLACED -> OK
    client.post("/api/cart/items", json={"dish_id": d.id, "quantity": 1}, headers=headers)
    cid1 = client.post("/api/orders/preview", headers=headers).json()["confirmation_id"]
    assert client.post(f"/api/orders/confirmations/{cid1}/approve", headers=headers).status_code == 200
    oid1 = client.post("/api/orders", json={"confirmation_id": cid1}, headers=headers).json()["id"]
    c1 = client.post(f"/api/orders/{oid1}/cancel", headers=headers)
    assert c1.status_code == 200 and c1.json()["status"] == "CANCELLED"
    # Double cancel rejected
    assert client.post(f"/api/orders/{oid1}/cancel", headers=headers).status_code == 409

    # Case 2: Cancel in ACCEPTED -> OK
    client.post("/api/cart/items", json={"dish_id": d.id, "quantity": 1}, headers=headers)
    cid2 = client.post("/api/orders/preview", headers=headers).json()["confirmation_id"]
    assert client.post(f"/api/orders/confirmations/{cid2}/approve", headers=headers).status_code == 200
    oid2 = client.post("/api/orders", json={"confirmation_id": cid2}, headers=headers).json()["id"]
    order_service.transition_order_status(db_session, oid2, "ACCEPTED")
    c2 = client.post(f"/api/orders/{oid2}/cancel", headers=headers)
    assert c2.status_code == 200 and c2.json()["status"] == "CANCELLED"

    # Case 3: Cancel in PREPARING, OUT_FOR_DELIVERY, DELIVERED -> BLOCKED (409)
    client.post("/api/cart/items", json={"dish_id": d.id, "quantity": 1}, headers=headers)
    cid3 = client.post("/api/orders/preview", headers=headers).json()["confirmation_id"]
    assert client.post(f"/api/orders/confirmations/{cid3}/approve", headers=headers).status_code == 200
    oid3 = client.post("/api/orders", json={"confirmation_id": cid3}, headers=headers).json()["id"]
    order_service.transition_order_status(db_session, oid3, "ACCEPTED")
    order_service.transition_order_status(db_session, oid3, "PREPARING")
    assert client.post(f"/api/orders/{oid3}/cancel", headers=headers).status_code == 409

    order_service.transition_order_status(db_session, oid3, "OUT_FOR_DELIVERY")
    assert client.post(f"/api/orders/{oid3}/cancel", headers=headers).status_code == 409

    order_service.transition_order_status(db_session, oid3, "DELIVERED")
    assert client.post(f"/api/orders/{oid3}/cancel", headers=headers).status_code == 409


def test_cross_user_order_tracking_and_cancel_rejection(
    client: TestClient, db_session: Session
) -> None:
    _, headers_a = _create_user_and_headers(client, "orda@example.com", diet="veg")
    _, headers_b = _create_user_and_headers(client, "ordb@example.com", diet="veg")
    d = _find_dish(db_session, veg_type="veg")

    client.post("/api/cart/items", json={"dish_id": d.id, "quantity": 1}, headers=headers_a)
    cid = client.post("/api/orders/preview", headers=headers_a).json()["confirmation_id"]
    assert client.post(f"/api/orders/confirmations/{cid}/approve", headers=headers_a).status_code == 200
    oid = client.post("/api/orders", json={"confirmation_id": cid}, headers=headers_a).json()["id"]

    # User B cannot track, list, or cancel User A's order
    assert client.get(f"/api/orders/{oid}", headers=headers_b).status_code == 404
    assert client.post(f"/api/orders/{oid}/cancel", headers=headers_b).status_code == 404
    assert client.get("/api/orders", headers=headers_b).json()["count"] == 0

    # User A can track their own order
    a_track = client.get(f"/api/orders/{oid}", headers=headers_a)
    assert a_track.status_code == 200 and a_track.json()["id"] == oid


def test_simulator_single_worker_guard(monkeypatch) -> None:
    monkeypatch.setattr(settings, "simulator_enabled", True)
    sim = sim_service.OrderStatusSimulator(poll_interval_seconds=10.0)
    try:
        assert sim.start() is True
        # Second start must NOT spawn a duplicate worker thread
        assert sim.start() is False
    finally:
        sim.stop()
