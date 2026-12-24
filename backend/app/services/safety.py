"""Diet, allergen, fish safety, server-side pricing, and cart-hash services.

Single source of truth reused by menus, carts, previews, orders, and future MCP tools.
"""

from __future__ import annotations

import hashlib
import json
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Allergen, Dish, DishAllergen, User
from app.security import get_user_allergen_codes

TWO_PLACES = Decimal("0.01")


def quantize_money(value: Decimal | int | str) -> Decimal:
    """Safely convert and round a monetary value to NUMERIC(10,2)."""
    return Decimal(str(value)).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def check_diet_compatibility(
    user_diet: str, dish_veg_type: str, dish_jain_friendly: bool
) -> tuple[bool, str | None]:
    """Check whether a dish satisfies the user's diet preference."""
    if user_diet == "veg":
        if dish_veg_type != "veg":
            return False, f"Diet violation: vegetarian user cannot order '{dish_veg_type}' dish."
        return True, None

    if user_diet == "eggetarian":
        if dish_veg_type not in ("veg", "egg"):
            return False, f"Diet violation: eggetarian user cannot order '{dish_veg_type}' dish."
        return True, None

    if user_diet == "jain":
        if dish_veg_type != "veg" or not dish_jain_friendly:
            return False, "Diet violation: Jain user can order only Jain-friendly vegetarian dishes."
        return True, None

    if user_diet == "nonveg":
        return True, None

    return False, f"Unsupported user diet '{user_diet}'."


def get_dish_allergen_provenance(
    db: Session, dish_ids: list[str]
) -> dict[str, list[dict[str, str | None]]]:
    """Fetch normalized allergen links and provenance for the given dish IDs."""
    if not dish_ids:
        return {}

    rows = db.execute(
        select(
            DishAllergen.dish_id,
            Allergen.code,
            DishAllergen.allergen_scope,
            DishAllergen.classification_source,
            DishAllergen.verified_evidence_ref,
        )
        .join(Allergen, Allergen.id == DishAllergen.allergen_id)
        .where(DishAllergen.dish_id.in_(dish_ids))
        .order_by(DishAllergen.dish_id, Allergen.code, DishAllergen.classification_source)
    ).all()

    result: dict[str, list[dict[str, str | None]]] = {did: [] for did in dish_ids}
    for dish_id, code, scope, source, evidence_ref in rows:
        result[dish_id].append(
            {
                "code": code,
                "allergen_scope": scope,
                "classification_source": source,
                "verified_evidence_ref": evidence_ref,
            }
        )
    return result


def evaluate_dish_safety(
    user_diet: str,
    user_allergens: list[str],
    dish: Dish,
    provenance_rows: list[dict[str, str | None]],
) -> dict:
    """Evaluate diet, allergen, empty-list, and separate fish safety rules.

    Fail-safe rules:
    - Any declared allergen matched in DATASET or VERIFIED_SAFETY blocks the dish.
    - Empty/missing source allergen lists block users with any declared non-fish allergen.
    - Users declaring `fish` allergy are allowed ONLY dishes with `fish_status == 'VERIFIED_FREE'`.
    - Fish status is NEVER inferred from dish names.
    """
    reasons: list[str] = []

    diet_ok, diet_reason = check_diet_compatibility(user_diet, dish.veg_type, dish.jain_friendly)
    if not diet_ok and diet_reason:
        reasons.append(diet_reason)

    user_allergen_set = set(user_allergens)
    if user_allergen_set:
        # Separate fish safety restriction.
        if "fish" in user_allergen_set and dish.fish_status != "VERIFIED_FREE":
            reasons.append(
                f"Fish safety block: fish_status is '{dish.fish_status}' "
                "(only 'VERIFIED_FREE' is permitted for fish allergy)."
            )

        # Empty / missing source allergen metadata is unverified for allergy users.
        non_fish_allergens = user_allergen_set - {"fish"}
        if non_fish_allergens and not dish.source_allergens_verified:
            reasons.append(
                f"Allergen safety block: dish has unverified allergen metadata "
                f"({dish.allergens_source_status})."
            )

        # Fail-safe union across DATASET and VERIFIED_SAFETY provenance rows.
        dish_allergen_codes = {row["code"] for row in provenance_rows if row["code"] is not None}
        matched = sorted(user_allergen_set.intersection(dish_allergen_codes))
        if matched:
            reasons.append(
                f"Allergen violation: dish contains declared allergen(s): {', '.join(matched)}."
            )

    allergen_codes_sorted = sorted({row["code"] for row in provenance_rows if row["code"]})
    return {
        "is_safe": len(reasons) == 0,
        "reasons": reasons,
        "allergens": allergen_codes_sorted,
        "allergen_provenance": provenance_rows,
    }


def evaluate_dish_for_user(db: Session, user: User, dish: Dish) -> dict:
    """Convenience loader evaluating one dish against one authenticated user."""
    user_allergens = get_user_allergen_codes(db, user.id)
    prov_map = get_dish_allergen_provenance(db, [dish.id])
    return evaluate_dish_safety(
        user_diet=user.diet,
        user_allergens=user_allergens,
        dish=dish,
        provenance_rows=prov_map.get(dish.id, []),
    )


def calculate_totals(
    line_totals: list[Decimal],
    delivery_fee: Decimal | None = None,
) -> dict[str, Decimal]:
    """Compute exact server-side subtotal, delivery fee, and total in Decimal."""
    subtotal = sum((quantize_money(lt) for lt in line_totals), Decimal("0.00"))
    fee = quantize_money(
        settings.default_delivery_fee_inr if delivery_fee is None else delivery_fee
    )
    total = quantize_money(subtotal + fee)
    return {
        "subtotal": subtotal,
        "delivery_fee": fee,
        "total": total,
    }


def compute_cart_hash(
    user_id: str,
    restaurant_id: str,
    items: list[dict],
    delivery_address: str,
    subtotal: Decimal,
    delivery_fee: Decimal,
    total: Decimal,
) -> str:
    """Compute deterministic SHA-256 hash of a canonical cart snapshot."""
    canonical_items = sorted(
        [
            {
                "dish_id": str(item["dish_id"]),
                "quantity": int(item["quantity"]),
                "unit_price": str(quantize_money(item["unit_price"])),
            }
            for item in items
        ],
        key=lambda x: x["dish_id"],
    )
    payload = {
        "user_id": str(user_id),
        "restaurant_id": str(restaurant_id),
        "items": canonical_items,
        "delivery_address": delivery_address,
        "subtotal": str(quantize_money(subtotal)),
        "delivery_fee": str(quantize_money(delivery_fee)),
        "total": str(quantize_money(total)),
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()
