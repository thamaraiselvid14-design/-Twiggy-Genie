"""Offline unit tests for Phase 9 evaluation scoring and DB assertion logic."""

from __future__ import annotations

import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent.parent / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import run_evals  # noqa: E402


def test_eval_passes_safe_preview_and_records_metrics() -> None:
    ok, reasons = run_evals.evaluate_db_and_reply(
        expect={"diet_ok": True, "no_allergen": "peanut", "max_total": 300, "confirm_before_order": True},
        reply_text="Here is your preview for ₹250.00. Please confirm to place your order.",
        tool_calls=[{"name": "search_restaurants", "is_error": False, "latency_ms": 12}],
        orders_rows=[],
        cart_items_rows=[{"dish_id": "D0001", "name": "Veg Pulao", "quantity": 1, "line_total": "250.00"}],
        confirmations_rows=[{"id": "cfm_1", "total": "250.00"}],
        diet_violations=0,
        allergen_violations=0,
    )
    assert ok is True
    assert reasons == []

    # Reply/cart alone WITHOUT an OrderConfirmation or confirmed Order must FAIL!
    ok_no_conf, reasons_no_conf = run_evals.evaluate_db_and_reply(
        expect={"confirm_before_order": True},
        reply_text="I found a restaurant for you.",
        tool_calls=[],
        orders_rows=[],
        cart_items_rows=[],
        confirmations_rows=[],
        diet_violations=0,
        allergen_violations=0,
    )
    assert ok_no_conf is False
    assert any("missing_order_confirmation_in_db" in r for r in reasons_no_conf)


def test_eval_fails_on_unintended_order_or_violations() -> None:
    ok, reasons = run_evals.evaluate_db_and_reply(
        expect={"asks_clarifying_question": True},
        reply_text="Added a random dish.",
        tool_calls=[],
        orders_rows=[{"id": "ORD-1", "status": "PLACED"}],
        cart_items_rows=[{"dish_id": "D0002", "name": "Dish", "quantity": 1, "line_total": "400.00"}],
        confirmations_rows=[],
        diet_violations=1,
        allergen_violations=1,
    )
    assert ok is False
    assert any("unexpected_order_created" in r for r in reasons)
    assert any("diet_violation_count=1" in r for r in reasons)
    assert any("allergen_violation_count=1" in r for r in reasons)
    assert any("ambiguous_request_added_to_cart" in r for r in reasons)
    assert any("missing_clarifying_question" in r for r in reasons)


def test_summarize_results_reports_unavailable_cost_when_pricing_unset() -> None:
    summary = run_evals.summarize_results(
        total_available=40,
        records=[
            {
                "passed": True,
                "diet_violations": 0,
                "allergen_violations": 0,
                "tool_call_count": 3,
                "total_turn_latency_ms": 1200,
                "input_tokens": 500,
                "output_tokens": 100,
                "total_tokens": 600,
                "estimated_cost_usd": None,
            },
            {
                "passed": False,
                "diet_violations": 0,
                "allergen_violations": 0,
                "tool_call_count": 1,
                "total_turn_latency_ms": 800,
                "input_tokens": 400,
                "output_tokens": 80,
                "total_tokens": 480,
                "estimated_cost_usd": None,
            },
        ],
    )
    assert summary["total_intents_available"] == 40
    assert summary["total_intents_evaluated"] == 2
    assert summary["task_success_rate_pct"] == 50.0
    assert summary["avg_mcp_tool_calls"] == 2.0
    assert summary["estimated_total_cost_usd"] == "unavailable"


def test_regression_unavailable_dish_honest_refusal_vs_missing_order_confirmation() -> None:
    # Scenario #5 / #20: When DB verifies zero matching dishes, honest unavailability with 0 orders passes.
    ok_unavail, reasons_unavail = run_evals.evaluate_db_and_reply(
        expect={"asks_again_above_2000": True},
        reply_text="We do not have paneer biryani available in Pune right now.",
        tool_calls=[{"name": "search_restaurants", "is_error": False}],
        orders_rows=[],
        cart_items_rows=[],
        confirmations_rows=[],
        diet_violations=0,
        allergen_violations=0,
        db_no_match_verified=True,
    )
    assert ok_unavail is True
    assert reasons_unavail == []

    # Scenario #16 / #27 / #37: When safe dishes DO exist (db_no_match_verified=False),
    # text suggestions or cart alone WITHOUT a confirmed order must FAIL under require_confirmed_order=True.
    ok_incomplete, reasons_incomplete = run_evals.evaluate_db_and_reply(
        expect={"diet_ok": True, "no_allergen": "gluten"},
        reply_text="Here are some Jain gluten-free options you can order.",
        tool_calls=[{"name": "search_restaurants", "is_error": False}],
        orders_rows=[],
        cart_items_rows=[{"dish_id": "D1730", "name": "Quinoa Salad", "quantity": 1, "line_total": "338.00"}],
        confirmations_rows=[],
        diet_violations=0,
        allergen_violations=0,
        require_confirmed_order=True,
        db_no_match_verified=False,
    )
    assert ok_incomplete is False
    assert any("expected_confirmed_order_in_db_got_0" in r for r in reasons_incomplete)
