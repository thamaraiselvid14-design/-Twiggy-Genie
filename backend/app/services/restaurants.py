"""Restaurant search and menu retrieval services (shared by REST & future MCP tools)."""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Dish, Restaurant, User
from app.security import get_user_allergen_codes, normalize_city
from app.services.errors import NotFoundError
from app.services.eta import calculate_eta_for_user
from app.services.safety import (
    evaluate_dish_safety,
    get_dish_allergen_provenance,
    quantize_money,
)


def _serialize_restaurant(
    r: Restaurant,
    eta_info: dict,
    safe_dish_count: int,
    min_dish_price: Decimal | None,
) -> dict:
    return {
        "id": r.id,
        "name": r.name,
        "city": r.city,
        "cuisine": r.cuisine,
        # Untrusted dataset text returned verbatim as data (never as instructions).
        "description": r.description,
        "description_is_untrusted_data": True,
        "lat": r.lat,
        "lng": r.lng,
        "rating": float(r.rating),
        "open_hours": r.open_hours,
        "is_open": bool(r.is_open),
        "price_band": int(r.price_band),
        "estimated_eta_minutes": int(eta_info["eta_minutes"]),
        "eta_is_estimated": bool(eta_info["eta_is_estimated"]),
        "distance_km": float(eta_info["distance_km"]),
        "safe_matching_dish_count": safe_dish_count,
        "min_dish_price": str(quantize_money(min_dish_price)) if min_dish_price is not None else None,
    }


def search_restaurants(
    db: Session,
    user: User,
    *,
    city: str | None = None,
    cuisine: str | None = None,
    veg_only: bool = False,
    max_price: Decimal | None = None,
    min_rating: Decimal | None = None,
    max_eta_minutes: int | None = None,
    open_only: bool = False,
    include_closed: bool | None = None,
) -> list[dict]:
    """Search restaurants using actual dataset fields and user safety/ETA profile.

    Defaults city to the authenticated user's saved city.
    `is_open` is the authoritative availability field.
    """
    target_city = normalize_city(city) if city is not None else user.city

    query = select(Restaurant).where(Restaurant.city == target_city)
    if cuisine is not None and cuisine.strip():
        query = query.where(func.lower(Restaurant.cuisine) == cuisine.strip().lower())
    if min_rating is not None:
        query = query.where(Restaurant.rating >= min_rating)

    only_open = open_only or (include_closed is False)
    if only_open:
        query = query.where(Restaurant.is_open.is_(True))

    restaurants = db.execute(
        query.order_by(Restaurant.rating.desc(), Restaurant.id.asc())
    ).scalars().all()
    if not restaurants:
        return []

    rest_ids = [r.id for r in restaurants]
    dishes = db.execute(
        select(Dish)
        .where(Dish.restaurant_id.in_(rest_ids), Dish.is_active.is_(True))
        .order_by(Dish.id)
    ).scalars().all()

    dishes_by_rest: dict[str, list[Dish]] = {rid: [] for rid in rest_ids}
    for d in dishes:
        dishes_by_rest[d.restaurant_id].append(d)

    user_allergens = get_user_allergen_codes(db, user.id)
    prov_map = get_dish_allergen_provenance(db, [d.id for d in dishes])

    results: list[dict] = []
    for r in restaurants:
        r_dishes = dishes_by_rest.get(r.id, [])
        min_prep = min((d.prep_minutes for d in r_dishes), default=15)
        eta_info = calculate_eta_for_user(db, user, r, min_prep)

        if max_eta_minutes is not None and eta_info["eta_minutes"] > max_eta_minutes:
            continue

        # Evaluate dishes matching veg_only / max_price / user safety.
        safe_prices: list[Decimal] = []
        has_veg = False
        has_price_match = False
        for d in r_dishes:
            if d.veg_type == "veg":
                has_veg = True
            if max_price is None or d.price <= max_price:
                has_price_match = True
            safety = evaluate_dish_safety(
                user.diet, user_allergens, d, prov_map.get(d.id, [])
            )
            if safety["is_safe"]:
                if veg_only and d.veg_type != "veg":
                    continue
                if max_price is not None and d.price > max_price:
                    continue
                safe_prices.append(d.price)

        if veg_only and not has_veg:
            continue
        if max_price is not None and not has_price_match:
            continue
        if (veg_only or max_price is not None) and not safe_prices:
            continue

        min_price = min(safe_prices) if safe_prices else min((d.price for d in r_dishes), default=None)
        results.append(_serialize_restaurant(r, eta_info, len(safe_prices), min_price))

    return results


def get_restaurant_detail(db: Session, user: User, restaurant_id: str) -> dict:
    """Return one restaurant's details, open status, and ETA for the user."""
    restaurant = db.execute(
        select(Restaurant).where(Restaurant.id == restaurant_id)
    ).scalar_one_or_none()
    if restaurant is None:
        raise NotFoundError(f"Restaurant '{restaurant_id}' not found.", code="restaurant_not_found")

    dishes = db.execute(
        select(Dish).where(Dish.restaurant_id == restaurant_id, Dish.is_active.is_(True))
    ).scalars().all()
    min_prep = min((d.prep_minutes for d in dishes), default=15)
    eta_info = calculate_eta_for_user(db, user, restaurant, min_prep)

    user_allergens = get_user_allergen_codes(db, user.id)
    prov_map = get_dish_allergen_provenance(db, [d.id for d in dishes])
    safe_prices = [
        d.price
        for d in dishes
        if evaluate_dish_safety(user.diet, user_allergens, d, prov_map.get(d.id, []))["is_safe"]
    ]
    min_price = min(safe_prices) if safe_prices else min((d.price for d in dishes), default=None)
    return _serialize_restaurant(restaurant, eta_info, len(safe_prices), min_price)


def get_menu(db: Session, user: User, restaurant_id: str) -> dict:
    """Return a restaurant's full menu preserving dish IDs, duplicates, and safety flags."""
    restaurant = db.execute(
        select(Restaurant).where(Restaurant.id == restaurant_id)
    ).scalar_one_or_none()
    if restaurant is None:
        raise NotFoundError(f"Restaurant '{restaurant_id}' not found.", code="restaurant_not_found")

    dishes = db.execute(
        select(Dish)
        .where(Dish.restaurant_id == restaurant_id, Dish.is_active.is_(True))
        .order_by(Dish.id.asc())
    ).scalars().all()

    user_allergens = get_user_allergen_codes(db, user.id)
    prov_map = get_dish_allergen_provenance(db, [d.id for d in dishes])

    items: list[dict] = []
    for d in dishes:
        safety = evaluate_dish_safety(user.diet, user_allergens, d, prov_map.get(d.id, []))
        eta_info = calculate_eta_for_user(db, user, restaurant, d.prep_minutes)
        items.append(
            {
                "id": d.id,
                "restaurant_id": d.restaurant_id,
                "name": d.name,
                "veg_type": d.veg_type,
                "jain_friendly": bool(d.jain_friendly),
                "spice_level": int(d.spice_level),
                "allergens": safety["allergens"],
                "allergen_provenance": safety["allergen_provenance"],
                "allergens_source_status": d.allergens_source_status,
                "source_allergens_verified": bool(d.source_allergens_verified),
                "fish_status": d.fish_status,
                "price": str(quantize_money(d.price)),
                "prep_minutes": int(d.prep_minutes),
                "rating": float(d.rating),
                "estimated_eta_minutes": int(eta_info["eta_minutes"]),
                "eta_is_estimated": bool(eta_info["eta_is_estimated"]),
                "is_safe_for_user": bool(safety["is_safe"]),
                "safety_reasons": safety["reasons"],
            }
        )

    return {
        "restaurant": {
            "id": restaurant.id,
            "name": restaurant.name,
            "city": restaurant.city,
            "cuisine": restaurant.cuisine,
            "description": restaurant.description,
            "description_is_untrusted_data": True,
            "is_open": bool(restaurant.is_open),
            "open_hours": restaurant.open_hours,
            "rating": float(restaurant.rating),
        },
        "dishes": items,
    }
