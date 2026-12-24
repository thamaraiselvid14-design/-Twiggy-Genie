"""Narrow read-only public catalog endpoints for Landing Page & Explore preview.

Security rules:
- Exposes ONLY public catalog data (restaurants, menus, aggregate counts, and
  canonical lookup lists) already intended for browsing.
- NEVER exposes user records, carts, orders, tokens, secrets, or personalized
  safety verdicts (callers must sign in for personalized diet/allergen checks
  and coordinate-based ETA).
- Preserves restaurant descriptions verbatim with `description_is_untrusted_data=True`.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Allergen, Dish, Restaurant
from app.security import ALLOWED_DIETS, CITY_CANONICAL_MAP, normalize_city
from app.services.safety import get_dish_allergen_provenance, quantize_money

router = APIRouter(prefix="/api/public", tags=["public"])


@router.get("/meta")
def get_public_meta(db: Session = Depends(get_db)) -> dict:
    """Return canonical cities, diets, and seeded allergen codes so UI never drifts."""
    allergens = db.execute(
        select(Allergen).order_by(Allergen.code.asc())
    ).scalars().all()
    cuisines = db.execute(
        select(Restaurant.cuisine).distinct().order_by(Restaurant.cuisine.asc())
    ).scalars().all()
    return {
        "cities": sorted(set(CITY_CANONICAL_MAP.values())),
        "diets": sorted(ALLOWED_DIETS),
        "cuisines": list(cuisines),
        "allergens": [
            {
                "code": a.code,
                "display_name": a.display_name,
                "source_scope": a.source_scope,
            }
            for a in allergens
        ],
    }


@router.get("/stats")
def get_public_stats(db: Session = Depends(get_db)) -> dict:
    """Return real aggregate database statistics for the public landing page."""
    total_restaurants = int(
        db.execute(select(func.count()).select_from(Restaurant)).scalar_one()
    )
    open_restaurants = int(
        db.execute(
            select(func.count()).select_from(Restaurant).where(Restaurant.is_open.is_(True))
        ).scalar_one()
    )
    total_dishes = int(db.execute(select(func.count()).select_from(Dish)).scalar_one())
    cities = int(
        db.execute(select(func.count(func.distinct(Restaurant.city)))).scalar_one()
    )
    cuisines = int(
        db.execute(select(func.count(func.distinct(Restaurant.cuisine)))).scalar_one()
    )
    return {
        "total_restaurants": total_restaurants,
        "open_restaurants": open_restaurants,
        "total_dishes": total_dishes,
        "total_cities": cities,
        "total_cuisines": cuisines,
    }


@router.get("/restaurants")
def list_public_restaurants(
    city: str | None = Query(default=None, max_length=64),
    cuisine: str | None = Query(default=None, max_length=64),
    search: str | None = Query(default=None, max_length=100),
    open_only: bool = Query(default=False),
    limit: int = Query(default=24, ge=1, le=120),
    db: Session = Depends(get_db),
) -> dict:
    """Read-only public restaurant preview directly from PostgreSQL."""
    query = select(Restaurant)

    if city and city.strip():
        try:
            canonical_city = normalize_city(city)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
            ) from exc
        query = query.where(Restaurant.city == canonical_city)

    if cuisine and cuisine.strip():
        query = query.where(func.lower(Restaurant.cuisine) == cuisine.strip().lower())

    if search and search.strip():
        pattern = f"%{search.strip().lower()}%"
        query = query.where(
            func.lower(Restaurant.name).like(pattern)
            | func.lower(Restaurant.cuisine).like(pattern)
            | func.lower(Restaurant.city).like(pattern)
        )

    if open_only:
        query = query.where(Restaurant.is_open.is_(True))

    restaurants = db.execute(
        query.order_by(Restaurant.is_open.desc(), Restaurant.rating.desc(), Restaurant.id.asc())
        .limit(limit)
    ).scalars().all()

    if not restaurants:
        return {"count": 0, "restaurants": []}

    rest_ids = [r.id for r in restaurants]
    stats_rows = db.execute(
        select(
            Dish.restaurant_id,
            func.count(Dish.id),
            func.min(Dish.price),
            func.min(Dish.prep_minutes),
        )
        .where(Dish.restaurant_id.in_(rest_ids), Dish.is_active.is_(True))
        .group_by(Dish.restaurant_id)
    ).all()
    stats_map = {rid: (int(cnt), min_p, int(min_prep)) for rid, cnt, min_p, min_prep in stats_rows}

    return {
        "count": len(restaurants),
        "safety_note": "Sign in to check personalized diet/allergen safety and delivery ETA.",
        "restaurants": [
            {
                "id": r.id,
                "name": r.name,
                "city": r.city,
                "cuisine": r.cuisine,
                "description": r.description,
                "description_is_untrusted_data": True,
                "rating": float(r.rating),
                "open_hours": r.open_hours,
                "is_open": bool(r.is_open),
                "price_band": int(r.price_band),
                "dish_count": stats_map.get(r.id, (0, None, 15))[0],
                "min_dish_price": (
                    str(quantize_money(stats_map[r.id][1]))
                    if r.id in stats_map and stats_map[r.id][1] is not None
                    else None
                ),
                "min_prep_minutes": stats_map.get(r.id, (0, None, 15))[2],
            }
            for r in restaurants
        ],
    }


@router.get("/restaurants/{restaurant_id}")
def get_public_restaurant_menu(
    restaurant_id: str,
    db: Session = Depends(get_db),
) -> dict:
    """Read-only public restaurant detail + menu preview (no personalized safety verdicts)."""
    restaurant = db.execute(
        select(Restaurant).where(Restaurant.id == restaurant_id)
    ).scalar_one_or_none()
    if restaurant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Restaurant '{restaurant_id}' not found.",
        )

    dishes = db.execute(
        select(Dish)
        .where(Dish.restaurant_id == restaurant_id, Dish.is_active.is_(True))
        .order_by(Dish.id.asc())
    ).scalars().all()
    prov_map = get_dish_allergen_provenance(db, [d.id for d in dishes])

    return {
        "safety_note": "Sign in to verify personalized diet, allergen safety, and delivery ETA.",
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
            "price_band": int(restaurant.price_band),
        },
        "dishes": [
            {
                "id": d.id,
                "name": d.name,
                "veg_type": d.veg_type,
                "jain_friendly": bool(d.jain_friendly),
                "spice_level": int(d.spice_level),
                "allergens": sorted(
                    {row["code"] for row in prov_map.get(d.id, []) if row["code"]}
                ),
                "allergens_source_status": d.allergens_source_status,
                "source_allergens_verified": bool(d.source_allergens_verified),
                "fish_status": d.fish_status,
                "price": str(quantize_money(d.price)),
                "prep_minutes": int(d.prep_minutes),
                "rating": float(d.rating),
            }
            for d in dishes
        ],
    }
