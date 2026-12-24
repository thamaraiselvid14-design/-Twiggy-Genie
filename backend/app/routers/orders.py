"""Thin REST router for order preview, high-value confirm, placement, tracking & cancel (Phase 4)."""

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas_commerce import HighValueConfirmRequest, PlaceOrderRequest
from app.security import get_current_user
from app.services import orders as order_service
from app.services.errors import CommerceError

FORBIDDEN_OWNERSHIP_PARAMS = frozenset({"user_id", "id", "owner_id"})


def _reject_ownership_query_params(request: Request) -> None:
    bad_params = sorted(FORBIDDEN_OWNERSHIP_PARAMS.intersection(request.query_params.keys()))
    if bad_params:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Query parameter(s) {bad_params} are not accepted. "
                "Order ownership is derived exclusively from the Bearer token."
            ),
        )


router = APIRouter(
    prefix="/api/orders",
    tags=["orders"],
    dependencies=[Depends(_reject_ownership_query_params)],
)


@router.post("/preview")
def preview_user_order(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Validate cart, calculate totals/ETA server-side, and issue expiring confirmation ID."""
    try:
        return order_service.preview_order(db, current_user)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/confirmations/{confirmation_id}/approve")
def approve_order(
    confirmation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Explicit single-use user approval required before MCP/REST place_order succeeds."""
    try:
        return order_service.approve_order_confirmation(
            db, current_user, confirmation_id, approved_via="api"
        )
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/confirmations/{confirmation_id}/confirm-high-value")
def confirm_high_value(
    confirmation_id: str,
    payload: HighValueConfirmRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Explicit second confirmation required for orders above HIGH_VALUE_THRESHOLD_INR."""
    try:
        confirmed_total = payload.confirmed_total if payload is not None else None
        return order_service.confirm_high_value_order(
            db, current_user, confirmation_id, confirmed_total=confirmed_total
        )
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("", status_code=status.HTTP_201_CREATED)
def place_user_order(
    payload: PlaceOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Place an order using a valid, single-use, unexpired confirmation ID."""
    try:
        return order_service.place_order(db, current_user, payload.confirmation_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("")
def get_my_orders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return the authenticated user's order history (newest first)."""
    orders = order_service.list_orders(db, current_user)
    return {"count": len(orders), "orders": orders}


@router.get("/{order_id}")
def track_my_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Track one order owned by the authenticated user (includes append-only events)."""
    try:
        return order_service.track_order(db, current_user, order_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/{order_id}/cancel")
def cancel_my_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Cancel one order owned by the authenticated user before PREPARING begins."""
    try:
        return order_service.cancel_order(db, current_user, order_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
