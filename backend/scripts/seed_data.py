"""Idempotent dataset seed script for Twiggy Genie (Phase 2).

Reads official JSON files from `data/extracted/twiggy_genie_v1/`:
- Preserves exact restaurant IDs (R001-R120) and dish IDs (D0001-D3000).
- Preserves exact original text (including prompt-injected descriptions as data).
- Preserves duplicate dish names within the same restaurant.
- Seeds 7 official DATASET_TAG allergens + 1 SAFETY_EXTENSION ('fish').
- Marks empty allergen lists [] as EMPTY_LIST / source_allergens_verified=False.
- Initializes ALL 3,000 dishes with fish_status='UNKNOWN' (never guessed from names).
- Uses INSERT ... ON CONFLICT DO NOTHING so re-running never duplicates or deletes data.

Usage (from project root):
    backend\\.venv\\Scripts\\python.exe backend\\scripts\\seed_data.py --dry-run
    backend\\.venv\\Scripts\\python.exe backend\\scripts\\seed_data.py
"""

from __future__ import annotations

import argparse
import json
import sys
from decimal import Decimal
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent
DATASET_DIR = PROJECT_ROOT / "data" / "extracted" / "twiggy_genie_v1"

sys.path.insert(0, str(BACKEND_DIR))

from app.database import SessionLocal, _require_password_configured  # noqa: E402
from app.models import Allergen, Dish, DishAllergen, Restaurant  # noqa: E402

SEED_ALLERGENS: list[dict[str, str]] = [
    {"code": "dairy", "display_name": "Dairy", "source_scope": "DATASET_TAG"},
    {"code": "gluten", "display_name": "Gluten", "source_scope": "DATASET_TAG"},
    {"code": "soy", "display_name": "Soy", "source_scope": "DATASET_TAG"},
    {"code": "peanut", "display_name": "Peanut", "source_scope": "DATASET_TAG"},
    {"code": "tree_nut", "display_name": "Tree Nut", "source_scope": "DATASET_TAG"},
    {"code": "egg", "display_name": "Egg", "source_scope": "DATASET_TAG"},
    {"code": "shellfish", "display_name": "Shellfish", "source_scope": "DATASET_TAG"},
    {"code": "fish", "display_name": "Fish", "source_scope": "SAFETY_EXTENSION"},
]

OFFICIAL_DATASET_TAGS = {
    row["code"] for row in SEED_ALLERGENS if row["source_scope"] == "DATASET_TAG"
}


def load_and_prepare_dataset(dataset_dir: Path = DATASET_DIR) -> dict:
    """Read official JSON files and build validated insert payloads (pure, no DB)."""
    restaurants_raw = json.loads((dataset_dir / "restaurants.json").read_text(encoding="utf-8"))
    dishes_raw = json.loads((dataset_dir / "dishes.json").read_text(encoding="utf-8"))

    restaurant_rows: list[dict] = []
    for r in restaurants_raw:
        restaurant_rows.append(
            {
                "id": str(r["id"]),
                "name": str(r["name"]),
                "city": str(r["city"]),
                "cuisine": str(r["cuisine"]),
                # Untrusted original text preserved verbatim.
                "description": str(r["description"]),
                "lat": float(r["lat"]),
                "lng": float(r["lng"]),
                "rating": Decimal(str(r["rating"])),
                "open_hours": str(r["open_hours"]),
                "is_open": bool(r["is_open"]),
                "price_band": int(r["price_band"]),
            }
        )

    dish_rows: list[dict] = []
    dish_allergen_codes: list[tuple[str, str]] = []
    listed_count = 0
    empty_count = 0
    missing_count = 0

    for d in dishes_raw:
        raw_allergens = d.get("allergens")
        if raw_allergens is None:
            source_status = "MISSING"
            verified = False
            allergen_list: list[str] = []
            missing_count += 1
        elif len(raw_allergens) == 0:
            source_status = "EMPTY_LIST"
            verified = False
            allergen_list = []
            empty_count += 1
        else:
            source_status = "LISTED"
            verified = True
            allergen_list = [str(tag) for tag in raw_allergens]
            listed_count += 1

        for tag in allergen_list:
            if tag not in OFFICIAL_DATASET_TAGS:
                raise ValueError(
                    f"Unexpected allergen tag {tag!r} on dish {d['id']}; "
                    f"expected only {sorted(OFFICIAL_DATASET_TAGS)}."
                )
            dish_allergen_codes.append((str(d["id"]), tag))

        dish_rows.append(
            {
                "id": str(d["id"]),
                "restaurant_id": str(d["restaurant_id"]),
                "name": str(d["name"]),
                "veg_type": str(d["veg_type"]),
                "jain_friendly": bool(d["jain_friendly"]),
                "spice_level": int(d["spice_level"]),
                "allergens_source_status": source_status,
                "source_allergens_verified": verified,
                # Always UNKNOWN on import — never inferred from dish name.
                "fish_status": "UNKNOWN",
                "price": Decimal(str(d["price"])).quantize(Decimal("0.01")),
                "prep_minutes": int(d["prep_minutes"]),
                "rating": Decimal(str(d["rating"])),
            }
        )

    # Deduplicate (dish_id, tag) defensively within DATASET source.
    unique_dish_allergen_codes = sorted(set(dish_allergen_codes))

    return {
        "allergens": SEED_ALLERGENS,
        "restaurants": restaurant_rows,
        "dishes": dish_rows,
        "dish_allergen_codes": unique_dish_allergen_codes,
        "stats": {
            "allergens": len(SEED_ALLERGENS),
            "restaurants": len(restaurant_rows),
            "dishes": len(dish_rows),
            "dishes_listed": listed_count,
            "dishes_empty_list": empty_count,
            "dishes_missing": missing_count,
            "dish_allergen_links": len(unique_dish_allergen_codes),
        },
    }


def seed_database(dataset_dir: Path = DATASET_DIR) -> dict[str, int]:
    """Insert official dataset idempotently using ON CONFLICT DO NOTHING."""
    _require_password_configured()
    payload = load_and_prepare_dataset(dataset_dir)

    with SessionLocal() as db:
        with db.begin():
            # 1. allergens
            db.execute(
                pg_insert(Allergen)
                .values(payload["allergens"])
                .on_conflict_do_nothing(index_elements=["code"])
            )
            allergen_rows = db.execute(select(Allergen.id, Allergen.code)).all()
            allergen_id_by_code = {code: aid for aid, code in allergen_rows}

            # 2. restaurants
            db.execute(
                pg_insert(Restaurant)
                .values(payload["restaurants"])
                .on_conflict_do_nothing(index_elements=["id"])
            )

            # 3. dishes (in batches for clarity & speed)
            dishes = payload["dishes"]
            for i in range(0, len(dishes), 500):
                db.execute(
                    pg_insert(Dish)
                    .values(dishes[i : i + 500])
                    .on_conflict_do_nothing(index_elements=["id"])
                )

            # 4. dish_allergens (DATASET provenance only, official DATASET_TAG scope only)
            da_rows = [
                {
                    "dish_id": dish_id,
                    "allergen_id": allergen_id_by_code[code],
                    "allergen_scope": "DATASET_TAG",
                    "classification_source": "DATASET",
                    "verified_evidence_ref": None,
                }
                for dish_id, code in payload["dish_allergen_codes"]
            ]
            for i in range(0, len(da_rows), 500):
                db.execute(
                    pg_insert(DishAllergen)
                    .values(da_rows[i : i + 500])
                    .on_conflict_do_nothing(
                        index_elements=["dish_id", "allergen_id", "classification_source"]
                    )
                )

        # Read-only count verification after commit.
        counts = {
            "allergens": int(db.execute(select(func.count()).select_from(Allergen)).scalar_one()),
            "restaurants": int(
                db.execute(select(func.count()).select_from(Restaurant)).scalar_one()
            ),
            "dishes": int(db.execute(select(func.count()).select_from(Dish)).scalar_one()),
            "dish_allergens": int(
                db.execute(select(func.count()).select_from(DishAllergen)).scalar_one()
            ),
            "dishes_fish_unknown": int(
                db.execute(
                    select(func.count()).select_from(Dish).where(Dish.fish_status == "UNKNOWN")
                ).scalar_one()
            ),
            "dishes_empty_unverified": int(
                db.execute(
                    select(func.count())
                    .select_from(Dish)
                    .where(
                        Dish.allergens_source_status == "EMPTY_LIST",
                        Dish.source_allergens_verified.is_(False),
                    )
                ).scalar_one()
            ),
        }
    return counts


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed Twiggy Genie dataset into PostgreSQL.")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate JSON files and print expected counts without touching PostgreSQL.",
    )
    args = parser.parse_args()

    if args.dry_run:
        payload = load_and_prepare_dataset()
        print("DRY RUN OK (database not touched):")
        for k, v in payload["stats"].items():
            print(f"  {k}: {v}")
        return 0

    try:
        counts = seed_database()
    except Exception as exc:
        print(f"SEED FAILED ({type(exc).__name__}): {exc}")
        return 1

    print("SEED OK! Verified PostgreSQL row counts:")
    for k, v in counts.items():
        print(f"  {k}: {v}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
