"""Order preview, confirmation, high-value confirmation, placement, tracking, and transitions.

Key guarantees:
- All money calculations use Python Decimal and PostgreSQL NUMERIC(10,2).
- `preview_order` binds a random opaque confirmation_id to (user_id, restaurant_id,
  canonical cart_hash, server-computed total) with configurable 10-min expiry.
- High-value threshold (`HIGH_VALUE_THRESHOLD_INR`, default 2000.00) is enforced
  in backend code — requires a separate second confirmation step before `place_order`.
- `place_order` locks the confirmation row (`FOR UPDATE`), checks ownership, expiry,
  single-use (`consumed_at`), cart hash match, restaurant open status, and safety rules,
  then atomically creates `Order`, `OrderItem` snapshots, initial `PLACED` event,
  marks confirmation consumed, and clears the user's cart.
- ALL order status changes go through `transition_order_status()` using an atomic
  conditional UPDATE and appending an immutable `OrderStatusEvent` row.
"""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    Cart,
    CartItem,
    Dish,
    Order,
    OrderApproval,
    OrderConfirmation,
    OrderItem,
    OrderStatusEvent,
    Restaurant,
    User,
)
from app.services.cart import get_or_create_cart_locked
from app.services.errors import (
    ApprovalRequiredError,
    ClosedRestaurantError,
    ConfirmationError,
    HighValueConfirmationRequiredError,
    InvalidTransitionError,
    NotFoundError,
    SafetyViolationError,
    ValidationError,
)
from app.services.eta import calculate_eta_for_user
from app.services.safety import (
    calculate_totals,
    compute_cart_hash,
    evaluate_dish_safety,
    get_dish_allergen_provenance,
    quantize_money,
)
from app.security import generate_raw_token, get_user_allergen_codes, hash_token

ALLOWED_TRANSITIONS: dict[str, frozenset[str]] = {
    "PLACED": frozenset({"ACCEPTED", "CANCELLED"}),
    "ACCEPTED": frozenset({"PREPARING", "CANCELLED"}),
    "PREPARING": frozenset({"OUT_FOR_DELIVERY"}),
    "OUT_FOR_DELIVERY": frozenset({"DELIVERED"}),
    "DELIVERED": frozenset(),
    "CANCELLED": frozenset(),
}

ACTIVE_NON_TERMINAL_STATUSES = ("PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY")


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _now_utc(now: datetime | None) -> datetime:
    return _as_utc(now) if now is not None else datetime.now(timezone.utc)


def _resolve_delivery_address(user: User) -> str:
    if user.address_line and user.address_line.strip():
        return user.address_line.strip()
    return f"{user.city} (city center estimate)"


def _load_and_validate_cart_snapshot(
    db: Session, user: User
) -> tuple[Cart, Restaurant, list[dict], dict[str, Decimal], dict, str, str]:
    """Load user's cart from DB, re-verify open & safety rules, compute prices/ETA/hash."""
    cart = db.execute(select(Cart).where(Cart.user_id == user.id)).scalar_one_or_none()
    if cart is None or cart.restaurant_id is None:
        raise ValidationError("Your cart is empty.", code="empty_cart")

    restaurant = db.execute(
        select(Restaurant).where(Restaurant.id == cart.restaurant_id)
    ).scalar_one()

    rows = db.execute(
        select(CartItem, Dish)
        .join(Dish, Dish.id == CartItem.dish_id)
        .where(CartItem.cart_id == cart.id)
        .order_by(Dish.id.asc())
    ).all()
    if not rows:
        raise ValidationError("Your cart is empty.", code="empty_cart")

    # Closed restaurant guardrail (re-checked on preview AND place).
    if not restaurant.is_open:
        raise ClosedRestaurantError(
            f"Restaurant '{restaurant.name}' ({restaurant.id}) is currently closed."
        )

    user_allergens = get_user_allergen_codes(db, user.id)
    dish_ids = [dish.id for _, dish in rows]
    prov_map = get_dish_allergen_provenance(db, dish_ids)

    snapshot_items: list[dict] = []
    line_totals: list[Decimal] = []
    max_prep = 0

    for ci, dish in rows:
        if not dish.is_active:
            raise ValidationError(
                f"Dish '{dish.name}' ({dish.id}) is currently unavailable. Please remove it from your cart.",
                code="dish_inactive",
            )
        if dish.restaurant_id != restaurant.id:
            raise ValidationError(
                "Cart integrity error: item does not belong to cart restaurant.",
                code="cart_restaurant_mismatch",
            )
        safety = evaluate_dish_safety(
            user.diet, user_allergens, dish, prov_map.get(dish.id, [])
        )
        if not safety["is_safe"]:
            raise SafetyViolationError(
                f"Dish '{dish.name}' ({dish.id}) is unsafe for your profile: "
                + "; ".join(safety["reasons"])
            )
        unit_price = quantize_money(dish.price)
        line_total = quantize_money(unit_price * ci.quantity)
        line_totals.append(line_total)
        max_prep = max(max_prep, dish.prep_minutes)
        snapshot_items.append(
            {
                "dish_id": dish.id,
                "name": dish.name,
                "quantity": int(ci.quantity),
                "unit_price": str(unit_price),
                "line_total": str(line_total),
                "prep_minutes": int(dish.prep_minutes),
            }
        )

    totals = calculate_totals(line_totals)
    eta_info = calculate_eta_for_user(db, user, restaurant, max_prep)
    delivery_address = _resolve_delivery_address(user)
    cart_hash = compute_cart_hash(
        user_id=str(user.id),
        restaurant_id=restaurant.id,
        items=snapshot_items,
        delivery_address=delivery_address,
        subtotal=totals["subtotal"],
        delivery_fee=totals["delivery_fee"],
        total=totals["total"],
    )
    return cart, restaurant, snapshot_items, totals, eta_info, delivery_address, cart_hash


def preview_order(db: Session, user: User, *, now: datetime | None = None) -> dict:
    """Validate cart, calculate totals & ETA, and issue an expiring confirmation ID."""
    current_time = _now_utc(now)
    _, restaurant, items, totals, eta_info, delivery_address, cart_hash = (
        _load_and_validate_cart_snapshot(db, user)
    )

    threshold = quantize_money(settings.high_value_threshold_inr)
    requires_hv = totals["total"] > threshold
    confirmation_id = f"cfm_{secrets.token_urlsafe(24)}"
    expires_at = current_time + timedelta(minutes=settings.confirmation_ttl_minutes)

    snapshot_json = {
        "restaurant_id": restaurant.id,
        "restaurant_name": restaurant.name,
        "delivery_address": delivery_address,
        "items": items,
        "subtotal": str(totals["subtotal"]),
        "delivery_fee": str(totals["delivery_fee"]),
        "total": str(totals["total"]),
        "eta_minutes": int(eta_info["eta_minutes"]),
        "eta_is_estimated": bool(eta_info["eta_is_estimated"]),
    }

    confirmation = OrderConfirmation(
        id=confirmation_id,
        user_id=user.id,
        restaurant_id=restaurant.id,
        cart_snapshot_json=snapshot_json,
        cart_hash=cart_hash,
        subtotal=totals["subtotal"],
        delivery_fee=totals["delivery_fee"],
        total=totals["total"],
        eta_minutes=int(eta_info["eta_minutes"]),
        eta_is_estimated=bool(eta_info["eta_is_estimated"]),
        requires_high_value_confirm=requires_hv,
        high_value_confirmed=False,
        high_value_confirmed_at=None,
        expires_at=expires_at,
        consumed_at=None,
        created_at=current_time,
    )
    db.add(confirmation)
    db.commit()

    return {
        "confirmation_id": confirmation.id,
        "restaurant_id": restaurant.id,
        "restaurant_name": restaurant.name,
        "delivery_address": delivery_address,
        "items": items,
        "subtotal": str(totals["subtotal"]),
        "delivery_fee": str(totals["delivery_fee"]),
        "total": str(totals["total"]),
        "eta_minutes": int(eta_info["eta_minutes"]),
        "eta_is_estimated": bool(eta_info["eta_is_estimated"]),
        "distance_km": float(eta_info["distance_km"]),
        "requires_high_value_confirm": requires_hv,
        "high_value_threshold": str(threshold),
        "high_value_confirmed": False,
        "expires_at": expires_at.isoformat(),
    }


def confirm_high_value_order(
    db: Session,
    user: User,
    confirmation_id: str,
    *,
    confirmed_total: Decimal | None = None,
    now: datetime | None = None,
) -> dict:
    """Record explicit second confirmation for orders exceeding HIGH_VALUE_THRESHOLD_INR."""
    current_time = _now_utc(now)
    confirmation = db.execute(
        select(OrderConfirmation)
        .where(OrderConfirmation.id == confirmation_id)
        .with_for_update()
    ).scalar_one_or_none()

    if confirmation is None or confirmation.user_id != user.id:
        raise NotFoundError("Confirmation not found.", code="confirmation_not_found")
    if confirmation.consumed_at is not None:
        raise ConfirmationError("Confirmation has already been used.", code="confirmation_used")
    if _as_utc(confirmation.expires_at) <= current_time:
        raise ConfirmationError("Confirmation has expired.", code="confirmation_expired")
    if not confirmation.requires_high_value_confirm:
        raise ValidationError(
            "This confirmation does not require high-value second confirmation.",
            code="high_value_confirm_not_required",
        )

    # Re-validate exact current cart snapshot and server total.
    _, _, _, totals, _, _, current_hash = _load_and_validate_cart_snapshot(db, user)
    if current_hash != confirmation.cart_hash or totals["total"] != confirmation.total:
        raise ConfirmationError(
            "Cart has changed since preview. Please call preview_order again.",
            code="confirmation_invalidated",
        )
    if confirmed_total is not None and quantize_money(confirmed_total) != confirmation.total:
        raise ValidationError(
            f"Confirmed total {quantize_money(confirmed_total)} does not match "
            f"order total {confirmation.total}.",
            code="confirmed_total_mismatch",
        )

    confirmation.high_value_confirmed = True
    confirmation.high_value_confirmed_at = current_time
    db.commit()

    return {
        "confirmation_id": confirmation.id,
        "total": str(quantize_money(confirmation.total)),
        "requires_high_value_confirm": True,
        "high_value_confirmed": True,
        "high_value_confirmed_at": current_time.isoformat(),
        "expires_at": _as_utc(confirmation.expires_at).isoformat(),
    }


def approve_order_confirmation(
    db: Session,
    user: User,
    confirmation_id: str,
    *,
    conversation_id=None,
    approved_via: str = "api",
    now: datetime | None = None,
) -> dict:
    """Create a short-lived, single-use explicit backend approval for place_order.

    Does NOT bypass high-value (> ₹2,000) confirmation — that remains a separate check.
    """
    current_time = _now_utc(now)
    confirmation = db.execute(
        select(OrderConfirmation)
        .where(OrderConfirmation.id == confirmation_id)
        .with_for_update()
    ).scalar_one_or_none()

    if confirmation is None or confirmation.user_id != user.id:
        raise NotFoundError("Confirmation not found.", code="confirmation_not_found")
    if confirmation.consumed_at is not None:
        raise ConfirmationError("Confirmation has already been used.", code="confirmation_used")
    if _as_utc(confirmation.expires_at) <= current_time:
        raise ConfirmationError("Confirmation has expired.", code="confirmation_expired")

    # Re-verify current cart still matches preview snapshot and total.
    _, _, _, totals, _, _, current_hash = _load_and_validate_cart_snapshot(db, user)
    if current_hash != confirmation.cart_hash or totals["total"] != confirmation.total:
        raise ConfirmationError(
            "Cart has changed since preview. Please call preview_order again.",
            code="confirmation_invalidated",
        )

    approval_ttl_cap = current_time + timedelta(minutes=settings.order_approval_ttl_minutes)
    expires_at = min(approval_ttl_cap, _as_utc(confirmation.expires_at))
    approval_id = f"apr_{secrets.token_urlsafe(24)}"
    raw_approval_token = generate_raw_token()

    approval = OrderApproval(
        id=approval_id,
        user_id=user.id,
        confirmation_id=confirmation.id,
        conversation_id=conversation_id,
        token_hash=hash_token(raw_approval_token),
        cart_hash=confirmation.cart_hash,
        expected_total=confirmation.total,
        approved_via=approved_via,
        expires_at=expires_at,
        consumed_at=None,
        created_at=current_time,
    )
    db.add(approval)
    db.commit()

    return {
        "approval_id": approval.id,
        "confirmation_id": confirmation.id,
        "expected_total": str(quantize_money(approval.expected_total)),
        "approved_via": approval.approved_via,
        "requires_high_value_confirm": bool(confirmation.requires_high_value_confirm),
        "high_value_confirmed": bool(confirmation.high_value_confirmed),
        "expires_at": expires_at.isoformat(),
    }


def _serialize_order(db: Session, order: Order) -> dict:
    items = db.execute(
        select(OrderItem).where(OrderItem.order_id == order.id).order_by(OrderItem.dish_id.asc())
    ).scalars().all()
    events = db.execute(
        select(OrderStatusEvent)
        .where(OrderStatusEvent.order_id == order.id)
        .order_by(OrderStatusEvent.created_at.asc(), OrderStatusEvent.id.asc())
    ).scalars().all()
    restaurant = db.execute(
        select(Restaurant).where(Restaurant.id == order.restaurant_id)
    ).scalar_one()

    return {
        "id": order.id,
        "restaurant_id": order.restaurant_id,
        "restaurant_name": restaurant.name,
        "confirmation_id": order.confirmation_id,
        "status": order.status,
        "subtotal": str(quantize_money(order.subtotal)),
        "delivery_fee": str(quantize_money(order.delivery_fee)),
        "total": str(quantize_money(order.total)),
        "eta_minutes": int(order.eta_minutes),
        "delivery_address": order.delivery_address,
        "placed_at": _as_utc(order.placed_at).isoformat(),
        "cancelled_at": _as_utc(order.cancelled_at).isoformat() if order.cancelled_at else None,
        "updated_at": _as_utc(order.updated_at).isoformat(),
        "items": [
            {
                "dish_id": item.dish_id,
                "dish_name_snapshot": item.dish_name_snapshot,
                "unit_price_snapshot": str(quantize_money(item.unit_price_snapshot)),
                "quantity": int(item.quantity),
                "line_total": str(quantize_money(item.line_total)),
            }
            for item in items
        ],
        "status_events": [
            {
                "id": str(ev.id),
                "status": ev.status,
                "note": ev.note,
                "created_at": _as_utc(ev.created_at).isoformat(),
            }
            for ev in events
        ],
    }


def place_order(
    db: Session,
    user: User,
    confirmation_id: str,
    *,
    now: datetime | None = None,
) -> dict:
    """Atomically place an order from a valid, single-use, unexpired confirmation ID."""
    current_time = _now_utc(now)

    # Row lock prevents two simultaneous requests from placing duplicate orders.
    confirmation = db.execute(
        select(OrderConfirmation)
        .where(OrderConfirmation.id == confirmation_id)
        .with_for_update()
    ).scalar_one_or_none()

    if confirmation is None or confirmation.user_id != user.id:
        raise NotFoundError("Confirmation not found.", code="confirmation_not_found")
    if confirmation.consumed_at is not None:
        raise ConfirmationError(
            "Confirmation ID has already been used to place an order.",
            code="confirmation_used",
        )
    if _as_utc(confirmation.expires_at) <= current_time:
        raise ConfirmationError("Confirmation ID has expired.", code="confirmation_expired")

    # Lock cart, recheck restaurant availability, safety rules, totals, and hash.
    cart = get_or_create_cart_locked(db, user.id)
    _, restaurant, items, totals, eta_info, delivery_address, current_hash = (
        _load_and_validate_cart_snapshot(db, user)
    )
    if current_hash != confirmation.cart_hash or totals["total"] != confirmation.total:
        raise ConfirmationError(
            "Cart has changed since preview. Please preview the order again.",
            code="confirmation_invalidated",
        )

    # High-value guardrail (dynamic threshold from config).
    threshold = quantize_money(settings.high_value_threshold_inr)
    if totals["total"] > threshold or confirmation.requires_high_value_confirm:
        if not confirmation.high_value_confirmed or confirmation.high_value_confirmed_at is None:
            raise HighValueConfirmationRequiredError(
                f"Order total ₹{totals['total']} exceeds ₹{threshold}. "
                "Please complete the second high-value confirmation first."
            )

    # Mandatory Phase 6 explicit user-approval guardrail (enforced in backend DB code).
    approvals = db.execute(
        select(OrderApproval)
        .where(
            OrderApproval.confirmation_id == confirmation.id,
            OrderApproval.user_id == user.id,
        )
        .order_by(OrderApproval.created_at.desc())
        .with_for_update()
    ).scalars().all()

    valid_approval = None
    saw_expired = False
    saw_used = False
    saw_mismatch = False
    for apr in approvals:
        if apr.consumed_at is not None:
            saw_used = True
            continue
        if _as_utc(apr.expires_at) <= current_time:
            saw_expired = True
            continue
        if apr.cart_hash != current_hash or apr.expected_total != totals["total"]:
            saw_mismatch = True
            continue
        valid_approval = apr
        break

    if valid_approval is None:
        if saw_expired:
            raise ApprovalRequiredError(
                "Order approval has expired. Please review and confirm the preview again.",
                code="approval_expired",
            )
        if saw_mismatch:
            raise ApprovalRequiredError(
                "Order approval does not match the current cart or total.",
                code="approval_mismatch",
            )
        if saw_used:
            raise ApprovalRequiredError(
                "Order approval has already been used.",
                code="approval_used",
            )
        raise ApprovalRequiredError()

    # Atomically consume explicit approval AND confirmation row in the same transaction.
    claim_apr = db.execute(
        update(OrderApproval)
        .where(
            OrderApproval.id == valid_approval.id,
            OrderApproval.user_id == user.id,
            OrderApproval.consumed_at.is_(None),
        )
        .values(consumed_at=current_time)
    )
    if claim_apr.rowcount != 1:
        raise ApprovalRequiredError(
            "Order approval has already been used.", code="approval_used"
        )

    # Atomic single-use claim on confirmation row.
    claim = db.execute(
        update(OrderConfirmation)
        .where(
            OrderConfirmation.id == confirmation.id,
            OrderConfirmation.user_id == user.id,
            OrderConfirmation.consumed_at.is_(None),
        )
        .values(consumed_at=current_time)
    )
    if claim.rowcount != 1:
        raise ConfirmationError(
            "Confirmation ID has already been used.", code="confirmation_used"
        )

    order_id = f"ORD-{secrets.token_hex(6).upper()}"
    order = Order(
        id=order_id,
        user_id=user.id,
        restaurant_id=restaurant.id,
        confirmation_id=confirmation.id,
        status="PLACED",
        subtotal=totals["subtotal"],
        delivery_fee=totals["delivery_fee"],
        total=totals["total"],
        eta_minutes=int(eta_info["eta_minutes"]),
        delivery_address=delivery_address,
        placed_at=current_time,
        cancelled_at=None,
        updated_at=current_time,
    )
    db.add(order)
    db.flush()

    for item in items:
        db.add(
            OrderItem(
                order_id=order.id,
                dish_id=item["dish_id"],
                dish_name_snapshot=item["name"],
                unit_price_snapshot=quantize_money(item["unit_price"]),
                quantity=int(item["quantity"]),
                line_total=quantize_money(item["line_total"]),
            )
        )

    # Append initial PLACED event in the SAME transaction.
    db.add(
        OrderStatusEvent(
            order_id=order.id,
            status="PLACED",
            note="Order placed successfully.",
            created_at=current_time,
        )
    )

    # Clear active working cart items and verify count==0 before clearing restaurant_id.
    active_items = db.execute(
        select(CartItem).where(CartItem.cart_id == cart.id)
    ).scalars().all()
    for ci in active_items:
        db.delete(ci)
    db.flush()

    remaining = int(
        db.execute(
            select(func.count()).select_from(CartItem).where(CartItem.cart_id == cart.id)
        ).scalar_one()
    )
    if remaining == 0:
        cart.restaurant_id = None
    cart.updated_at = current_time

    db.commit()
    db.refresh(order)
    return _serialize_order(db, order)


def transition_order_status(
    db: Session,
    order_id: str,
    target_status: str,
    *,
    note: str | None = None,
    expected_status: str | None = None,
    now: datetime | None = None,
    commit: bool = True,
) -> Order:
    """Single shared service for ALL order status transitions (append-only events).

    Enforces `ALLOWED_TRANSITIONS`, uses atomic conditional UPDATE on `orders`,
    and ONLY ever INSERTs a new row into `order_status_events` (never UPDATE/DELETE).
    """
    current_time = _now_utc(now)
    order = db.execute(
        select(Order).where(Order.id == order_id).with_for_update()
    ).scalar_one_or_none()
    if order is None:
        raise NotFoundError(f"Order '{order_id}' not found.", code="order_not_found")

    current_status = order.status
    if expected_status is not None and current_status != expected_status:
        raise InvalidTransitionError(
            f"Order '{order_id}' status changed from '{expected_status}' to '{current_status}'."
        )

    allowed = ALLOWED_TRANSITIONS.get(current_status, frozenset())
    if target_status not in allowed:
        raise InvalidTransitionError(
            f"Cannot transition order '{order_id}' from '{current_status}' to '{target_status}'."
        )

    values: dict = {"status": target_status, "updated_at": current_time}
    if target_status == "CANCELLED":
        values["cancelled_at"] = current_time

    res = db.execute(
        update(Order)
        .where(Order.id == order_id, Order.status == current_status)
        .values(**values)
    )
    if res.rowcount != 1:
        raise InvalidTransitionError(
            f"Order '{order_id}' could not transition from '{current_status}' to '{target_status}'."
        )

    # Append-only audit log: strictly INSERT, never UPDATE or DELETE.
    db.add(
        OrderStatusEvent(
            order_id=order_id,
            status=target_status,
            note=note,
            created_at=current_time,
        )
    )

    if commit:
        db.commit()
        db.refresh(order)
    else:
        db.flush()
    return order


def track_order(db: Session, user: User, order_id: str) -> dict:
    """Return current status and append-only event timeline for the user's own order."""
    order = db.execute(
        select(Order).where(Order.id == order_id, Order.user_id == user.id)
    ).scalar_one_or_none()
    if order is None:
        raise NotFoundError("Order not found.", code="order_not_found")
    return _serialize_order(db, order)


def list_orders(db: Session, user: User) -> list[dict]:
    """Return all orders belonging strictly to the authenticated user (newest first)."""
    orders = db.execute(
        select(Order)
        .where(Order.user_id == user.id)
        .order_by(Order.placed_at.desc(), Order.id.desc())
    ).scalars().all()
    return [_serialize_order(db, o) for o in orders]


def cancel_order(
    db: Session, user: User, order_id: str, *, now: datetime | None = None
) -> dict:
    """Cancel an order belonging to the user ONLY before PREPARING begins."""
    order = db.execute(
        select(Order).where(Order.id == order_id, Order.user_id == user.id)
    ).scalar_one_or_none()
    if order is None:
        raise NotFoundError("Order not found.", code="order_not_found")

    if order.status not in ("PLACED", "ACCEPTED"):
        raise InvalidTransitionError(
            f"Order '{order_id}' cannot be cancelled once status is '{order.status}' "
            "(cancellation is allowed only in PLACED or ACCEPTED)."
        )

    updated = transition_order_status(
        db,
        order_id=order.id,
        target_status="CANCELLED",
        note="Cancelled by customer before preparation began.",
        expected_status=order.status,
        now=now,
        commit=True,
    )
    return _serialize_order(db, updated)
