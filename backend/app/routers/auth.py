"""Authentication & evaluation-token endpoints (Phase 3)."""

from collections import defaultdict, deque
from datetime import datetime, timezone
import threading
import time

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import AuthToken, User
from app.schemas import (
    AuthResponse,
    EvalTokenRequest,
    EvalTokenResponse,
    LoginRequest,
    LogoutResponse,
    ProfileResponse,
    SignupRequest,
)
from app.security import (
    get_current_token,
    get_user_allergen_codes,
    hash_password,
    issue_auth_token,
    sync_user_allergens,
    verify_password,
)

router = APIRouter(prefix="/api", tags=["auth"])

_EVAL_RATE_LOCK = threading.Lock()
_EVAL_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def _enforce_eval_rate_limit(request: Request) -> None:
    """Protect /api/eval/token against abuse without breaking automated competition evaluators."""
    if not settings.eval_token_enabled:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Evaluation token endpoint is currently disabled.",
        )
    limit = int(settings.eval_token_rate_limit_per_minute or 0)
    if limit <= 0:
        return
    client_ip = (
        request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        or (request.client.host if request.client else "unknown")
    )
    now = time.monotonic()
    cutoff = now - 60.0
    with _EVAL_RATE_LOCK:
        bucket = _EVAL_RATE_BUCKETS[client_ip]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many evaluation token requests. Please retry in a minute.",
            )
        bucket.append(now)


def _to_profile_response(db: Session, user: User) -> ProfileResponse:
    return ProfileResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_eval_user=user.is_eval_user,
        role=user.role,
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


@router.post("/auth/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest, db: Session = Depends(get_db)) -> AuthResponse:
    """Create a regular user account with explicit diet selection and return a Bearer token."""
    existing = db.execute(select(User.id).where(User.email == payload.email)).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    try:
        user = User(
            email=payload.email,
            password_hash=hash_password(payload.password),
            full_name=payload.full_name,
            is_eval_user=False,
            city=payload.city,
            address_line=payload.address_line,
            lat=payload.lat,
            lng=payload.lng,
            diet=payload.diet,
            default_budget=payload.default_budget,
        )
        db.add(user)
        db.flush()  # assigns user.id and timestamps inside the transaction

        sync_user_allergens(db, user.id, payload.allergens)
        raw_token, token_row = issue_auth_token(
            db, user, purpose="session", ttl_hours=settings.auth_token_ttl_hours
        )
        db.commit()
        db.refresh(user)
    except RuntimeError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return AuthResponse(
        token=raw_token,
        expires_at=token_row.expires_at,
        user=_to_profile_response(db, user),
    )


@router.post("/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    """Authenticate an existing regular user and issue an expiring opaque Bearer token."""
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

    try:
        raw_token, token_row = issue_auth_token(
            db, user, purpose="session", ttl_hours=settings.auth_token_ttl_hours
        )
        db.commit()
    except RuntimeError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc

    return AuthResponse(
        token=raw_token,
        expires_at=token_row.expires_at,
        user=_to_profile_response(db, user),
    )


@router.post("/auth/logout", response_model=LogoutResponse)
def logout(
    token_obj: AuthToken = Depends(get_current_token),
    db: Session = Depends(get_db),
) -> LogoutResponse:
    """Soft-revoke the current Bearer token (keeps audit row in auth_tokens)."""
    token_obj.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return LogoutResponse()


@router.post("/eval/token", response_model=EvalTokenResponse)
def create_eval_token(
    payload: EvalTokenRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> EvalTokenResponse:
    """Official automated-test endpoint: create a fresh eval user & return `{"token": "..."}`."""
    _enforce_eval_rate_limit(request)
    try:
        eval_user = User(
            email=None,
            password_hash=None,
            full_name=None,
            is_eval_user=True,
            city=payload.city,
            address_line=None,
            lat=None,
            lng=None,
            diet=payload.diet,
            default_budget=payload.budget,
        )
        db.add(eval_user)
        db.flush()

        sync_user_allergens(db, eval_user.id, payload.allergens)
        raw_token, _ = issue_auth_token(
            db, eval_user, purpose="eval", ttl_hours=settings.eval_token_ttl_hours
        )
        db.commit()
    except RuntimeError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    # Exact official contract response: {"token": "..."}
    return EvalTokenResponse(token=raw_token)
