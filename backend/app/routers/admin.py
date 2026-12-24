"""Protected Admin Portal API (Stage 5) with backend-verified RBAC.

Security guarantees:
- NO public admin registration endpoint exists (use backend/scripts/create_admin.py).
- Every endpoint except `/api/admin/auth/login` requires `Depends(require_admin)`
  checking token validity, `user.is_active == True`, AND `user.role == 'admin'`.
- Admin dish edits intentionally NEVER silently modify allergens or `fish_status`;
  newly created dishes start fail-safe (`EMPTY_LIST`, unverified, `fish_status='UNKNOWN'`).
- Order transitions delegate strictly to `order_service.transition_order_status()`.
- Customer listings NEVER return password hashes, token hashes, or secrets.
- Every mutation appends an audit row to `admin_audit_logs`.
"""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import (
    AdminAuditLog,
    Dish,
    Order,
    OrderItem,
    OrderStatusEvent,
    Restaurant,
    User,
)
from app.security import (
    issue_auth_token,
    normalize_city,
    normalize_email,
    require_admin,
    verify_password,
)
from app.services import orders as order_service
from app.services.errors import CommerceError
from app.services.safety import get_dish_allergen_provenance, quantize_money

router = APIRouter(prefix="/api/admin", tags=["admin"])


def _log_admin_action(
    db: Session,
    admin: User,
    action: str,
    target_type: str,
    target_id: str,
    details: dict,
) -> None:
    db.add(
        AdminAuditLog(
            admin_user_id=admin.id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            details_json=details,
        )
    )


# ---------------------------------------------------------------------------
# Request Schemas (`extra="forbid"` so callers cannot sneak in unsafe fields)
# ---------------------------------------------------------------------------
class AdminLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: EmailStr) -> str:
        return normalize_email(str(v))


class AdminRestaurantCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str | None = Field(default=None, min_length=2, max_length=16)
    name: str = Field(min_length=2, max_length=200)
    city: str = Field(min_length=1, max_length=64)
    cuisine: str = Field(min_length=2, max_length=64)
    description: str = Field(default="", max_length=2000)
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)
    rating: Decimal = Field(default=Decimal("4.0"), ge=Decimal("0"), le=Decimal("5"))
    open_hours: str = Field(default="10:00-23:00", max_length=32)
    is_open: bool = True
    price_band: int = Field(default=2, ge=1, le=4)

    @field_validator("city")
    @classmethod
    def clean_city(cls, v: str) -> str:
        return normalize_city(v)


class AdminRestaurantUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, min_length=2, max_length=200)
    city: str | None = Field(default=None, min_length=1, max_length=64)
    cuisine: str | None = Field(default=None, min_length=2, max_length=64)
    description: str | None = Field(default=None, max_length=2000)
    open_hours: str | None = Field(default=None, max_length=32)
    is_open: bool | None = None
    price_band: int | None = Field(default=None, ge=1, le=4)
    rating: Decimal | None = Field(default=None, ge=Decimal("0"), le=Decimal("5"))

    @field_validator("city")
    @classmethod
    def clean_city(cls, v: str | None) -> str | None:
        return normalize_city(v) if v is not None else None


class AdminDishCreateRequest(BaseModel):
    """Creates a dish with fail-safe allergen metadata (`EMPTY_LIST`, unverified, fish `UNKNOWN`)."""

    model_config = ConfigDict(extra="forbid")
    id: str | None = Field(default=None, min_length=2, max_length=16)
    restaurant_id: str = Field(min_length=1, max_length=16)
    name: str = Field(min_length=2, max_length=200)
    veg_type: Literal["veg", "egg", "nonveg"]
    jain_friendly: bool = False
    spice_level: int = Field(ge=0, le=5)
    price: Decimal = Field(gt=0)
    prep_minutes: int = Field(gt=0, le=240)
    rating: Decimal = Field(default=Decimal("4.0"), ge=Decimal("0"), le=Decimal("5"))
    is_active: bool = True


class AdminDishUpdateRequest(BaseModel):
    """Allergen verification and fish_status are intentionally excluded here for safety."""

    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, min_length=2, max_length=200)
    veg_type: Literal["veg", "egg", "nonveg"] | None = None
    jain_friendly: bool | None = None
    spice_level: int | None = Field(default=None, ge=0, le=5)
    price: Decimal | None = Field(default=None, gt=0)
    prep_minutes: int | None = Field(default=None, gt=0, le=240)
    rating: Decimal | None = Field(default=None, ge=Decimal("0"), le=Decimal("5"))
    is_active: bool | None = None


class AdminOrderTransitionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    target_status: Literal[
        "PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"
    ]
    note: str | None = Field(default=None, max_length=300)


class AdminCustomerStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_active: bool


# ---------------------------------------------------------------------------
# Admin Authentication
# ---------------------------------------------------------------------------
@router.post("/auth/login")
def admin_login(payload: AdminLoginRequest, db: Session = Depends(get_db)) -> dict:
    user = db.execute(
        select(User).where(User.email == payload.email, User.is_eval_user.is_(False))
    ).scalar_one_or_none()
    if user is None or not user.password_hash or not verify_password(
        payload.password, user.password_hash
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This admin account has been deactivated.",
        )
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access denied. Customer accounts cannot sign in to the Admin Portal.",
        )

    raw_token, token_row = issue_auth_token(
        db, user, purpose="session", ttl_hours=settings.auth_token_ttl_hours
    )
    _log_admin_action(db, user, "admin_login", "user", str(user.id), {})
    db.commit()
    return {
        "token": raw_token,
        "expires_at": token_row.expires_at.isoformat(),
        "admin": {
            "id": str(user.id),
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "is_active": user.is_active,
        },
    }


@router.get("/auth/me")
def admin_me(admin: User = Depends(require_admin)) -> dict:
    return {
        "id": str(admin.id),
        "email": admin.email,
        "full_name": admin.full_name,
        "role": admin.role,
        "is_active": admin.is_active,
    }


# ---------------------------------------------------------------------------
# Overview Statistics
# ---------------------------------------------------------------------------
@router.get("/overview")
def admin_overview(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    total_restaurants = int(db.execute(select(func.count()).select_from(Restaurant)).scalar_one())
    open_restaurants = int(
        db.execute(
            select(func.count()).select_from(Restaurant).where(Restaurant.is_open.is_(True))
        ).scalar_one()
    )
    total_dishes = int(db.execute(select(func.count()).select_from(Dish)).scalar_one())
    active_dishes = int(
        db.execute(
            select(func.count()).select_from(Dish).where(Dish.is_active.is_(True))
        ).scalar_one()
    )
    total_customers = int(
        db.execute(
            select(func.count()).select_from(User).where(User.role == "customer")
        ).scalar_one()
    )
    total_orders = int(db.execute(select(func.count()).select_from(Order)).scalar_one())
    active_orders = int(
        db.execute(
            select(func.count())
            .select_from(Order)
            .where(Order.status.in_(order_service.ACTIVE_NON_TERMINAL_STATUSES))
        ).scalar_one()
    )
    completed_orders = int(
        db.execute(
            select(func.count()).select_from(Order).where(Order.status == "DELIVERED")
        ).scalar_one()
    )
    cancelled_orders = int(
        db.execute(
            select(func.count()).select_from(Order).where(Order.status == "CANCELLED")
        ).scalar_one()
    )
    revenue_raw = db.execute(
        select(func.coalesce(func.sum(Order.total), 0)).where(Order.status != "CANCELLED")
    ).scalar_one()

    recent_audits = db.execute(
        select(AdminAuditLog).order_by(AdminAuditLog.created_at.desc()).limit(10)
    ).scalars().all()

    return {
        "total_restaurants": total_restaurants,
        "open_restaurants": open_restaurants,
        "total_dishes": total_dishes,
        "active_dishes": active_dishes,
        "total_customers": total_customers,
        "total_orders": total_orders,
        "active_orders": active_orders,
        "completed_orders": completed_orders,
        "cancelled_orders": cancelled_orders,
        "total_revenue": str(quantize_money(revenue_raw)),
        "recent_audits": [
            {
                "id": str(a.id),
                "action": a.action,
                "target_type": a.target_type,
                "target_id": a.target_id,
                "details": a.details_json,
                "created_at": a.created_at.isoformat(),
            }
            for a in recent_audits
        ],
    }


# ---------------------------------------------------------------------------
# Restaurant Management
# ---------------------------------------------------------------------------
@router.get("/restaurants")
def admin_list_restaurants(
    city: str | None = Query(default=None, max_length=64),
    search: str | None = Query(default=None, max_length=100),
    is_open: bool | None = Query(default=None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    q = select(Restaurant)
    if city:
        try:
            q = q.where(Restaurant.city == normalize_city(city))
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    if is_open is not None:
        q = q.where(Restaurant.is_open.is_(is_open))
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        q = q.where(
            func.lower(Restaurant.name).like(pat)
            | func.lower(Restaurant.id).like(pat)
            | func.lower(Restaurant.cuisine).like(pat)
        )
    rows = db.execute(q.order_by(Restaurant.id.asc())).scalars().all()
    counts = dict(
        db.execute(
            select(Dish.restaurant_id, func.count(Dish.id)).group_by(Dish.restaurant_id)
        ).all()
    )
    return {
        "count": len(rows),
        "restaurants": [
            {
                "id": r.id,
                "name": r.name,
                "city": r.city,
                "cuisine": r.cuisine,
                "description": r.description,
                "lat": r.lat,
                "lng": r.lng,
                "rating": float(r.rating),
                "open_hours": r.open_hours,
                "is_open": bool(r.is_open),
                "price_band": int(r.price_band),
                "dish_count": int(counts.get(r.id, 0)),
            }
            for r in rows
        ],
    }


@router.post("/restaurants", status_code=status.HTTP_201_CREATED)
def admin_create_restaurant(
    payload: AdminRestaurantCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    rid = (payload.id or f"RA{secrets.token_hex(3).upper()}").strip()
    if db.execute(select(Restaurant.id).where(Restaurant.id == rid)).scalar_one_or_none():
        raise HTTPException(status_code=409, detail=f"Restaurant ID '{rid}' already exists.")
    rest = Restaurant(
        id=rid,
        name=payload.name.strip(),
        city=payload.city,
        cuisine=payload.cuisine.strip(),
        description=payload.description.strip(),
        lat=payload.lat,
        lng=payload.lng,
        rating=payload.rating,
        open_hours=payload.open_hours.strip(),
        is_open=payload.is_open,
        price_band=payload.price_band,
    )
    db.add(rest)
    _log_admin_action(db, admin, "create_restaurant", "restaurant", rid, {"name": rest.name})
    db.commit()
    return {"id": rest.id, "name": rest.name, "city": rest.city, "is_open": rest.is_open}


@router.patch("/restaurants/{restaurant_id}")
def admin_update_restaurant(
    restaurant_id: str,
    payload: AdminRestaurantUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    rest = db.execute(
        select(Restaurant).where(Restaurant.id == restaurant_id)
    ).scalar_one_or_none()
    if rest is None:
        raise HTTPException(status_code=404, detail="Restaurant not found.")

    changes = payload.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(rest, k, v)
    _log_admin_action(
        db,
        admin,
        "update_restaurant",
        "restaurant",
        restaurant_id,
        {k: str(v) for k, v in changes.items()},
    )
    db.commit()
    return {
        "id": rest.id,
        "name": rest.name,
        "city": rest.city,
        "cuisine": rest.cuisine,
        "description": rest.description,
        "open_hours": rest.open_hours,
        "is_open": bool(rest.is_open),
        "price_band": int(rest.price_band),
        "rating": float(rest.rating),
    }


# ---------------------------------------------------------------------------
# Menu / Dish Management (never silently modifies allergens or fish_status)
# ---------------------------------------------------------------------------
@router.get("/dishes")
def admin_list_dishes(
    restaurant_id: str | None = Query(default=None, max_length=16),
    search: str | None = Query(default=None, max_length=100),
    is_active: bool | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    q = select(Dish)
    if restaurant_id:
        q = q.where(Dish.restaurant_id == restaurant_id)
    if is_active is not None:
        q = q.where(Dish.is_active.is_(is_active))
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        q = q.where(func.lower(Dish.name).like(pat) | func.lower(Dish.id).like(pat))
    dishes = db.execute(q.order_by(Dish.id.asc()).limit(limit)).scalars().all()
    prov_map = get_dish_allergen_provenance(db, [d.id for d in dishes])

    return {
        "count": len(dishes),
        "dishes": [
            {
                "id": d.id,
                "restaurant_id": d.restaurant_id,
                "name": d.name,
                "veg_type": d.veg_type,
                "jain_friendly": bool(d.jain_friendly),
                "spice_level": int(d.spice_level),
                "price": str(quantize_money(d.price)),
                "prep_minutes": int(d.prep_minutes),
                "rating": float(d.rating),
                "is_active": bool(d.is_active),
                "allergens": sorted({r["code"] for r in prov_map.get(d.id, []) if r["code"]}),
                "allergens_source_status": d.allergens_source_status,
                "source_allergens_verified": bool(d.source_allergens_verified),
                "fish_status": d.fish_status,
            }
            for d in dishes
        ],
    }


@router.post("/dishes", status_code=status.HTTP_201_CREATED)
def admin_create_dish(
    payload: AdminDishCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    rest = db.execute(
        select(Restaurant).where(Restaurant.id == payload.restaurant_id)
    ).scalar_one_or_none()
    if rest is None:
        raise HTTPException(status_code=404, detail="Restaurant not found.")
    did = (payload.id or f"DA{secrets.token_hex(3).upper()}").strip()
    if db.execute(select(Dish.id).where(Dish.id == did)).scalar_one_or_none():
        raise HTTPException(status_code=409, detail=f"Dish ID '{did}' already exists.")

    # Fail-safe allergen defaults: NEVER mark new dishes verified/safe without evidence!
    dish = Dish(
        id=did,
        restaurant_id=payload.restaurant_id,
        name=payload.name.strip(),
        veg_type=payload.veg_type,
        jain_friendly=payload.jain_friendly,
        spice_level=payload.spice_level,
        allergens_source_status="EMPTY_LIST",
        source_allergens_verified=False,
        fish_status="UNKNOWN",
        price=quantize_money(payload.price),
        prep_minutes=payload.prep_minutes,
        rating=payload.rating,
        is_active=payload.is_active,
    )
    db.add(dish)
    _log_admin_action(
        db,
        admin,
        "create_dish",
        "dish",
        did,
        {"restaurant_id": dish.restaurant_id, "name": dish.name, "price": str(dish.price)},
    )
    db.commit()
    return {
        "id": dish.id,
        "restaurant_id": dish.restaurant_id,
        "name": dish.name,
        "price": str(quantize_money(dish.price)),
        "allergens_source_status": dish.allergens_source_status,
        "source_allergens_verified": False,
        "fish_status": "UNKNOWN",
        "is_active": dish.is_active,
    }


@router.patch("/dishes/{dish_id}")
def admin_update_dish(
    dish_id: str,
    payload: AdminDishUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    dish = db.execute(select(Dish).where(Dish.id == dish_id)).scalar_one_or_none()
    if dish is None:
        raise HTTPException(status_code=404, detail="Dish not found.")

    changes = payload.model_dump(exclude_unset=True)
    if "price" in changes and changes["price"] is not None:
        changes["price"] = quantize_money(changes["price"])
    for k, v in changes.items():
        setattr(dish, k, v)
    _log_admin_action(
        db, admin, "update_dish", "dish", dish_id, {k: str(v) for k, v in changes.items()}
    )
    db.commit()
    return {
        "id": dish.id,
        "name": dish.name,
        "price": str(quantize_money(dish.price)),
        "veg_type": dish.veg_type,
        "jain_friendly": bool(dish.jain_friendly),
        "spice_level": int(dish.spice_level),
        "is_active": bool(dish.is_active),
        "allergens_source_status": dish.allergens_source_status,
        "fish_status": dish.fish_status,
    }


# ---------------------------------------------------------------------------
# Order Management (strictly enforces existing lifecycle transitions)
# ---------------------------------------------------------------------------
@router.get("/orders")
def admin_list_orders(
    status_filter: str | None = Query(default=None, alias="status"),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    q = select(Order, User, Restaurant).join(User, User.id == Order.user_id).join(
        Restaurant, Restaurant.id == Order.restaurant_id
    )
    if status_filter:
        q = q.where(Order.status == status_filter)
    rows = db.execute(q.order_by(Order.placed_at.desc()).limit(200)).all()
    return {
        "count": len(rows),
        "orders": [
            {
                "id": o.id,
                "status": o.status,
                "allowed_next_statuses": sorted(
                    order_service.ALLOWED_TRANSITIONS.get(o.status, frozenset())
                ),
                "total": str(quantize_money(o.total)),
                "eta_minutes": int(o.eta_minutes),
                "restaurant_id": r.id,
                "restaurant_name": r.name,
                "customer_name": u.full_name or ("Eval User" if u.is_eval_user else u.email),
                "customer_email": u.email,
                "placed_at": o.placed_at.isoformat(),
            }
            for o, u, r in rows
        ],
    }


@router.get("/orders/{order_id}")
def admin_get_order(
    order_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    row = db.execute(
        select(Order, User, Restaurant)
        .join(User, User.id == Order.user_id)
        .join(Restaurant, Restaurant.id == Order.restaurant_id)
        .where(Order.id == order_id)
    ).one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Order not found.")
    o, u, r = row
    items = db.execute(select(OrderItem).where(OrderItem.order_id == o.id)).scalars().all()
    events = db.execute(
        select(OrderStatusEvent)
        .where(OrderStatusEvent.order_id == o.id)
        .order_by(OrderStatusEvent.created_at.asc(), OrderStatusEvent.id.asc())
    ).scalars().all()
    return {
        "id": o.id,
        "status": o.status,
        "allowed_next_statuses": sorted(
            order_service.ALLOWED_TRANSITIONS.get(o.status, frozenset())
        ),
        "subtotal": str(quantize_money(o.subtotal)),
        "delivery_fee": str(quantize_money(o.delivery_fee)),
        "total": str(quantize_money(o.total)),
        "eta_minutes": int(o.eta_minutes),
        "delivery_address": o.delivery_address,
        "restaurant_name": r.name,
        "customer_name": u.full_name or ("Eval User" if u.is_eval_user else u.email),
        "customer_email": u.email,
        "placed_at": o.placed_at.isoformat(),
        "items": [
            {
                "dish_id": i.dish_id,
                "name": i.dish_name_snapshot,
                "quantity": int(i.quantity),
                "unit_price": str(quantize_money(i.unit_price_snapshot)),
                "line_total": str(quantize_money(i.line_total)),
            }
            for i in items
        ],
        "status_events": [
            {
                "id": str(ev.id),
                "status": ev.status,
                "note": ev.note,
                "created_at": ev.created_at.isoformat(),
            }
            for ev in events
        ],
    }


@router.post("/orders/{order_id}/transition")
def admin_transition_order(
    order_id: str,
    payload: AdminOrderTransitionRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    try:
        updated = order_service.transition_order_status(
            db,
            order_id=order_id,
            target_status=payload.target_status,
            note=payload.note or f"Updated by admin to {payload.target_status}.",
            commit=False,
        )
        _log_admin_action(
            db,
            admin,
            "transition_order",
            "order",
            order_id,
            {"target_status": payload.target_status},
        )
        db.commit()
    except CommerceError as exc:
        db.rollback()
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    return {
        "id": updated.id,
        "status": updated.status,
        "allowed_next_statuses": sorted(
            order_service.ALLOWED_TRANSITIONS.get(updated.status, frozenset())
        ),
    }


# ---------------------------------------------------------------------------
# Customer Management (never exposes passwords, tokens, or hashes)
# ---------------------------------------------------------------------------
@router.get("/customers")
def admin_list_customers(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    users = db.execute(select(User).order_by(User.created_at.desc()).limit(200)).scalars().all()
    order_counts = dict(
        db.execute(select(Order.user_id, func.count(Order.id)).group_by(Order.user_id)).all()
    )
    return {
        "count": len(users),
        "customers": [
            {
                "id": str(u.id),
                "email": u.email,
                "full_name": u.full_name,
                "city": u.city,
                "diet": u.diet,
                "role": u.role,
                "is_eval_user": bool(u.is_eval_user),
                "is_active": bool(u.is_active),
                "order_count": int(order_counts.get(u.id, 0)),
                "created_at": u.created_at.isoformat(),
            }
            for u in users
        ],
    }


@router.patch("/customers/{customer_id}/status")
def admin_update_customer_status(
    customer_id: uuid.UUID,
    payload: AdminCustomerStatusRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    if customer_id == admin.id and not payload.is_active:
        raise HTTPException(
            status_code=400,
            detail="You cannot deactivate your own active admin account.",
        )
    target = db.execute(select(User).where(User.id == customer_id)).scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=404, detail="Customer not found.")
    target.is_active = payload.is_active
    target.updated_at = datetime.now(timezone.utc)
    _log_admin_action(
        db,
        admin,
        "update_user_status",
        "user",
        str(target.id),
        {"is_active": payload.is_active},
    )
    db.commit()
    return {"id": str(target.id), "is_active": bool(target.is_active)}


# ---------------------------------------------------------------------------
# Real-Database Analytics
# ---------------------------------------------------------------------------
@router.get("/analytics")
def admin_analytics(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    by_status_rows = db.execute(
        select(Order.status, func.count(Order.id)).group_by(Order.status)
    ).all()
    rest_by_city_rows = db.execute(
        select(Restaurant.city, func.count(Restaurant.id))
        .group_by(Restaurant.city)
        .order_by(Restaurant.city.asc())
    ).all()
    popular_dish_rows = db.execute(
        select(
            OrderItem.dish_id,
            OrderItem.dish_name_snapshot,
            func.sum(OrderItem.quantity).label("qty"),
            func.sum(OrderItem.line_total).label("rev"),
        )
        .group_by(OrderItem.dish_id, OrderItem.dish_name_snapshot)
        .order_by(func.sum(OrderItem.quantity).desc())
        .limit(8)
    ).all()
    day_expr = func.date_trunc("day", Order.placed_at)
    over_time_rows = db.execute(
        select(
            day_expr.label("day"),
            func.count(Order.id).label("orders"),
            func.coalesce(func.sum(Order.total), 0).label("revenue"),
        )
        .group_by(day_expr)
        .order_by(day_expr.asc())
    ).all()
    total_revenue = db.execute(
        select(func.coalesce(func.sum(Order.total), 0)).where(Order.status != "CANCELLED")
    ).scalar_one()

    return {
        "total_revenue": str(quantize_money(total_revenue)),
        "orders_by_status": [
            {"status": s, "count": int(c)} for s, c in by_status_rows
        ],
        "restaurants_by_city": [
            {"city": city, "count": int(c)} for city, c in rest_by_city_rows
        ],
        "popular_dishes": [
            {
                "dish_id": did,
                "name": name,
                "quantity": int(qty),
                "revenue": float(quantize_money(rev)),
            }
            for did, name, qty, rev in popular_dish_rows
        ],
        "orders_over_time": [
            {
                "date": day.strftime("%Y-%m-%d"),
                "orders": int(cnt),
                "revenue": float(quantize_money(rev)),
            }
            for day, cnt, rev in over_time_rows
        ],
    }
