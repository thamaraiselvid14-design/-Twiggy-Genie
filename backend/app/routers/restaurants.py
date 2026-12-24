"""Thin REST router for restaurant search and menu retrieval (Phase 4)."""

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.security import get_current_user
from app.services import restaurants as restaurant_service
from app.services.errors import CommerceError

FORBIDDEN_OWNERSHIP_PARAMS = frozenset({"user_id", "id", "owner_id"})


def _reject_ownership_query_params(request: Request) -> None:
    bad_params = sorted(FORBIDDEN_OWNERSHIP_PARAMS.intersection(request.query_params.keys()))
    if bad_params:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Query parameter(s) {bad_params} are not accepted. "
                "User identity is derived exclusively from the Bearer token."
            ),
        )


router = APIRouter(
    prefix="/api/restaurants",
    tags=["restaurants"],
    dependencies=[Depends(_reject_ownership_query_params)],
)


@router.get("")
def list_restaurants(
    city: str | None = Query(default=None, max_length=64),
    cuisine: str | None = Query(default=None, max_length=64),
    veg_only: bool = Query(default=False),
    max_price: Decimal | None = Query(default=None, gt=0),
    min_rating: Decimal | None = Query(default=None, ge=0, le=5),
    max_eta_minutes: int | None = Query(default=None, gt=0),
    open_only: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Search restaurants using actual dataset fields, safety rules, and user ETA."""
    try:
        items = restaurant_service.search_restaurants(
            db,
            current_user,
            city=city,
            cuisine=cuisine,
            veg_only=veg_only,
            max_price=max_price,
            min_rating=min_rating,
            max_eta_minutes=max_eta_minutes,
            open_only=open_only,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return {"count": len(items), "restaurants": items}


@router.get("/{restaurant_id}")
def get_restaurant(
    restaurant_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Retrieve one restaurant's details, open status, and ETA."""
    try:
        return restaurant_service.get_restaurant_detail(db, current_user, restaurant_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/{restaurant_id}/menu")
def get_restaurant_menu(
    restaurant_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Retrieve a restaurant's menu with original dish IDs and safety flags."""
    try:
        return restaurant_service.get_menu(db, current_user, restaurant_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
