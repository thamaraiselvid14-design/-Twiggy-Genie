"""Authenticated user profile & allergen preference endpoints (Phase 3).

Ownership rule:
- The authenticated user ID ALWAYS comes exclusively from the validated Bearer token.
- No routes accept `user_id` in the URL path.
- Request schemas use `extra="forbid"` so `user_id`/`id` in request bodies are rejected.
- A shared guard rejects `user_id` or `id` in query parameters so callers can never
  attempt to select another user's profile or allergens.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas import (
    AllergensResponse,
    AllergensUpdateRequest,
    ProfileResponse,
    ProfileUpdateRequest,
)
from app.security import get_current_user, get_user_allergen_codes, sync_user_allergens

FORBIDDEN_OWNERSHIP_PARAMS = frozenset({"user_id", "id", "owner_id"})


def _reject_ownership_query_params(request: Request) -> None:
    """Reject attempts to supply a user ID via query parameters."""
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
    prefix="/api/profile",
    tags=["profile"],
    dependencies=[Depends(_reject_ownership_query_params)],
)


def _build_profile(db: Session, user: User) -> ProfileResponse:
    return ProfileResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_eval_user=user.is_eval_user,
        city=user.city,
        address_line=user.address_line,
        lat=user.lat,
        lng=user.lng,
        diet=user.diet,
        allergens=get_user_allergen_codes(db, user.id),
        default_budget=user.default_budget,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


@router.get("/me", response_model=ProfileResponse)
def get_my_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProfileResponse:
    """Return the authenticated user's own profile."""
    return _build_profile(db, current_user)


@router.patch("/me", response_model=ProfileResponse)
def update_my_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProfileResponse:
    """Update the authenticated user's own profile and/or allergen preferences."""
    update_data = payload.model_dump(exclude_unset=True)
    allergens = update_data.pop("allergens", None)

    for field, value in update_data.items():
        setattr(current_user, field, value)

    if allergens is not None:
        sync_user_allergens(db, current_user.id, allergens)

    current_user.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(current_user)
    return _build_profile(db, current_user)


@router.get("/me/allergens", response_model=AllergensResponse)
def get_my_allergens(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AllergensResponse:
    """Return the authenticated user's normalized allergens."""
    return AllergensResponse(
        user_id=current_user.id,
        allergens=get_user_allergen_codes(db, current_user.id),
    )


@router.put("/me/allergens", response_model=AllergensResponse)
def replace_my_allergens(
    payload: AllergensUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AllergensResponse:
    """Replace the authenticated user's normalized allergen preferences."""
    codes = sync_user_allergens(db, current_user.id, payload.allergens)
    current_user.updated_at = datetime.now(timezone.utc)
    db.commit()
    return AllergensResponse(user_id=current_user.id, allergens=codes)
