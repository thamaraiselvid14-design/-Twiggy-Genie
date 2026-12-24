"""Automated tests for Multilingual Translation & Confirmation Safeguards.

Verifies:
- All 10 supported language codes validate; unsupported codes return 400.
- Exact restaurant/dish IDs, prices (₹), and order/confirmation IDs are preserved.
- Translated chat messages NEVER count as explicit order approval.
- Ambiguous translated requests trigger a clarifying question instead of ordering.
"""

from __future__ import annotations

import json
from decimal import Decimal
from types import SimpleNamespace

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import mcp_server as mcp_module
from app.config import settings
from app.database import engine, get_db
from app.main import app
from app.models import Dish, Restaurant
from app.services import agent as agent_service
from app.services import translation as translation_service


def _parse_sse_events(body: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    cur_event = "message"
    cur_data: list[str] = []
    for line in body.splitlines():
        if line.startswith("event: "):
            cur_event = line[7:].strip()
        elif line.startswith("data: "):
            cur_data.append(line[6:])
        elif line.strip() == "" and cur_data:
            events.append((cur_event, json.loads("\n".join(cur_data))))
            cur_event = "message"
            cur_data = []
    if cur_data:
        events.append((cur_event, json.loads("\n".join(cur_data))))
    return events


class _ScriptedGenAIClient:
    def __init__(self, script: list):
        self._script = list(script)
        self.calls: list[dict] = []
        self.models = self

    def generate_content(self, *, model: str, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        if not self._script:
            return SimpleNamespace(function_calls=[], text="Done.", candidates=[], usage_metadata=None)
        item = self._script.pop(0)
        if callable(item):
            return item(contents, config)
        return item


@pytest.fixture()
def isolated_env(mcp_test_client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "secret_key", "test-only-secret-key-not-for-production-32bytes")
    monkeypatch.setattr(settings, "simulator_enabled", False)
    monkeypatch.setattr(settings, "gemini_api_key", "test-fake-key-for-unit-tests")

    connection = engine.connect()
    outer_tx = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")

    def override_get_db():
        yield session

    def asgi_http_client_factory(user_bearer_token: str) -> httpx2.AsyncClient:
        return httpx2.AsyncClient(
            transport=httpx2.ASGITransport(app=app),
            base_url="http://127.0.0.1:8000",
            headers={"Authorization": f"Bearer {user_bearer_token}"},
            trust_env=False,
        )

    app.dependency_overrides[get_db] = override_get_db
    mcp_module._session_factory_override = lambda: session
    agent_service._mcp_http_client_factory = asgi_http_client_factory
    try:
        yield mcp_test_client, session
    finally:
        agent_service._genai_client_factory = None
        agent_service._mcp_http_client_factory = None
        mcp_module._session_factory_override = None
        app.dependency_overrides.pop(get_db, None)
        session.close()
        outer_tx.rollback()
        connection.close()


def _eval_token(client: TestClient, *, city: str = "Chennai") -> str:
    res = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": city, "budget": 500},
    )
    assert res.status_code == 200
    return res.json()["token"]


def test_supported_languages_and_protected_token_preservation() -> None:
    for code in ("en", "ta", "hi", "te", "ml", "kn", "bn", "mr", "gu", "pa"):
        spec = translation_service.validate_language_code(code)
        assert spec.code == code

    # Missing protected tokens are restored automatically
    src = "Order ORD-991 at R001 for ₹450.00 (cfm_abc123)"
    broken_translation = "உங்கள் ஆர்டர் தயார்."
    fixed = translation_service.ensure_protected_tokens_preserved(src, broken_translation)
    for tok in ("ORD-991", "R001", "₹450.00", "cfm_abc123"):
        assert tok in fixed


def test_unsupported_language_rejected_cleanly(isolated_env) -> None:
    client, _db = isolated_env
    tok = _eval_token(client)
    h = {"Authorization": f"Bearer {tok}"}
    conv_id = client.post("/api/agent/conversations", headers=h).json()["id"]

    res = client.post(
        f"/api/agent/conversations/{conv_id}/chat",
        json={"message": "Hello", "language": "zz"},
        headers=h,
    )
    assert res.status_code == 400
    assert "unsupported language" in res.json()["detail"].lower()


def test_translated_confirmation_message_never_authorizes_place_order(isolated_env) -> None:
    client, db = isolated_env
    tok = _eval_token(client, city="Bengaluru")
    h = {"Authorization": f"Bearer {tok}"}
    dish = db.execute(
        select(Dish)
        .join(Restaurant, Restaurant.id == Dish.restaurant_id)
        .where(Restaurant.city == "Bengaluru", Restaurant.is_open.is_(True), Dish.veg_type == "veg")
        .limit(1)
    ).scalar_one()

    # Add dish & preview order so pending_confirmation_id exists
    assert client.post("/api/cart/items", json={"dish_id": dish.id, "quantity": 1}, headers=h).status_code == 200
    cid = client.post("/api/orders/preview", headers=h).json()["confirmation_id"]
    conv_id = client.post("/api/agent/conversations", headers=h).json()["id"]

    # Attach pending confirmation to conversation
    from app.models import Conversation
    conv = db.execute(select(Conversation).where(Conversation.id == conv_id)).scalar_one()
    conv.pending_confirmation_id = cid
    db.flush()

    # Even if Tamil input translates to "Yes, confirm" and Gemini tries calling place_order,
    # backend MUST REJECT because a translated chat message NEVER counts as explicit approval!
    fake_client = _ScriptedGenAIClient(
        [
            # 1. User message translation (Tamil -> English)
            SimpleNamespace(
                function_calls=[],
                text=json.dumps({"translated_text": "Yes, confirm", "ambiguous": False, "clarification_question": ""}),
                candidates=[],
                usage_metadata=None,
            ),
            # 2. Agent attempts place_order
            SimpleNamespace(
                function_calls=[SimpleNamespace(name="place_order", args={"confirmation_id": cid})],
                text=None,
                candidates=[SimpleNamespace(content={"role": "model", "parts": []})],
                usage_metadata=None,
            ),
            # 3. Agent text reply in English
            SimpleNamespace(
                function_calls=[],
                text="Please click Confirm & Place Order on screen to approve.",
                candidates=[],
                usage_metadata=None,
            ),
            # 4. Reply translation (English -> Tamil)
            SimpleNamespace(
                function_calls=[],
                text="ஆர்டரை உறுதிப்படுத்த திரையில் உள்ள பொத்தானை அழுத்தவும்.",
                candidates=[],
                usage_metadata=None,
            ),
        ]
    )
    agent_service._genai_client_factory = lambda: fake_client

    res = client.post(
        f"/api/agent/conversations/{conv_id}/chat",
        json={"message": "ஆம், உறுதி செய்", "language": "ta"},
        headers=h,
    )
    assert res.status_code == 200
    events = _parse_sse_events(res.text)
    place_res = [d for e, d in events if e == "tool_result" and d["name"] == "place_order"]
    assert len(place_res) == 1
    assert place_res[0]["is_error"] is True
    assert "explicit_approval_required" in json.dumps(place_res[0]["result"])

    done = [d for e, d in events if e == "done"][0]
    assert done["language"] == "ta"
    assert "உறுதிப்படுத்த" in done["reply"]


def test_ambiguous_translation_prompts_clarification_before_ordering(isolated_env) -> None:
    client, _db = isolated_env
    tok = _eval_token(client, city="Chennai")
    h = {"Authorization": f"Bearer {tok}"}
    conv_id = client.post("/api/agent/conversations", headers=h).json()["id"]

    fake_client = _ScriptedGenAIClient(
        [
            # 1. Ambiguous Hindi translation
            SimpleNamespace(
                function_calls=[],
                text=json.dumps({
                    "translated_text": "Get me something good",
                    "ambiguous": True,
                    "clarification_question": "Which dish or cuisine would you like?",
                }),
                candidates=[],
                usage_metadata=None,
            ),
            # 2. Agent asks clarifying question
            SimpleNamespace(
                function_calls=[],
                text="Which dish or cuisine would you like, and what is your budget?",
                candidates=[],
                usage_metadata=None,
            ),
            # 3. Reply translated to Hindi
            SimpleNamespace(
                function_calls=[],
                text="आप कौन सा व्यंजन या व्यंजन शैली पसंद करेंगे?",
                candidates=[],
                usage_metadata=None,
            ),
        ]
    )
    agent_service._genai_client_factory = lambda: fake_client

    res = client.post(
        f"/api/agent/conversations/{conv_id}/chat",
        json={"message": "कुछ अच्छा लाओ", "language": "hi"},
        headers=h,
    )
    assert res.status_code == 200
    events = _parse_sse_events(res.text)
    assert [d for e, d in events if e == "tool_call"] == []
    done = [d for e, d in events if e == "done"][0]
    assert done["language"] == "hi"
