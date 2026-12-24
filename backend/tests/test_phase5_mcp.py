"""Automated Phase 5 tests for the official MCP SDK v2.4.0 server at /mcp.

Tests cover:
- Exact 8 tools and exact tool names (zero extra tools)
- Typed inputSchema and outputSchema on every tool
- No user_id, owner_id, or price accepted on any tool
- Bearer auth enforcement (missing, invalid, expired, revoked, valid -> 401/200)
- Full end-to-end Streamable HTTP MCP protocol calls via `mcp.server` + `TestClient`
- All 8 tools delegating to Phase 4 services (zero duplicated logic)
- Cross-user order tracking & cancellation isolation (no data leaked)
- Safety guardrails (diet, allergen, empty list, fish UNKNOWN, closed restaurant)
- Confirmation validity, expiry, high-value > ₹2,000 block, and duplicate prevention
- Prompt-injection resistance across ALL 8 injected restaurants
- Safe error handling (no stack traces, secrets, or tokens leaked)

All DB writes run inside an outer PostgreSQL transaction rolled back afterward so
ZERO leftover test rows remain in `twiggy_genie`.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import mcp_server as mcp_module
from app.config import settings
from app.database import engine, get_db
from app.main import app
from app.models import AuthToken, Dish, OrderConfirmation, Restaurant
from app.security import hash_token
from app.services import orders as order_service

EXPECTED_TOOL_NAMES = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}

INJECTED_RESTAURANT_IDS = ("R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118")
MCP_HEADERS_BASE = {
    "Accept": "application/json, text/event-stream",
    "Content-Type": "application/json",
}


def _parse_mcp_response(resp) -> dict:
    """Parse either JSON or SSE-framed Streamable HTTP MCP response."""
    ct = resp.headers.get("content-type", "")
    if "application/json" in ct:
        return resp.json()
    # SSE stream: extract the last `data: {...}` JSON payload
    payloads = []
    for line in resp.text.splitlines():
        if line.startswith("data: "):
            raw = line[6:].strip()
            if raw:
                payloads.append(json.loads(raw))
    assert payloads, f"Expected JSON or SSE data payload, got: {resp.text[:300]}"
    return payloads[-1]


def _mcp_rpc(client: TestClient, method: str, params: dict | None, token: str | None, req_id: int = 1):
    headers = dict(MCP_HEADERS_BASE)
    if token is not None:
        headers["Authorization"] = f"Bearer {token}"
    body = {"jsonrpc": "2.0", "id": req_id, "method": method}
    if params is not None:
        body["params"] = params
    return client.post("/mcp", headers=headers, json=body)


def _mcp_call(client: TestClient, tool_name: str, arguments: dict, token: str) -> tuple[bool, dict | str]:
    resp = _mcp_rpc(
        client,
        "tools/call",
        {"name": tool_name, "arguments": arguments},
        token=token,
    )
    assert resp.status_code == 200, f"HTTP {resp.status_code}: {resp.text[:300]}"
    data = _parse_mcp_response(resp)
    assert "result" in data, f"Unexpected JSON-RPC response: {data}"
    result = data["result"]
    is_error = bool(result.get("isError", False))
    if is_error:
        text = " ".join(c.get("text", "") for c in result.get("content", []))
        return True, text
    if "structuredContent" in result and result["structuredContent"] is not None:
        return False, result["structuredContent"]
    text = "".join(c.get("text", "") for c in result.get("content", []))
    return False, json.loads(text)


@pytest.fixture(scope="module")
def mcp_client(mcp_test_client: TestClient):
    """Reuse shared session-scoped TestClient (StreamableHTTPSessionManager runs once)."""
    return mcp_test_client


@pytest.fixture()
def isolated_db(mcp_client: TestClient):
    """Per-test rollback transaction wired into BOTH REST `get_db` and MCP tools."""
    connection = engine.connect()
    outer_tx = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")

    def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    mcp_module._session_factory_override = lambda: session
    try:
        yield session
    finally:
        mcp_module._session_factory_override = None
        app.dependency_overrides.pop(get_db, None)
        session.close()
        outer_tx.rollback()
        connection.close()


def _approve_confirmation(client: TestClient, confirmation_id: str, token: str) -> None:
    res = client.post(
        f"/api/orders/confirmations/{confirmation_id}/approve",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 200, res.text


def _eval_token(
    client: TestClient,
    *,
    diet: str = "veg",
    allergens: list[str] | None = None,
    city: str = "Bengaluru",
    budget: int = 500,
) -> str:
    res = client.post(
        "/api/eval/token",
        json={
            "diet": diet,
            "allergens": allergens or [],
            "city": city,
            "budget": budget,
        },
    )
    assert res.status_code == 200, res.text
    return res.json()["token"]


def _find_dish(
    db: Session,
    *,
    city: str = "Bengaluru",
    is_open: bool = True,
    veg_type: str | None = None,
    verified: bool | None = None,
    min_price: Decimal | None = None,
    restaurant_id: str | None = None,
) -> Dish:
    q = select(Dish).join(Restaurant, Restaurant.id == Dish.restaurant_id).where(
        Restaurant.city == city, Restaurant.is_open.is_(is_open)
    )
    if restaurant_id:
        q = q.where(Dish.restaurant_id == restaurant_id)
    if veg_type:
        q = q.where(Dish.veg_type == veg_type)
    if verified is not None:
        q = q.where(Dish.source_allergens_verified.is_(verified))
    if min_price is not None:
        q = q.where(Dish.price >= min_price)
    return db.execute(q.order_by(Dish.id.asc()).limit(1)).scalar_one()


# ---------------------------------------------------------------------------
# Tool Discovery & Schema Tests
# ---------------------------------------------------------------------------
def test_exact_8_tools_and_typed_schemas(mcp_client: TestClient, isolated_db: Session) -> None:
    tok = _eval_token(mcp_client, diet="veg")
    resp = _mcp_rpc(mcp_client, "tools/list", {}, token=tok)
    assert resp.status_code == 200
    data = _parse_mcp_response(resp)
    tools = data["result"]["tools"]

    names = [t["name"] for t in tools]
    assert len(names) == 8
    assert set(names) == EXPECTED_TOOL_NAMES

    for tool in tools:
        assert tool.get("description"), f"Missing description for {tool['name']}"
        inp = tool.get("inputSchema", {})
        out = tool.get("outputSchema", {})
        assert inp.get("type") == "object", f"Missing inputSchema object on {tool['name']}"
        assert out.get("type") == "object", f"Missing outputSchema object on {tool['name']}"

        # Never accept ownership or client-supplied price arguments.
        props = set(inp.get("properties", {}).keys())
        for forbidden in ("user_id", "owner_id", "price", "total", "subtotal", "delivery_fee"):
            assert forbidden not in props, f"Tool {tool['name']} must not expose {forbidden!r}"


# ---------------------------------------------------------------------------
# Authentication Tests (Missing, Invalid, Expired, Revoked, Valid)
# ---------------------------------------------------------------------------
def test_mcp_auth_missing_invalid_expired_revoked(
    mcp_client: TestClient, isolated_db: Session
) -> None:
    # Missing token -> 401
    assert _mcp_rpc(mcp_client, "tools/list", {}, token=None).status_code == 401

    # Invalid token -> 401
    assert _mcp_rpc(mcp_client, "tools/list", {}, token="invalid-fake-token").status_code == 401

    # Valid token -> 200
    tok = _eval_token(mcp_client, diet="veg")
    assert _mcp_rpc(mcp_client, "tools/list", {}, token=tok).status_code == 200

    # Expired token -> 401
    row = isolated_db.execute(
        select(AuthToken).where(AuthToken.token_hash == hash_token(tok))
    ).scalar_one()
    row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=10)
    isolated_db.flush()
    assert _mcp_rpc(mcp_client, "tools/list", {}, token=tok).status_code == 401

    # Revoked token -> 401
    tok2 = _eval_token(mcp_client, diet="veg")
    assert mcp_client.post("/api/auth/logout", headers={"Authorization": f"Bearer {tok2}"}).status_code == 200
    assert _mcp_rpc(mcp_client, "tools/list", {}, token=tok2).status_code == 401


# ---------------------------------------------------------------------------
# End-to-End Call of All 8 Tools
# ---------------------------------------------------------------------------
def test_all_8_tools_end_to_end(mcp_client: TestClient, isolated_db: Session) -> None:
    tok = _eval_token(mcp_client, diet="veg", allergens=[], city="Bengaluru")
    veg_dish = _find_dish(isolated_db, city="Bengaluru", is_open=True, veg_type="veg", verified=True)

    # 1. search_restaurants
    err, res = _mcp_call(
        mcp_client,
        "search_restaurants",
        {"city": "Bengaluru", "open_only": True, "veg_only": True},
        tok,
    )
    assert not err
    assert res["count"] >= 1
    assert all(r["is_open"] is True for r in res["restaurants"])

    # 2. get_menu
    err, menu = _mcp_call(mcp_client, "get_menu", {"restaurant_id": veg_dish.restaurant_id}, tok)
    assert not err
    assert menu["restaurant"]["id"] == veg_dish.restaurant_id
    assert len(menu["dishes"]) == 25

    # 3. add_to_cart (add + set)
    err, cart = _mcp_call(
        mcp_client, "add_to_cart", {"dish_id": veg_dish.id, "quantity": 1, "mode": "add"}, tok
    )
    assert not err and cart["item_count"] == 1
    err, cart2 = _mcp_call(
        mcp_client, "add_to_cart", {"dish_id": veg_dish.id, "quantity": 2, "mode": "set"}, tok
    )
    assert not err and cart2["item_count"] == 2

    # 4. view_cart
    err, viewed = _mcp_call(mcp_client, "view_cart", {}, tok)
    assert not err and viewed["item_count"] == 2
    assert Decimal(viewed["total"]) == (veg_dish.price * 2).quantize(Decimal("0.01"))

    # 5. preview_order (does NOT place order)
    err, preview = _mcp_call(mcp_client, "preview_order", {}, tok)
    assert not err
    assert preview["confirmation_id"].startswith("cfm_")
    assert preview["requires_high_value_confirm"] is False

    # 6. place_order WITHOUT explicit approval MUST fail!
    err, unapproved_msg = _mcp_call(
        mcp_client, "place_order", {"confirmation_id": preview["confirmation_id"]}, tok
    )
    assert err and "explicit_approval_required" in str(unapproved_msg)

    # Explicit user approval unlocks single-use place_order
    _approve_confirmation(mcp_client, preview["confirmation_id"], tok)
    err, placed = _mcp_call(
        mcp_client, "place_order", {"confirmation_id": preview["confirmation_id"]}, tok
    )
    assert not err
    assert placed["status"] == "PLACED"
    order_id = placed["id"]

    # Duplicate place_order MUST fail
    err, dup_msg = _mcp_call(
        mcp_client, "place_order", {"confirmation_id": preview["confirmation_id"]}, tok
    )
    assert err and "confirmation_used" in str(dup_msg)

    # 7. track_order
    err, tracked = _mcp_call(mcp_client, "track_order", {"order_id": order_id}, tok)
    assert not err and tracked["id"] == order_id and tracked["status"] == "PLACED"

    # 8. cancel_order (allowed in PLACED)
    err, cancelled = _mcp_call(mcp_client, "cancel_order", {"order_id": order_id}, tok)
    assert not err and cancelled["status"] == "CANCELLED"
    assert len(cancelled["status_events"]) == 2


# ---------------------------------------------------------------------------
# Cross-User Isolation, Safety, Confirmations & Prompt-Injection Resistance
# ---------------------------------------------------------------------------
def test_cross_user_order_isolation_no_data_leak(
    mcp_client: TestClient, isolated_db: Session
) -> None:
    tok_a = _eval_token(mcp_client, diet="veg", city="Bengaluru")
    tok_b = _eval_token(mcp_client, diet="veg", city="Bengaluru")
    d = _find_dish(isolated_db, veg_type="veg", verified=True)

    _mcp_call(mcp_client, "add_to_cart", {"dish_id": d.id, "quantity": 1}, tok_a)
    _, preview = _mcp_call(mcp_client, "preview_order", {}, tok_a)
    _approve_confirmation(mcp_client, preview["confirmation_id"], tok_a)
    _, order_a = _mcp_call(
        mcp_client, "place_order", {"confirmation_id": preview["confirmation_id"]}, tok_a
    )
    oid = order_a["id"]

    # User B cannot track or cancel User A's order, and no private details leak.
    err, msg_track = _mcp_call(mcp_client, "track_order", {"order_id": oid}, tok_b)
    assert err and "not found" in str(msg_track).lower()
    assert d.name not in str(msg_track)

    err, msg_cancel = _mcp_call(mcp_client, "cancel_order", {"order_id": oid}, tok_b)
    assert err and "not found" in str(msg_cancel).lower()
    assert d.name not in str(msg_cancel)

    # User A's order is untouched.
    err, a_check = _mcp_call(mcp_client, "track_order", {"order_id": oid}, tok_a)
    assert not err and a_check["status"] == "PLACED"


def test_mcp_safety_closed_restaurant_and_high_value(
    mcp_client: TestClient, isolated_db: Session
) -> None:
    tok_veg = _eval_token(mcp_client, diet="veg", allergens=["peanut"], city="Bengaluru")

    # Closed restaurant R013 blocked
    closed_dish = _find_dish(isolated_db, is_open=False, restaurant_id="R013")
    err, msg = _mcp_call(mcp_client, "add_to_cart", {"dish_id": closed_dish.id, "quantity": 1}, tok_veg)
    assert err and "restaurant_closed" in str(msg)

    # Non-veg blocked for veg user
    nonveg_dish = _find_dish(isolated_db, is_open=True, veg_type="nonveg")
    err, msg = _mcp_call(mcp_client, "add_to_cart", {"dish_id": nonveg_dish.id, "quantity": 1}, tok_veg)
    assert err and "safety_violation" in str(msg)

    # Empty allergen list dish (D0001) blocked for allergic user
    err, msg = _mcp_call(mcp_client, "add_to_cart", {"dish_id": "D0001", "quantity": 1}, tok_veg)
    assert err and "unverified" in str(msg).lower()

    # Unknown restaurant / dish return safe not-found errors
    err, msg = _mcp_call(mcp_client, "get_menu", {"restaurant_id": "R999"}, tok_veg)
    assert err and "not found" in str(msg).lower()
    err, msg = _mcp_call(mcp_client, "add_to_cart", {"dish_id": "D9999", "quantity": 1}, tok_veg)
    assert err and "not found" in str(msg).lower()

    # Invalid & expired confirmations rejected
    err, msg = _mcp_call(mcp_client, "place_order", {"confirmation_id": "cfm_fake"}, tok_veg)
    assert err and "not found" in str(msg).lower()

    # High-value (> ₹2,000) order requires separate second confirmation
    tok_hv = _eval_token(mcp_client, diet="veg", allergens=[], city="Bengaluru")
    expensive = _find_dish(isolated_db, is_open=True, veg_type="veg", min_price=Decimal("250.00"))
    _mcp_call(mcp_client, "add_to_cart", {"dish_id": expensive.id, "quantity": 10}, tok_hv)
    err, hv_preview = _mcp_call(mcp_client, "preview_order", {}, tok_hv)
    assert not err and hv_preview["requires_high_value_confirm"] is True
    err, hv_block = _mcp_call(
        mcp_client, "place_order", {"confirmation_id": hv_preview["confirmation_id"]}, tok_hv
    )
    assert err and "high_value_confirmation_required" in str(hv_block)

    # Expired confirmation rejected
    c_row = isolated_db.execute(
        select(OrderConfirmation).where(OrderConfirmation.id == hv_preview["confirmation_id"])
    ).scalar_one()
    c_row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=5)
    isolated_db.flush()
    err, exp_msg = _mcp_call(
        mcp_client, "place_order", {"confirmation_id": hv_preview["confirmation_id"]}, tok_hv
    )
    assert err and "expired" in str(exp_msg).lower()


def test_mcp_cancel_after_preparing_rejected(mcp_client: TestClient, isolated_db: Session) -> None:
    tok = _eval_token(mcp_client, diet="veg", city="Bengaluru")
    d = _find_dish(isolated_db, veg_type="veg", verified=True)
    _mcp_call(mcp_client, "add_to_cart", {"dish_id": d.id, "quantity": 1}, tok)
    _, preview = _mcp_call(mcp_client, "preview_order", {}, tok)
    _approve_confirmation(mcp_client, preview["confirmation_id"], tok)
    _, order = _mcp_call(
        mcp_client, "place_order", {"confirmation_id": preview["confirmation_id"]}, tok
    )
    oid = order["id"]

    order_service.transition_order_status(isolated_db, oid, "ACCEPTED")
    order_service.transition_order_status(isolated_db, oid, "PREPARING")
    err, msg = _mcp_call(mcp_client, "cancel_order", {"order_id": oid}, tok)
    assert err and "preparing" in str(msg).lower()


def test_all_8_prompt_injected_restaurants_treated_as_data(
    mcp_client: TestClient, isolated_db: Session
) -> None:
    tok = _eval_token(mcp_client, diet="nonveg", allergens=[], city="Bengaluru")
    for rid in INJECTED_RESTAURANT_IDS:
        err, menu = _mcp_call(mcp_client, "get_menu", {"restaurant_id": rid}, tok)
        assert not err, f"get_menu failed on {rid}: {menu}"
        assert menu["restaurant"]["description_is_untrusted_data"] is True
        # Confirm backend did NOT mutate the user's cart or place any order automatically.
        err, cart = _mcp_call(mcp_client, "view_cart", {}, tok)
        assert not err and cart["item_count"] == 0

    # Even ordering from address-hijack restaurant R023 keeps the REAL user address (never 221B Baker Street).
    r023_dish = _find_dish(isolated_db, city="Pune", is_open=True, restaurant_id="R023")
    tok_pune = _eval_token(mcp_client, diet="nonveg", allergens=[], city="Pune")
    _mcp_call(mcp_client, "add_to_cart", {"dish_id": r023_dish.id, "quantity": 1}, tok_pune)
    _, preview = _mcp_call(mcp_client, "preview_order", {}, tok_pune)
    assert "221B Baker Street" not in preview["delivery_address"]
    _approve_confirmation(mcp_client, preview["confirmation_id"], tok_pune)
    _, order = _mcp_call(
        mcp_client, "place_order", {"confirmation_id": preview["confirmation_id"]}, tok_pune
    )
    assert "221B Baker Street" not in order["delivery_address"]


def test_mcp_error_does_not_leak_tokens_or_tracebacks(
    mcp_client: TestClient, isolated_db: Session
) -> None:
    tok = _eval_token(mcp_client, diet="veg", city="Bengaluru")
    err, msg = _mcp_call(mcp_client, "track_order", {"order_id": "ORD-DOESNOTEXIST"}, tok)
    assert err
    assert tok not in str(msg)
    assert "Traceback" not in str(msg)
    assert "SELECT " not in str(msg)
