"""Pydantic v2 request schemas for Phase 4 Commerce REST API.

All request schemas use `extra="forbid"` so clients can never inject spoofed
fields like `user_id`, `price`, `total`, `delivery_fee`, `status`, or `is_open`.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class CartItemAddRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dish_id: str = Field(min_length=1, max_length=16)
    quantity: int = Field(ge=0, le=100)
    mode: Literal["add", "set"] = "add"


class CartItemUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quantity: int = Field(ge=0, le=100)


class HighValueConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmed_total: Decimal | None = Field(default=None, gt=0)


class PlaceOrderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmation_id: str = Field(min_length=1, max_length=64)
