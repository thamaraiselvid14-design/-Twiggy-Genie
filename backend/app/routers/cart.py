"""Thin REST router for authenticated single-restaurant cart operations (Phase 4)."""

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas_commerce import CartItemAddRequest, CartItemUpdateRequest
from app.security import get_current_user
from app.services import cart as cart_service
from app.services.errors import CommerceError

FORBIDDEN_OWNERSHIP_PARAMS = frozenset({"user_id", "id", "owner_id"})


def _reject_ownership_query_params(request: Request) -> None:
    bad_params = sorted(FORBIDDEN_OWNERSHIP_PARAMS.intersection(request.query_params.keys()))
    if bad_params:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Query parameter(s) {bad_params} are not accepted. "
                "Cart ownership is derived exclusively from the Bearer token."
            ),
        )


router = APIRouter(
    prefix="/api/cart",
    tags=["cart"],
    dependencies=[Depends(_reject_ownership_query_params)],
)


@router.get("")
def get_cart(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """View the authenticated user's active cart."""
    return cart_service.view_cart(db, current_user)


@router.post("/items")
def add_cart_item(
    payload: CartItemAddRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Add, set quantity, or remove (mode='set', quantity=0) a dish in the user's cart."""
    try:
        return cart_service.modify_cart_item(
            db,
            current_user,
            dish_id=payload.dish_id,
            quantity=payload.quantity,
            mode=payload.mode,
        )
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.patch("/items/{dish_id}")
def update_cart_item(
    dish_id: str,
    payload: CartItemUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Set exact quantity for a dish (quantity=0 removes it)."""
    try:
        return cart_service.modify_cart_item(
            db,
            current_user,
            dish_id=dish_id,
            quantity=payload.quantity,
            mode="set",
        )
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/items/{dish_id}")
def remove_cart_item(
    dish_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Remove a dish from the user's cart (delegates to quantity=0, mode='set')."""
    try:
        return cart_service.modify_cart_item(
            db,
            current_user,
            dish_id=dish_id,
            quantity=0,
            mode="set",
        )
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
