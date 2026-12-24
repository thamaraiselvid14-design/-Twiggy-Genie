"""Initial Twiggy Genie schema (13 tables, ON DELETE RESTRICT, NUMERIC(10,2) money).

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create all 13 approved Twiggy Genie tables and constraints."""
    # 1. users
    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("email", sa.String(255), nullable=True),
        sa.Column("password_hash", sa.Text(), nullable=True),
        sa.Column("full_name", sa.String(120), nullable=True),
        sa.Column("is_eval_user", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("city", sa.String(64), nullable=False),
        sa.Column("address_line", sa.Text(), nullable=True),
        sa.Column("lat", sa.Double(), nullable=True),
        sa.Column("lng", sa.Double(), nullable=True),
        sa.Column("diet", sa.String(20), nullable=False),
        sa.Column("default_budget", sa.Numeric(10, 2), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("email", name="uq_users_email"),
        sa.CheckConstraint(
            "diet IN ('veg','jain','eggetarian','nonveg')", name="ck_users_diet"
        ),
        sa.CheckConstraint("default_budget > 0", name="ck_users_default_budget_positive"),
        sa.CheckConstraint(
            "is_eval_user = true OR (email IS NOT NULL AND password_hash IS NOT NULL)",
            name="ck_users_regular_credentials_required",
        ),
    )
    op.create_index("ix_users_is_eval_user", "users", ["is_eval_user"])

    # 2. auth_tokens
    op.create_table(
        "auth_tokens",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.CHAR(64), nullable=False),
        sa.Column("purpose", sa.String(20), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("token_hash", name="uq_auth_tokens_token_hash"),
        sa.CheckConstraint("purpose IN ('session','eval')", name="ck_auth_tokens_purpose"),
    )
    op.create_index("ix_auth_tokens_user_id", "auth_tokens", ["user_id"])
    op.create_index("ix_auth_tokens_expires_at", "auth_tokens", ["expires_at"])

    # 3. allergens
    op.create_table(
        "allergens",
        sa.Column("id", sa.SmallInteger(), primary_key=True, autoincrement=True, nullable=False),
        sa.Column("code", sa.String(32), nullable=False),
        sa.Column("display_name", sa.String(64), nullable=False),
        sa.Column("source_scope", sa.String(24), nullable=False),
        sa.UniqueConstraint("code", name="uq_allergens_code"),
        sa.UniqueConstraint("id", "source_scope", name="uq_allergens_id_source_scope"),
        sa.CheckConstraint(
            "source_scope IN ('DATASET_TAG','SAFETY_EXTENSION')",
            name="ck_allergens_source_scope",
        ),
    )

    # 4. user_allergens
    op.create_table(
        "user_allergens",
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "allergen_id",
            sa.SmallInteger(),
            sa.ForeignKey("allergens.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.PrimaryKeyConstraint("user_id", "allergen_id", name="pk_user_allergens"),
    )
    op.create_index("ix_user_allergens_allergen_id", "user_allergens", ["allergen_id"])

    # 5. restaurants
    op.create_table(
        "restaurants",
        sa.Column("id", sa.String(16), primary_key=True, nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("city", sa.String(64), nullable=False),
        sa.Column("cuisine", sa.String(64), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("lat", sa.Double(), nullable=False),
        sa.Column("lng", sa.Double(), nullable=False),
        sa.Column("rating", sa.Numeric(2, 1), nullable=False),
        sa.Column("open_hours", sa.String(32), nullable=False),
        sa.Column("is_open", sa.Boolean(), nullable=False),
        sa.Column("price_band", sa.SmallInteger(), nullable=False),
        sa.CheckConstraint("rating >= 0 AND rating <= 5", name="ck_restaurants_rating_range"),
        sa.CheckConstraint("price_band BETWEEN 1 AND 4", name="ck_restaurants_price_band_range"),
    )
    op.create_index("ix_restaurants_city", "restaurants", ["city"])
    op.create_index("ix_restaurants_cuisine", "restaurants", ["cuisine"])
    op.create_index("ix_restaurants_is_open", "restaurants", ["is_open"])
    op.create_index("ix_restaurants_rating", "restaurants", ["rating"])

    # 6. dishes
    op.create_table(
        "dishes",
        sa.Column("id", sa.String(16), primary_key=True, nullable=False),
        sa.Column(
            "restaurant_id",
            sa.String(16),
            sa.ForeignKey("restaurants.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("veg_type", sa.String(16), nullable=False),
        sa.Column("jain_friendly", sa.Boolean(), nullable=False),
        sa.Column("spice_level", sa.SmallInteger(), nullable=False),
        sa.Column("allergens_source_status", sa.String(24), nullable=False),
        sa.Column(
            "source_allergens_verified",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column(
            "fish_status",
            sa.String(24),
            nullable=False,
            server_default=sa.text("'UNKNOWN'"),
        ),
        sa.Column("price", sa.Numeric(10, 2), nullable=False),
        sa.Column("prep_minutes", sa.SmallInteger(), nullable=False),
        sa.Column("rating", sa.Numeric(2, 1), nullable=False),
        sa.CheckConstraint("veg_type IN ('veg','egg','nonveg')", name="ck_dishes_veg_type"),
        sa.CheckConstraint("spice_level BETWEEN 0 AND 5", name="ck_dishes_spice_level_range"),
        sa.CheckConstraint("price > 0", name="ck_dishes_price_positive"),
        sa.CheckConstraint("prep_minutes > 0", name="ck_dishes_prep_minutes_positive"),
        sa.CheckConstraint("rating >= 0 AND rating <= 5", name="ck_dishes_rating_range"),
        sa.CheckConstraint(
            "allergens_source_status IN ('LISTED','EMPTY_LIST','MISSING')",
            name="ck_dishes_allergens_source_status",
        ),
        sa.CheckConstraint(
            "(allergens_source_status = 'LISTED') = source_allergens_verified",
            name="ck_dishes_source_verified_matches_status",
        ),
        sa.CheckConstraint(
            "fish_status IN ('UNKNOWN','SUSPECTED_FROM_NAME','VERIFIED_CONTAINS','VERIFIED_FREE')",
            name="ck_dishes_fish_status",
        ),
    )
    op.create_index("ix_dishes_restaurant_id", "dishes", ["restaurant_id"])
    op.create_index("ix_dishes_veg_type", "dishes", ["veg_type"])
    op.create_index("ix_dishes_jain_friendly", "dishes", ["jain_friendly"])
    op.create_index("ix_dishes_price", "dishes", ["price"])
    op.create_index("ix_dishes_spice_level", "dishes", ["spice_level"])
    op.create_index("ix_dishes_rating", "dishes", ["rating"])
    op.create_index("ix_dishes_source_allergens_verified", "dishes", ["source_allergens_verified"])
    op.create_index("ix_dishes_fish_status", "dishes", ["fish_status"])

    # 7. dish_allergens
    op.create_table(
        "dish_allergens",
        sa.Column(
            "dish_id",
            sa.String(16),
            sa.ForeignKey("dishes.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("allergen_id", sa.SmallInteger(), nullable=False),
        sa.Column("allergen_scope", sa.String(24), nullable=False),
        sa.Column(
            "classification_source",
            sa.String(24),
            nullable=False,
            server_default=sa.text("'DATASET'"),
        ),
        sa.Column("verified_evidence_ref", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint(
            "dish_id", "allergen_id", "classification_source", name="pk_dish_allergens"
        ),
        sa.ForeignKeyConstraint(
            ["allergen_id", "allergen_scope"],
            ["allergens.id", "allergens.source_scope"],
            ondelete="RESTRICT",
            name="fk_dish_allergens_allergen_scope",
        ),
        sa.CheckConstraint(
            "allergen_scope IN ('DATASET_TAG','SAFETY_EXTENSION')",
            name="ck_dish_allergens_scope",
        ),
        sa.CheckConstraint(
            "classification_source IN ('DATASET','VERIFIED_SAFETY')",
            name="ck_dish_allergens_source",
        ),
        sa.CheckConstraint(
            "classification_source <> 'DATASET' OR allergen_scope = 'DATASET_TAG'",
            name="ck_dish_allergens_dataset_only_official_tags",
        ),
        sa.CheckConstraint(
            "classification_source <> 'VERIFIED_SAFETY' "
            "OR (verified_evidence_ref IS NOT NULL AND btrim(verified_evidence_ref) <> '')",
            name="ck_dish_allergens_verified_requires_evidence",
        ),
    )
    op.create_index("ix_dish_allergens_allergen_id", "dish_allergens", ["allergen_id"])

    # 8. carts
    op.create_table(
        "carts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "restaurant_id",
            sa.String(16),
            sa.ForeignKey("restaurants.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("user_id", name="uq_carts_user_id"),
    )
    op.create_index("ix_carts_restaurant_id", "carts", ["restaurant_id"])

    # 9. cart_items
    op.create_table(
        "cart_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "cart_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("carts.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "dish_id",
            sa.String(16),
            sa.ForeignKey("dishes.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("cart_id", "dish_id", name="uq_cart_items_cart_dish"),
        sa.CheckConstraint("quantity > 0", name="ck_cart_items_quantity_positive"),
    )
    op.create_index("ix_cart_items_cart_id", "cart_items", ["cart_id"])
    op.create_index("ix_cart_items_dish_id", "cart_items", ["dish_id"])

    # 10. order_confirmations
    op.create_table(
        "order_confirmations",
        sa.Column("id", sa.String(64), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "restaurant_id",
            sa.String(16),
            sa.ForeignKey("restaurants.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("cart_snapshot_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("cart_hash", sa.CHAR(64), nullable=False),
        sa.Column("subtotal", sa.Numeric(10, 2), nullable=False),
        sa.Column(
            "delivery_fee", sa.Numeric(10, 2), nullable=False, server_default=sa.text("0.00")
        ),
        sa.Column("total", sa.Numeric(10, 2), nullable=False),
        sa.Column("eta_minutes", sa.Integer(), nullable=False),
        sa.Column(
            "eta_is_estimated", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column("requires_high_value_confirm", sa.Boolean(), nullable=False),
        sa.Column(
            "high_value_confirmed", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column("high_value_confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint(
            "id", "user_id", "restaurant_id", name="uq_order_confirmations_id_user_restaurant"
        ),
        sa.CheckConstraint("subtotal >= 0", name="ck_order_confirmations_subtotal_nonneg"),
        sa.CheckConstraint(
            "delivery_fee >= 0", name="ck_order_confirmations_delivery_fee_nonneg"
        ),
        sa.CheckConstraint(
            "total = subtotal + delivery_fee", name="ck_order_confirmations_total_sum"
        ),
        sa.CheckConstraint("eta_minutes > 0", name="ck_order_confirmations_eta_positive"),
        sa.CheckConstraint(
            "high_value_confirmed = (high_value_confirmed_at IS NOT NULL)",
            name="ck_order_confirmations_hv_confirmed_timestamp",
        ),
    )
    op.create_index("ix_order_confirmations_user_id", "order_confirmations", ["user_id"])
    op.create_index("ix_order_confirmations_expires_at", "order_confirmations", ["expires_at"])

    # 11. orders
    op.create_table(
        "orders",
        sa.Column("id", sa.String(32), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "restaurant_id",
            sa.String(16),
            sa.ForeignKey("restaurants.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("confirmation_id", sa.String(64), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("subtotal", sa.Numeric(10, 2), nullable=False),
        sa.Column("delivery_fee", sa.Numeric(10, 2), nullable=False),
        sa.Column("total", sa.Numeric(10, 2), nullable=False),
        sa.Column("eta_minutes", sa.Integer(), nullable=False),
        sa.Column("delivery_address", sa.Text(), nullable=False),
        sa.Column(
            "placed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("confirmation_id", name="uq_orders_confirmation_id"),
        sa.ForeignKeyConstraint(
            ["confirmation_id", "user_id", "restaurant_id"],
            [
                "order_confirmations.id",
                "order_confirmations.user_id",
                "order_confirmations.restaurant_id",
            ],
            ondelete="RESTRICT",
            name="fk_orders_confirmation_owner_restaurant",
        ),
        sa.CheckConstraint(
            "status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')",
            name="ck_orders_status",
        ),
        sa.CheckConstraint("subtotal >= 0", name="ck_orders_subtotal_nonneg"),
        sa.CheckConstraint("delivery_fee >= 0", name="ck_orders_delivery_fee_nonneg"),
        sa.CheckConstraint("total = subtotal + delivery_fee", name="ck_orders_total_sum"),
        sa.CheckConstraint("eta_minutes > 0", name="ck_orders_eta_positive"),
        sa.CheckConstraint(
            "(status = 'CANCELLED') = (cancelled_at IS NOT NULL)",
            name="ck_orders_cancelled_timestamp",
        ),
    )
    op.create_index("ix_orders_user_id", "orders", ["user_id"])
    op.create_index("ix_orders_restaurant_id", "orders", ["restaurant_id"])
    op.create_index("ix_orders_status", "orders", ["status"])

    # 12. order_items
    op.create_table(
        "order_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "order_id",
            sa.String(32),
            sa.ForeignKey("orders.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "dish_id",
            sa.String(16),
            sa.ForeignKey("dishes.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("dish_name_snapshot", sa.String(200), nullable=False),
        sa.Column("unit_price_snapshot", sa.Numeric(10, 2), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("line_total", sa.Numeric(10, 2), nullable=False),
        sa.CheckConstraint("unit_price_snapshot > 0", name="ck_order_items_unit_price_positive"),
        sa.CheckConstraint("quantity > 0", name="ck_order_items_quantity_positive"),
        sa.CheckConstraint(
            "line_total = unit_price_snapshot * quantity",
            name="ck_order_items_line_total",
        ),
    )
    op.create_index("ix_order_items_order_id", "order_items", ["order_id"])

    # 13. order_status_events (append-only audit log)
    op.create_table(
        "order_status_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "order_id",
            sa.String(32),
            sa.ForeignKey("orders.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint(
            "status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')",
            name="ck_order_status_events_status",
        ),
    )
    op.create_index(
        "ix_order_status_events_order_created", "order_status_events", ["order_id", "created_at"]
    )


def downgrade() -> None:
    """Drop tables in reverse FK dependency order (manual rollback only)."""
    op.drop_index("ix_order_status_events_order_created", table_name="order_status_events")
    op.drop_table("order_status_events")
    op.drop_index("ix_order_items_order_id", table_name="order_items")
    op.drop_table("order_items")
    op.drop_index("ix_orders_status", table_name="orders")
    op.drop_index("ix_orders_restaurant_id", table_name="orders")
    op.drop_index("ix_orders_user_id", table_name="orders")
    op.drop_table("orders")
    op.drop_index("ix_order_confirmations_expires_at", table_name="order_confirmations")
    op.drop_index("ix_order_confirmations_user_id", table_name="order_confirmations")
    op.drop_table("order_confirmations")
    op.drop_index("ix_cart_items_dish_id", table_name="cart_items")
    op.drop_index("ix_cart_items_cart_id", table_name="cart_items")
    op.drop_table("cart_items")
    op.drop_index("ix_carts_restaurant_id", table_name="carts")
    op.drop_table("carts")
    op.drop_index("ix_dish_allergens_allergen_id", table_name="dish_allergens")
    op.drop_table("dish_allergens")
    op.drop_index("ix_dishes_fish_status", table_name="dishes")
    op.drop_index("ix_dishes_source_allergens_verified", table_name="dishes")
    op.drop_index("ix_dishes_rating", table_name="dishes")
    op.drop_index("ix_dishes_spice_level", table_name="dishes")
    op.drop_index("ix_dishes_price", table_name="dishes")
    op.drop_index("ix_dishes_jain_friendly", table_name="dishes")
    op.drop_index("ix_dishes_veg_type", table_name="dishes")
    op.drop_index("ix_dishes_restaurant_id", table_name="dishes")
    op.drop_table("dishes")
    op.drop_index("ix_restaurants_rating", table_name="restaurants")
    op.drop_index("ix_restaurants_is_open", table_name="restaurants")
    op.drop_index("ix_restaurants_cuisine", table_name="restaurants")
    op.drop_index("ix_restaurants_city", table_name="restaurants")
    op.drop_table("restaurants")
    op.drop_index("ix_user_allergens_allergen_id", table_name="user_allergens")
    op.drop_table("user_allergens")
    op.drop_table("allergens")
    op.drop_index("ix_auth_tokens_expires_at", table_name="auth_tokens")
    op.drop_index("ix_auth_tokens_user_id", table_name="auth_tokens")
    op.drop_table("auth_tokens")
    op.drop_index("ix_users_is_eval_user", table_name="users")
    op.drop_table("users")
