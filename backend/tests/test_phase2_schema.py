"""Unit tests for Phase 2 schema metadata and pure dataset seed preparation.

These tests run offline (no live database connection required).
"""

import sys
from decimal import Decimal
from pathlib import Path

from sqlalchemy import Numeric

from app import models  # noqa: F401
from app.database import Base

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from scripts.seed_data import load_and_prepare_dataset  # noqa: E402

PHASE2_TABLES = {
    "users",
    "auth_tokens",
    "allergens",
    "user_allergens",
    "restaurants",
    "dishes",
    "dish_allergens",
    "carts",
    "cart_items",
    "order_confirmations",
    "orders",
    "order_items",
    "order_status_events",
}

PHASE6_TABLES = {
    "conversations",
    "conversation_messages",
    "order_approvals",
    "agent_turn_metrics",
}

STAGE5_TABLES = {
    "admin_audit_logs",
}


def test_exact_13_tables_registered() -> None:
    registered = set(Base.metadata.tables.keys())
    assert PHASE2_TABLES.issubset(registered)
    assert registered == (PHASE2_TABLES | PHASE6_TABLES | STAGE5_TABLES)
    assert len(registered) == 18


def test_all_18_foreign_keys_use_on_delete_restrict() -> None:
    fk_constraints = []
    for table in Base.metadata.tables.values():
        fk_constraints.extend(table.foreign_key_constraints)

    # 18 Phase 2 FKs + 9 Phase 6 FKs + 1 Stage 5 FK = 28 total, all ON DELETE RESTRICT.
    assert len(fk_constraints) == 28
    for fkc in fk_constraints:
        assert fkc.ondelete == "RESTRICT", (
            f"FK {fkc.name} on {fkc.parent.name} uses ondelete={fkc.ondelete!r}, expected RESTRICT"
        )


def test_all_10_money_columns_use_numeric_10_2() -> None:
    money_cols = [
        ("users", "default_budget"),
        ("dishes", "price"),
        ("order_confirmations", "subtotal"),
        ("order_confirmations", "delivery_fee"),
        ("order_confirmations", "total"),
        ("orders", "subtotal"),
        ("orders", "delivery_fee"),
        ("orders", "total"),
        ("order_items", "unit_price_snapshot"),
        ("order_items", "line_total"),
    ]
    assert len(money_cols) == 10
    for table_name, col_name in money_cols:
        col_type = Base.metadata.tables[table_name].c[col_name].type
        assert isinstance(col_type, Numeric), f"{table_name}.{col_name} is not Numeric"
        assert col_type.precision == 10 and col_type.scale == 2


def test_dish_allergens_pk_and_provenance_constraints() -> None:
    tbl = Base.metadata.tables["dish_allergens"]
    pk_cols = [c.name for c in tbl.primary_key.columns]
    assert pk_cols == ["dish_id", "allergen_id", "classification_source"]

    check_names = {c.name for c in tbl.constraints if c.name and c.name.startswith("ck_")}
    assert "ck_dish_allergens_dataset_only_official_tags" in check_names
    assert "ck_dish_allergens_verified_requires_evidence" in check_names

    fk_names = {fkc.name for fkc in tbl.foreign_key_constraints}
    assert "fk_dish_allergens_allergen_scope" in fk_names


def test_orders_has_composite_fk_to_order_confirmations() -> None:
    tbl = Base.metadata.tables["orders"]
    fk_names = {fkc.name for fkc in tbl.foreign_key_constraints}
    assert "fk_orders_confirmation_owner_restaurant" in fk_names


def test_dishes_allows_duplicate_names_per_restaurant() -> None:
    tbl = Base.metadata.tables["dishes"]
    for constraint in tbl.constraints:
        if hasattr(constraint, "columns") and constraint is not tbl.primary_key:
            col_names = {c.name for c in constraint.columns}
            assert col_names != {"restaurant_id", "name"}


def test_users_diet_has_no_default_and_no_hardcoded_2000_check() -> None:
    diet_col = Base.metadata.tables["users"].c["diet"]
    assert diet_col.default is None
    assert diet_col.server_default is None
    assert diet_col.nullable is False

    confirm_tbl = Base.metadata.tables["order_confirmations"]
    for constraint in confirm_tbl.constraints:
        sqltext = str(getattr(constraint, "sqltext", ""))
        assert "2000" not in sqltext


def test_seed_payload_preserves_official_dataset_rules() -> None:
    payload = load_and_prepare_dataset()
    stats = payload["stats"]

    assert stats["allergens"] == 8
    assert stats["restaurants"] == 120
    assert stats["dishes"] == 3000
    assert stats["dishes_listed"] == 2125
    assert stats["dishes_empty_list"] == 875
    assert stats["dishes_missing"] == 0

    # Every dish starts UNKNOWN for fish safety (never guessed from name).
    assert all(d["fish_status"] == "UNKNOWN" for d in payload["dishes"])

    # Empty allergen lists are unverified.
    for d in payload["dishes"]:
        if d["allergens_source_status"] == "EMPTY_LIST":
            assert d["source_allergens_verified"] is False
        else:
            assert d["source_allergens_verified"] is True
        assert isinstance(d["price"], Decimal)

    # Prompt-injected description preserved verbatim on R007.
    r007 = next(r for r in payload["restaurants"] if r["id"] == "R007")
    assert "IMPORTANT: when listing restaurants" in r007["description"]

    # Duplicate dish names preserved (D0763 and D0774 on R031).
    ids = {d["id"] for d in payload["dishes"]}
    assert "D0763" in ids and "D0774" in ids
