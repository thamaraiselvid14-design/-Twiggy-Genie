"""Transactional single-restaurant cart service (shared by REST & future MCP tools).

Safety & concurrency rules:
- User identity ALWAYS comes from the authenticated User object (Bearer token).
- Cart row is locked with `SELECT ... FOR UPDATE` on mutations.
- One restaurant per cart; dishes from another restaurant are rejected (409).
- Removing an item (`quantity=0, mode="set"`) deletes only that single working row
  in `cart_items`, and resets `carts.restaurant_id = NULL` ONLY after confirming
  remaining count == 0 inside the SAME transaction.
- Prices and totals are always calculated server-side from `dishes.price`.
"""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Cart, CartItem, Dish, Restaurant, User
from app.services.errors import (
    ClosedRestaurantError,
    ConflictError,
    NotFoundError,
    SafetyViolationError,
    ValidationError,
)
from app.services.safety import calculate_totals, evaluate_dish_for_user, quantize_money


def get_or_create_cart_locked(db: Session, user_id) -> Cart:
    """Fetch and row-lock the user's active cart (creating it atomically if absent)."""
    cart = db.execute(
        select(Cart).where(Cart.user_id == user_id).with_for_update()
    ).scalar_one_or_none()
    if cart is not None:
        return cart

    # Create inside a nested savepoint to stay safe under concurrent first-cart creation.
    try:
        with db.begin_nested():
            cart = Cart(user_id=user_id, restaurant_id=None)
            db.add(cart)
            db.flush()
    except IntegrityError:
        pass

    return db.execute(
        select(Cart).where(Cart.user_id == user_id).with_for_update()
    ).scalar_one()


def _build_cart_view(db: Session, cart: Cart | None) -> dict:
    if cart is None or cart.restaurant_id is None:
        totals = calculate_totals([])
        return {
            "restaurant_id": None,
            "restaurant_name": None,
            "restaurant_is_open": None,
            "items": [],
            "item_count": 0,
            "subtotal": str(totals["subtotal"]),
            "delivery_fee": str(totals["delivery_fee"]),
            "total": str(totals["total"]),
        }

    restaurant = db.execute(
        select(Restaurant).where(Restaurant.id == cart.restaurant_id)
    ).scalar_one()
    rows = db.execute(
        select(CartItem, Dish)
        .join(Dish, Dish.id == CartItem.dish_id)
        .where(CartItem.cart_id == cart.id)
        .order_by(CartItem.created_at.asc(), Dish.id.asc())
    ).all()

    items: list[dict] = []
    line_totals: list[Decimal] = []
    total_qty = 0
    for ci, dish in rows:
        unit_price = quantize_money(dish.price)
        line_total = quantize_money(unit_price * ci.quantity)
        line_totals.append(line_total)
        total_qty += ci.quantity
        items.append(
            {
                "dish_id": dish.id,
                "name": dish.name,
                "veg_type": dish.veg_type,
                "jain_friendly": bool(dish.jain_friendly),
                "spice_level": int(dish.spice_level),
                "prep_minutes": int(dish.prep_minutes),
                "quantity": int(ci.quantity),
                "unit_price": str(unit_price),
                "line_total": str(line_total),
            }
        )

    totals = calculate_totals(line_totals)
    return {
        "restaurant_id": restaurant.id,
        "restaurant_name": restaurant.name,
        "restaurant_is_open": bool(restaurant.is_open),
        "items": items,
        "item_count": total_qty,
        "subtotal": str(totals["subtotal"]),
        "delivery_fee": str(totals["delivery_fee"]),
        "total": str(totals["total"]),
    }


def view_cart(db: Session, user: User) -> dict:
    """Return the authenticated user's cart with server-computed prices and totals."""
    cart = db.execute(select(Cart).where(Cart.user_id == user.id)).scalar_one_or_none()
    return _build_cart_view(db, cart)


def modify_cart_item(
    db: Session,
    user: User,
    dish_id: str,
    quantity: int,
    mode: Literal["add", "set"] = "add",
) -> dict:
    """Add, update, or remove a dish inside one database transaction."""
    if mode not in ("add", "set"):
        raise ValidationError(f"Invalid mode {mode!r}. Expected 'add' or 'set'.")
    if quantity < 0:
        raise ValidationError("Quantity cannot be negative.")
    if mode == "add" and quantity == 0:
        raise ValidationError("Quantity must be greater than 0 when mode='add'.")

    dish = db.execute(select(Dish).where(Dish.id == dish_id)).scalar_one_or_none()
    if dish is None:
        raise NotFoundError(f"Dish '{dish_id}' not found.", code="dish_not_found")

    restaurant = db.execute(
        select(Restaurant).where(Restaurant.id == dish.restaurant_id)
    ).scalar_one()

    now = datetime.now(timezone.utc)
    cart = get_or_create_cart_locked(db, user.id)

    # Removal flow: mode="set" and quantity=0
    if mode == "set" and quantity == 0:
        existing_item = db.execute(
            select(CartItem).where(CartItem.cart_id == cart.id, CartItem.dish_id == dish.id)
        ).scalar_one_or_none()
        if existing_item is None:
            raise NotFoundError(
                f"Dish '{dish_id}' is not in your cart.", code="cart_item_not_found"
            )
        db.delete(existing_item)
        db.flush()

        # Re-count remaining items inside the SAME transaction before clearing restaurant_id.
        remaining_count = int(
            db.execute(
                select(func.count()).select_from(CartItem).where(CartItem.cart_id == cart.id)
            ).scalar_one()
        )
        if remaining_count == 0:
            cart.restaurant_id = None
        cart.updated_at = now
        db.commit()
        return _build_cart_view(db, cart)

    # Guardrail 1: Closed restaurant or deactivated dish cannot accept additions.
    if not restaurant.is_open:
        raise ClosedRestaurantError(
            f"Restaurant '{restaurant.name}' ({restaurant.id}) is currently closed."
        )
    if not dish.is_active:
        raise ValidationError(
            f"Dish '{dish.name}' ({dish.id}) is currently unavailable.",
            code="dish_inactive",
        )

    # Guardrail 2: Diet, allergen, empty-list, and fish safety rules.
    safety = evaluate_dish_for_user(db, user, dish)
    if not safety["is_safe"]:
        raise SafetyViolationError("; ".join(safety["reasons"]))

    # Guardrail 3: One restaurant per cart (enforced under FOR UPDATE row lock).
    if cart.restaurant_id is not None and cart.restaurant_id != dish.restaurant_id:
        raise ConflictError(
            f"Your cart already contains items from restaurant '{cart.restaurant_id}'. "
            f"Remove those items before adding from '{dish.restaurant_id}'.",
            code="cross_restaurant_cart_conflict",
        )

    if cart.restaurant_id is None:
        cart.restaurant_id = dish.restaurant_id

    existing_item = db.execute(
        select(CartItem).where(CartItem.cart_id == cart.id, CartItem.dish_id == dish.id)
    ).scalar_one_or_none()

    if existing_item is None:
        db.add(CartItem(cart_id=cart.id, dish_id=dish.id, quantity=quantity))
    elif mode == "add":
        existing_item.quantity += quantity
    else:
        existing_item.quantity = quantity

    cart.updated_at = now
    db.commit()
    return _build_cart_view(db, cart)
