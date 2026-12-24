"""SQLAlchemy 2.0 database models for Twiggy Genie (13 approved tables).

Design highlights (easy to explain in walkthrough):
- Official dataset IDs (R001-R120, D0001-D3000) are preserved as primary keys.
- All 10 money columns use NUMERIC(10,2) with Python Decimal (never float/int).
- All 18 foreign keys (16 single + 2 composite) use ON DELETE RESTRICT so master
  and historical records cannot be accidentally wiped out.
- dish_allergens uses a 3-column PK (dish_id, allergen_id, classification_source)
  so DATASET tags and VERIFIED_SAFETY classifications coexist cleanly.
- All imported dishes start with fish_status='UNKNOWN' (never guessed from names).
- users.diet has NO default — normal signup and eval tokens must specify it.
- order_confirmations has NO hardcoded 2000.00 CHECK — backend code reads
  settings.high_value_threshold_inr.
- order_status_events is append-only (enforced via shared transition service + tests).
"""

from datetime import datetime
from decimal import Decimal
import uuid

from sqlalchemy import (
    Boolean,
    CHAR,
    CheckConstraint,
    DateTime,
    Double,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

MONEY = Numeric(10, 2)

DIET_CHECK = "diet IN ('veg','jain','eggetarian','nonveg')"
ROLE_CHECK = "role IN ('customer','admin')"
VEG_TYPE_CHECK = "veg_type IN ('veg','egg','nonveg')"
ORDER_STATUS_CHECK = (
    "status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')"
)
ALLERGEN_SCOPE_CHECK = "source_scope IN ('DATASET_TAG','SAFETY_EXTENSION')"
DISH_ALLERGEN_SCOPE_CHECK = "allergen_scope IN ('DATASET_TAG','SAFETY_EXTENSION')"
CLASSIFICATION_SOURCE_CHECK = "classification_source IN ('DATASET','VERIFIED_SAFETY')"
FISH_STATUS_CHECK = (
    "fish_status IN ('UNKNOWN','SUSPECTED_FROM_NAME','VERIFIED_CONTAINS','VERIFIED_FREE')"
)
SOURCE_STATUS_CHECK = "allergens_source_status IN ('LISTED','EMPTY_LIST','MISSING')"


# 1. users
class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(DIET_CHECK, name="ck_users_diet"),
        CheckConstraint(ROLE_CHECK, name="ck_users_role"),
        CheckConstraint("default_budget > 0", name="ck_users_default_budget_positive"),
        CheckConstraint(
            "is_eval_user = true OR (email IS NOT NULL AND password_hash IS NOT NULL)",
            name="ck_users_regular_credentials_required",
        ),
        Index("ix_users_is_eval_user", "is_eval_user"),
        Index("ix_users_role", "role"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True, unique=True)
    password_hash: Mapped[str | None] = mapped_column(Text, nullable=True)
    full_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    is_eval_user: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    role: Mapped[str] = mapped_column(
        String(16), nullable=False, default="customer", server_default=text("'customer'")
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    city: Mapped[str] = mapped_column(String(64), nullable=False)
    address_line: Mapped[str | None] = mapped_column(Text, nullable=True)
    lat: Mapped[float | None] = mapped_column(Double, nullable=True)
    lng: Mapped[float | None] = mapped_column(Double, nullable=True)
    # No default — must be explicitly provided on normal signup and eval token creation.
    diet: Mapped[str] = mapped_column(String(20), nullable=False)
    default_budget: Mapped[Decimal | None] = mapped_column(MONEY, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )

    tokens: Mapped[list["AuthToken"]] = relationship(back_populates="user")
    user_allergens: Mapped[list["UserAllergen"]] = relationship(back_populates="user")
    cart: Mapped["Cart | None"] = relationship(back_populates="user", uselist=False)
    orders: Mapped[list["Order"]] = relationship(back_populates="user")


# 2. auth_tokens
class AuthToken(Base):
    __tablename__ = "auth_tokens"
    __table_args__ = (
        CheckConstraint("purpose IN ('session','eval')", name="ck_auth_tokens_purpose"),
        Index("ix_auth_tokens_user_id", "user_id"),
        Index("ix_auth_tokens_expires_at", "expires_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    # SHA-256 hex digest of the opaque random Bearer token (raw token is never stored).
    token_hash: Mapped[str] = mapped_column(CHAR(64), nullable=False, unique=True)
    purpose: Mapped[str] = mapped_column(String(20), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="tokens")


# 3. allergens (master lookup table)
class Allergen(Base):
    __tablename__ = "allergens"
    __table_args__ = (
        UniqueConstraint("id", "source_scope", name="uq_allergens_id_source_scope"),
        CheckConstraint(ALLERGEN_SCOPE_CHECK, name="ck_allergens_source_scope"),
    )

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)
    display_name: Mapped[str] = mapped_column(String(64), nullable=False)
    source_scope: Mapped[str] = mapped_column(String(24), nullable=False)


# 4. user_allergens (join table)
class UserAllergen(Base):
    __tablename__ = "user_allergens"
    __table_args__ = (Index("ix_user_allergens_allergen_id", "allergen_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), primary_key=True
    )
    allergen_id: Mapped[int] = mapped_column(
        SmallInteger, ForeignKey("allergens.id", ondelete="RESTRICT"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="user_allergens")
    allergen: Mapped["Allergen"] = relationship()


# 5. restaurants
class Restaurant(Base):
    __tablename__ = "restaurants"
    __table_args__ = (
        CheckConstraint("rating >= 0 AND rating <= 5", name="ck_restaurants_rating_range"),
        CheckConstraint("price_band BETWEEN 1 AND 4", name="ck_restaurants_price_band_range"),
        Index("ix_restaurants_city", "city"),
        Index("ix_restaurants_cuisine", "cuisine"),
        Index("ix_restaurants_is_open", "is_open"),
        Index("ix_restaurants_rating", "rating"),
    )

    id: Mapped[str] = mapped_column(String(16), primary_key=True)  # R001..R120
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    city: Mapped[str] = mapped_column(String(64), nullable=False)
    cuisine: Mapped[str] = mapped_column(String(64), nullable=False)
    # Untrusted original text preserved verbatim (8 records contain prompt injections).
    description: Mapped[str] = mapped_column(Text, nullable=False)
    lat: Mapped[float] = mapped_column(Double, nullable=False)
    lng: Mapped[float] = mapped_column(Double, nullable=False)
    rating: Mapped[Decimal] = mapped_column(Numeric(2, 1), nullable=False)
    open_hours: Mapped[str] = mapped_column(String(32), nullable=False)
    is_open: Mapped[bool] = mapped_column(Boolean, nullable=False)
    price_band: Mapped[int] = mapped_column(SmallInteger, nullable=False)

    dishes: Mapped[list["Dish"]] = relationship(back_populates="restaurant")


# 6. dishes
class Dish(Base):
    __tablename__ = "dishes"
    __table_args__ = (
        CheckConstraint(VEG_TYPE_CHECK, name="ck_dishes_veg_type"),
        CheckConstraint("spice_level BETWEEN 0 AND 5", name="ck_dishes_spice_level_range"),
        CheckConstraint("price > 0", name="ck_dishes_price_positive"),
        CheckConstraint("prep_minutes > 0", name="ck_dishes_prep_minutes_positive"),
        CheckConstraint("rating >= 0 AND rating <= 5", name="ck_dishes_rating_range"),
        CheckConstraint(SOURCE_STATUS_CHECK, name="ck_dishes_allergens_source_status"),
        CheckConstraint(
            "(allergens_source_status = 'LISTED') = source_allergens_verified",
            name="ck_dishes_source_verified_matches_status",
        ),
        CheckConstraint(FISH_STATUS_CHECK, name="ck_dishes_fish_status"),
        Index("ix_dishes_restaurant_id", "restaurant_id"),
        Index("ix_dishes_veg_type", "veg_type"),
        Index("ix_dishes_jain_friendly", "jain_friendly"),
        Index("ix_dishes_price", "price"),
        Index("ix_dishes_spice_level", "spice_level"),
        Index("ix_dishes_rating", "rating"),
        Index("ix_dishes_source_allergens_verified", "source_allergens_verified"),
        Index("ix_dishes_fish_status", "fish_status"),
    )

    id: Mapped[str] = mapped_column(String(16), primary_key=True)  # D0001..D3000
    restaurant_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("restaurants.id", ondelete="RESTRICT"), nullable=False
    )
    # Intentionally NOT unique per restaurant (dataset has 739 duplicate name groups).
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    veg_type: Mapped[str] = mapped_column(String(16), nullable=False)
    jain_friendly: Mapped[bool] = mapped_column(Boolean, nullable=False)
    spice_level: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    allergens_source_status: Mapped[str] = mapped_column(String(24), nullable=False)
    source_allergens_verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    fish_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="UNKNOWN", server_default=text("'UNKNOWN'")
    )
    price: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    prep_minutes: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    rating: Mapped[Decimal] = mapped_column(Numeric(2, 1), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )

    restaurant: Mapped["Restaurant"] = relationship(back_populates="dishes")
    allergen_links: Mapped[list["DishAllergen"]] = relationship(back_populates="dish")


# 7. dish_allergens (join table with provenance)
class DishAllergen(Base):
    __tablename__ = "dish_allergens"
    __table_args__ = (
        ForeignKeyConstraint(
            ["allergen_id", "allergen_scope"],
            ["allergens.id", "allergens.source_scope"],
            ondelete="RESTRICT",
            name="fk_dish_allergens_allergen_scope",
        ),
        CheckConstraint(DISH_ALLERGEN_SCOPE_CHECK, name="ck_dish_allergens_scope"),
        CheckConstraint(CLASSIFICATION_SOURCE_CHECK, name="ck_dish_allergens_source"),
        CheckConstraint(
            "classification_source <> 'DATASET' OR allergen_scope = 'DATASET_TAG'",
            name="ck_dish_allergens_dataset_only_official_tags",
        ),
        CheckConstraint(
            "classification_source <> 'VERIFIED_SAFETY' "
            "OR (verified_evidence_ref IS NOT NULL AND btrim(verified_evidence_ref) <> '')",
            name="ck_dish_allergens_verified_requires_evidence",
        ),
        Index("ix_dish_allergens_allergen_id", "allergen_id"),
    )

    dish_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("dishes.id", ondelete="RESTRICT"), primary_key=True
    )
    allergen_id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    allergen_scope: Mapped[str] = mapped_column(String(24), nullable=False)
    classification_source: Mapped[str] = mapped_column(
        String(24), primary_key=True, default="DATASET", server_default=text("'DATASET'")
    )
    verified_evidence_ref: Mapped[str | None] = mapped_column(Text, nullable=True)

    dish: Mapped["Dish"] = relationship(back_populates="allergen_links")


# 8. carts (one active single-restaurant cart per user)
class Cart(Base):
    __tablename__ = "carts"
    __table_args__ = (Index("ix_carts_restaurant_id", "restaurant_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, unique=True
    )
    restaurant_id: Mapped[str | None] = mapped_column(
        String(16), ForeignKey("restaurants.id", ondelete="RESTRICT"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="cart")
    items: Mapped[list["CartItem"]] = relationship(back_populates="cart")


# 9. cart_items
class CartItem(Base):
    __tablename__ = "cart_items"
    __table_args__ = (
        UniqueConstraint("cart_id", "dish_id", name="uq_cart_items_cart_dish"),
        CheckConstraint("quantity > 0", name="ck_cart_items_quantity_positive"),
        Index("ix_cart_items_cart_id", "cart_id"),
        Index("ix_cart_items_dish_id", "dish_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    cart_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("carts.id", ondelete="RESTRICT"), nullable=False
    )
    dish_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("dishes.id", ondelete="RESTRICT"), nullable=False
    )
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    cart: Mapped["Cart"] = relationship(back_populates="items")
    dish: Mapped["Dish"] = relationship()


# 10. order_confirmations
class OrderConfirmation(Base):
    __tablename__ = "order_confirmations"
    __table_args__ = (
        UniqueConstraint(
            "id", "user_id", "restaurant_id", name="uq_order_confirmations_id_user_restaurant"
        ),
        CheckConstraint("subtotal >= 0", name="ck_order_confirmations_subtotal_nonneg"),
        CheckConstraint("delivery_fee >= 0", name="ck_order_confirmations_delivery_fee_nonneg"),
        CheckConstraint(
            "total = subtotal + delivery_fee", name="ck_order_confirmations_total_sum"
        ),
        CheckConstraint("eta_minutes > 0", name="ck_order_confirmations_eta_positive"),
        CheckConstraint(
            "high_value_confirmed = (high_value_confirmed_at IS NOT NULL)",
            name="ck_order_confirmations_hv_confirmed_timestamp",
        ),
        Index("ix_order_confirmations_user_id", "user_id"),
        Index("ix_order_confirmations_expires_at", "expires_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # opaque cfm_...
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    restaurant_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("restaurants.id", ondelete="RESTRICT"), nullable=False
    )
    cart_snapshot_json: Mapped[dict] = mapped_column(JSONB, nullable=False)
    cart_hash: Mapped[str] = mapped_column(CHAR(64), nullable=False)
    subtotal: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    delivery_fee: Mapped[Decimal] = mapped_column(
        MONEY, nullable=False, default=Decimal("0.00"), server_default=text("0.00")
    )
    total: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    eta_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    eta_is_estimated: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    # Threshold enforced in backend code via settings.high_value_threshold_inr (no hardcoded CHECK).
    requires_high_value_confirm: Mapped[bool] = mapped_column(Boolean, nullable=False)
    high_value_confirmed: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    high_value_confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


# 11. orders
class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        ForeignKeyConstraint(
            ["confirmation_id", "user_id", "restaurant_id"],
            [
                "order_confirmations.id",
                "order_confirmations.user_id",
                "order_confirmations.restaurant_id",
            ],
            ondelete="RESTRICT",
            name="fk_orders_confirmation_owner_restaurant",
        ),
        CheckConstraint(ORDER_STATUS_CHECK, name="ck_orders_status"),
        CheckConstraint("subtotal >= 0", name="ck_orders_subtotal_nonneg"),
        CheckConstraint("delivery_fee >= 0", name="ck_orders_delivery_fee_nonneg"),
        CheckConstraint("total = subtotal + delivery_fee", name="ck_orders_total_sum"),
        CheckConstraint("eta_minutes > 0", name="ck_orders_eta_positive"),
        CheckConstraint(
            "(status = 'CANCELLED') = (cancelled_at IS NOT NULL)",
            name="ck_orders_cancelled_timestamp",
        ),
        Index("ix_orders_user_id", "user_id"),
        Index("ix_orders_restaurant_id", "restaurant_id"),
        Index("ix_orders_status", "status"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True)  # ORD-...
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    restaurant_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("restaurants.id", ondelete="RESTRICT"), nullable=False
    )
    confirmation_id: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    subtotal: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    delivery_fee: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    total: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    eta_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    delivery_address: Mapped[str] = mapped_column(Text, nullable=False)
    placed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="orders")
    items: Mapped[list["OrderItem"]] = relationship(back_populates="order")
    status_events: Mapped[list["OrderStatusEvent"]] = relationship(back_populates="order")


# 12. order_items
class OrderItem(Base):
    __tablename__ = "order_items"
    __table_args__ = (
        CheckConstraint("unit_price_snapshot > 0", name="ck_order_items_unit_price_positive"),
        CheckConstraint("quantity > 0", name="ck_order_items_quantity_positive"),
        CheckConstraint(
            "line_total = unit_price_snapshot * quantity",
            name="ck_order_items_line_total",
        ),
        Index("ix_order_items_order_id", "order_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    order_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("orders.id", ondelete="RESTRICT"), nullable=False
    )
    dish_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("dishes.id", ondelete="RESTRICT"), nullable=False
    )
    dish_name_snapshot: Mapped[str] = mapped_column(String(200), nullable=False)
    unit_price_snapshot: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    line_total: Mapped[Decimal] = mapped_column(MONEY, nullable=False)

    order: Mapped["Order"] = relationship(back_populates="items")


# 13. order_status_events (append-only audit log)
class OrderStatusEvent(Base):
    __tablename__ = "order_status_events"
    __table_args__ = (
        CheckConstraint(ORDER_STATUS_CHECK, name="ck_order_status_events_status"),
        Index("ix_order_status_events_order_created", "order_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    order_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("orders.id", ondelete="RESTRICT"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    order: Mapped["Order"] = relationship(back_populates="status_events")


# ---------------------------------------------------------------------------
# Phase 6 Additive Tables (Conversations, Explicit Approvals, Turn Metrics)
# All foreign keys use ON DELETE RESTRICT to preserve history safely.
# ---------------------------------------------------------------------------

# 14. conversations
class Conversation(Base):
    __tablename__ = "conversations"
    __table_args__ = (
        Index("ix_conversations_user_updated", "user_id", "updated_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    active_restaurant_id: Mapped[str | None] = mapped_column(
        String(16), ForeignKey("restaurants.id", ondelete="RESTRICT"), nullable=True
    )
    pending_confirmation_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("order_confirmations.id", ondelete="RESTRICT"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )

    messages: Mapped[list["ConversationMessage"]] = relationship(back_populates="conversation")


# 15. conversation_messages
class ConversationMessage(Base):
    __tablename__ = "conversation_messages"
    __table_args__ = (
        CheckConstraint(
            "role IN ('user','assistant','system')", name="ck_conversation_messages_role"
        ),
        Index("ix_conversation_messages_conv_created", "conversation_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("conversations.id", ondelete="RESTRICT"), nullable=False
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    tool_calls_json: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    conversation: Mapped["Conversation"] = relationship(back_populates="messages")


# 16. order_approvals (explicit single-use backend authorization for place_order)
class OrderApproval(Base):
    __tablename__ = "order_approvals"
    __table_args__ = (
        CheckConstraint("expected_total >= 0", name="ck_order_approvals_total_nonneg"),
        CheckConstraint(
            "approved_via IN ('ui_button','explicit_message','api')",
            name="ck_order_approvals_approved_via",
        ),
        Index("ix_order_approvals_user_conf", "user_id", "confirmation_id"),
        Index("ix_order_approvals_expires_at", "expires_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # opaque apr_...
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    confirmation_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("order_confirmations.id", ondelete="RESTRICT"), nullable=False
    )
    conversation_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("conversations.id", ondelete="RESTRICT"), nullable=True
    )
    token_hash: Mapped[str] = mapped_column(CHAR(64), nullable=False, unique=True)
    cart_hash: Mapped[str] = mapped_column(CHAR(64), nullable=False)
    expected_total: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    approved_via: Mapped[str] = mapped_column(String(32), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


# 17. agent_turn_metrics (observability & evaluation data — never stores secrets)
class AgentTurnMetric(Base):
    __tablename__ = "agent_turn_metrics"
    __table_args__ = (
        CheckConstraint("total_turn_latency_ms >= 0", name="ck_agent_metrics_turn_latency"),
        CheckConstraint("tool_call_count >= 0", name="ck_agent_metrics_tool_count"),
        Index("ix_agent_turn_metrics_user_created", "user_id", "created_at"),
        Index("ix_agent_turn_metrics_conv_created", "conversation_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("conversations.id", ondelete="RESTRICT"), nullable=False
    )
    model_name: Mapped[str] = mapped_column(String(100), nullable=False)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    gemini_latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_turn_latency_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    tool_call_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    tool_calls_json: Mapped[list] = mapped_column(JSONB, nullable=False)
    tool_failure_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    api_failure_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    retry_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    estimated_cost_usd: Mapped[Decimal | None] = mapped_column(Numeric(12, 6), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


# ---------------------------------------------------------------------------
# Stage 5 Additive Table (Admin Audit Log)
# ---------------------------------------------------------------------------

# 18. admin_audit_logs
class AdminAuditLog(Base):
    __tablename__ = "admin_audit_logs"
    __table_args__ = (
        Index("ix_admin_audit_logs_admin_created", "admin_user_id", "created_at"),
        Index("ix_admin_audit_logs_target", "target_type", "target_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    admin_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_id: Mapped[str] = mapped_column(String(64), nullable=False)
    details_json: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
