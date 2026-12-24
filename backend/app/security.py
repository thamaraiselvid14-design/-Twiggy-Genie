"""Authentication, password hashing, opaque Bearer tokens, and input normalization.

Design note on SECRET_KEY + opaque tokens:
- Tokens are random opaque strings generated with `secrets.token_urlsafe(32)`
  (NOT JWTs).
- Before storing or looking up a token in `auth_tokens.token_hash` (CHAR(64)),
  we compute its HMAC-SHA256 hex digest keyed with `settings.secret_key` from `.env`.
- Why? It stays an exact 64-char SHA-256 hex digest with zero schema changes,
  and protects against offline guessing even if the DB table were ever leaked.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import Allergen, AuthToken, User, UserAllergen

# Argon2id password hasher (recommended modern standard; avoids plain-text storage).
password_hasher = PasswordHash.recommended()

bearer_scheme = HTTPBearer(auto_error=False)

ALLOWED_DIETS = frozenset({"veg", "jain", "eggetarian", "nonveg"})

# Official 6 cities in the Twiggy Genie dataset (case-insensitive matching + alias).
CITY_CANONICAL_MAP: dict[str, str] = {
    "bengaluru": "Bengaluru",
    "bangalore": "Bengaluru",
    "mumbai": "Mumbai",
    "delhi": "Delhi",
    "new delhi": "Delhi",
    "hyderabad": "Hyderabad",
    "chennai": "Chennai",
    "pune": "Pune",
}

# Maps user-supplied allergen spellings to canonical `allergens.code` values.
# Generic "nut"/"nuts" maps to BOTH peanut and tree_nut (fail-safe).
ALLERGEN_SYNONYMS: dict[str, list[str]] = {
    "peanut": ["peanut"],
    "peanuts": ["peanut"],
    "groundnut": ["peanut"],
    "groundnuts": ["peanut"],
    "tree_nut": ["tree_nut"],
    "tree_nuts": ["tree_nut"],
    "treenut": ["tree_nut"],
    "treenuts": ["tree_nut"],
    "nut": ["peanut", "tree_nut"],
    "nuts": ["peanut", "tree_nut"],
    "dairy": ["dairy"],
    "milk": ["dairy"],
    "lactose": ["dairy"],
    "gluten": ["gluten"],
    "wheat": ["gluten"],
    "soy": ["soy"],
    "soya": ["soy"],
    "soybean": ["soy"],
    "soybeans": ["soy"],
    "egg": ["egg"],
    "eggs": ["egg"],
    "shellfish": ["shellfish"],
    "prawn": ["shellfish"],
    "prawns": ["shellfish"],
    "shrimp": ["shellfish"],
    "crab": ["shellfish"],
    "fish": ["fish"],
    "fishes": ["fish"],
}


def require_secret_key() -> str:
    """Ensure SECRET_KEY is configured before issuing or verifying tokens."""
    key = settings.secret_key
    if not key or key.startswith("CHANGE_ME") or len(key) < 16:
        raise RuntimeError(
            "SECRET_KEY is not configured properly. Generate a random value and set "
            "SECRET_KEY in backend/.env (never share or commit it)."
        )
    return key


def hash_password(plain_password: str) -> str:
    """Hash a plain-text password using Argon2id."""
    return password_hasher.hash(plain_password)


def verify_password(plain_password: str, stored_hash: str) -> bool:
    """Verify a plain-text password against its stored Argon2id hash."""
    return password_hasher.verify(plain_password, stored_hash)


def hash_token(raw_token: str) -> str:
    """Compute the 64-char hex HMAC-SHA256 digest of a raw Bearer token."""
    key = require_secret_key().encode("utf-8")
    return hmac.new(key, raw_token.encode("utf-8"), hashlib.sha256).hexdigest()


def generate_raw_token() -> str:
    """Generate a cryptographically random opaque Bearer token."""
    return secrets.token_urlsafe(32)


def normalize_email(email: str) -> str:
    """Trim and lowercase email for case-insensitive uniqueness."""
    return email.strip().lower()


def normalize_city(city: str) -> str:
    """Normalize city name to one of the 6 official Twiggy cities."""
    cleaned = " ".join(city.strip().lower().split())
    canonical = CITY_CANONICAL_MAP.get(cleaned)
    if canonical is None:
        supported = ", ".join(sorted(set(CITY_CANONICAL_MAP.values())))
        raise ValueError(f"Unsupported city {city!r}. Supported cities: {supported}.")
    return canonical


def normalize_allergens(raw_allergens: list[str]) -> list[str]:
    """Normalize user-supplied allergen labels to canonical `allergens.code` values.

    Rejects unknown allergen names instead of silently ignoring them (safety rule).
    """
    canonical: set[str] = set()
    for item in raw_allergens:
        key = item.strip().lower().replace("-", "_").replace(" ", "_")
        while "__" in key:
            key = key.replace("__", "_")
        mapped = ALLERGEN_SYNONYMS.get(key)
        if mapped is None:
            supported = ", ".join(sorted({c for vals in ALLERGEN_SYNONYMS.values() for c in vals}))
            raise ValueError(f"Unknown allergen {item!r}. Supported allergens: {supported}.")
        canonical.update(mapped)
    return sorted(canonical)


def sync_user_allergens(db: Session, user_id, allergen_codes: list[str]) -> list[str]:
    """Replace a user's active preference list inside the caller's transaction."""
    normalized = normalize_allergens(allergen_codes)

    existing_links = db.execute(
        select(UserAllergen).where(UserAllergen.user_id == user_id)
    ).scalars().all()
    existing_by_id = {link.allergen_id: link for link in existing_links}

    if normalized:
        allergen_rows = db.execute(
            select(Allergen).where(Allergen.code.in_(normalized))
        ).scalars().all()
        target_by_id = {row.id: row for row in allergen_rows}
        missing = sorted(set(normalized) - {row.code for row in allergen_rows})
        if missing:
            raise ValueError(f"Allergen(s) not seeded in database: {missing}")
    else:
        target_by_id = {}

    # Remove unchecked preferences from the active join table.
    for aid, link in existing_by_id.items():
        if aid not in target_by_id:
            db.delete(link)

    # Add newly selected preferences.
    for aid in target_by_id:
        if aid not in existing_by_id:
            db.add(UserAllergen(user_id=user_id, allergen_id=aid))

    return normalized


def get_user_allergen_codes(db: Session, user_id) -> list[str]:
    """Return sorted canonical allergen codes for one user."""
    rows = db.execute(
        select(Allergen.code)
        .join(UserAllergen, UserAllergen.allergen_id == Allergen.id)
        .where(UserAllergen.user_id == user_id)
        .order_by(Allergen.code)
    ).scalars().all()
    return list(rows)


def issue_auth_token(
    db: Session, user: User, purpose: str, ttl_hours: int
) -> tuple[str, AuthToken]:
    """Create an opaque random Bearer token and store ONLY its HMAC-SHA256 hash."""
    raw_token = generate_raw_token()
    expires_at = datetime.now(timezone.utc) + timedelta(hours=ttl_hours)
    token_row = AuthToken(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        purpose=purpose,
        expires_at=expires_at,
    )
    db.add(token_row)
    return raw_token, token_row


def _resolve_bearer_token(
    db: Session, credentials: HTTPAuthorizationCredentials | None
) -> tuple[User, AuthToken]:
    """Validate Authorization: Bearer <token> and return (User, AuthToken)."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        token_digest = hash_token(credentials.credentials)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    now = datetime.now(timezone.utc)
    row = db.execute(
        select(AuthToken, User)
        .join(User, User.id == AuthToken.user_id)
        .where(AuthToken.token_hash == token_digest)
    ).one_or_none()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token_obj, user_obj = row
    if token_obj.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bearer token has been revoked.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    expires_at = token_obj.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bearer token has expired.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user_obj.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated.",
        )

    return user_obj, token_obj


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """FastAPI dependency returning the authenticated User from the Bearer token."""
    user, _ = _resolve_bearer_token(db, credentials)
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """FastAPI dependency enforcing backend-verified admin role & active status."""
    if current_user.role != "admin" or not current_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required.",
        )
    return current_user


def get_current_token(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthToken:
    """FastAPI dependency returning the validated AuthToken row (used by logout)."""
    _, token_obj = _resolve_bearer_token(db, credentials)
    return token_obj
