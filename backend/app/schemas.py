"""Pydantic v2 request and response schemas for Phase 3 (Auth & Profiles).

`extra="forbid"` rejects unexpected fields like client-supplied `user_id`, `id`,
or `is_eval_user` so callers can never spoof ownership.
"""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.security import normalize_allergens, normalize_city, normalize_email

DietType = Literal["veg", "jain", "eggetarian", "nonveg"]


class SignupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=120)
    city: str = Field(min_length=1, max_length=64)
    address_line: str | None = Field(default=None, max_length=500)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    # Explicit diet selection is mandatory during normal signup (no default).
    diet: DietType
    allergens: list[str] = Field(default_factory=list)
    default_budget: Decimal | None = Field(default=None, gt=0)

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: EmailStr) -> str:
        return normalize_email(str(v))

    @field_validator("city")
    @classmethod
    def clean_city(cls, v: str) -> str:
        return normalize_city(v)

    @field_validator("allergens")
    @classmethod
    def clean_allergens(cls, v: list[str]) -> list[str]:
        return normalize_allergens(v)


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: EmailStr) -> str:
        return normalize_email(str(v))


class EvalTokenRequest(BaseModel):
    """Exact contract for `POST /api/eval/token`."""

    model_config = ConfigDict(extra="forbid")

    diet: DietType
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(min_length=1, max_length=64)
    budget: Decimal | None = Field(default=None, gt=0)

    @field_validator("city")
    @classmethod
    def clean_city(cls, v: str) -> str:
        return normalize_city(v)

    @field_validator("allergens")
    @classmethod
    def clean_allergens(cls, v: list[str]) -> list[str]:
        return normalize_allergens(v)


class EvalTokenResponse(BaseModel):
    """Exact official response format: `{"token": "..."}`."""

    token: str


class ProfileResponse(BaseModel):
    """Safe user profile output (never includes password_hash or token_hash)."""

    id: uuid.UUID
    email: str | None
    full_name: str | None
    is_eval_user: bool
    role: str = "customer"
    city: str
    address_line: str | None
    lat: float | None
    lng: float | None
    diet: DietType
    allergens: list[str]
    default_budget: Decimal | None
    created_at: datetime
    updated_at: datetime


class ProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, max_length=120)
    city: str | None = Field(default=None, min_length=1, max_length=64)
    address_line: str | None = Field(default=None, max_length=500)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    diet: DietType | None = None
    allergens: list[str] | None = None
    default_budget: Decimal | None = Field(default=None, gt=0)

    @field_validator("city")
    @classmethod
    def clean_city(cls, v: str | None) -> str | None:
        return normalize_city(v) if v is not None else None

    @field_validator("allergens")
    @classmethod
    def clean_allergens(cls, v: list[str] | None) -> list[str] | None:
        return normalize_allergens(v) if v is not None else None


class AllergensUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    allergens: list[str]

    @field_validator("allergens")
    @classmethod
    def clean_allergens(cls, v: list[str]) -> list[str]:
        return normalize_allergens(v)


class AllergensResponse(BaseModel):
    user_id: uuid.UUID
    allergens: list[str]


class AuthResponse(BaseModel):
    token: str
    token_type: Literal["bearer"] = "bearer"
    expires_at: datetime
    user: ProfileResponse


class LogoutResponse(BaseModel):
    status: str = "logged_out"
