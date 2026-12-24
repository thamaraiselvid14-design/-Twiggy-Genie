# SCHEMA — PostgreSQL (`twiggy_genie`)

> **APPROVED Phase 2 Schema (13 tables).** Matches all official problem statement requirements and finalized Phase 0/2 decisions.
> Local database `twiggy_genie` already exists — **never** drop, reset, or recreate it.

---

## 1. Design Principles

1. **Exact 13 tables** with **18 foreign keys** (16 single-column + 2 composite), **ALL using `ON DELETE RESTRICT`** so existing data or history is never accidentally cascade-deleted.
2. **Preserve official dataset IDs and original text** (`R001`–`R120`, `D0001`–`D3000`, untrusted descriptions including 8 prompt injections).
3. **No unique constraint on `(dishes.restaurant_id, dishes.name)`** — 739 duplicate name groups (1,621 dishes) are preserved.
4. **All 10 money columns use `NUMERIC(10,2)`** (mapped to Python `Decimal` — never `float` or `INTEGER`).
5. **Strict provenance & fail-safe allergen checks:**
   - Source allergen verification (`allergens_source_status`, `source_allergens_verified`) is kept separate from extension safety tags (`fish`).
   - Empty allergen lists (`[]`, 875 dishes) are marked `EMPTY_LIST` / `source_allergens_verified = false` and excluded for users with any declared allergy.
   - All 3,000 imported dishes start with **`fish_status = 'UNKNOWN'`** (never inferred from dish names). Fish allergy permits **only** `'VERIFIED_FREE'`.
   - `dish_allergens` uses 3-column PK `(dish_id, allergen_id, classification_source)` so `'DATASET'` and `'VERIFIED_SAFETY'` coexist cleanly with full provenance.
6. **Backend-configurable thresholds:** `DEFAULT_DELIVERY_FEE_INR=0.00`, `SIMULATOR_ENABLED=true`, `SIMULATOR_STEP_SECONDS=20`, `CONFIRMATION_TTL_MINUTES=10`, `HIGH_VALUE_THRESHOLD_INR=2000.00` (enforced in backend code — **no hardcoded `2000` DB CHECK**).
7. **Opaque Bearer tokens:** Generate with `secrets.token_urlsafe(32)`, return once, store only SHA-256 hex digest (`CHAR(64) UNIQUE`) in `auth_tokens.token_hash`.
8. **Required diet on signup:** `users.diet` has **no** default. Signup requires explicit selection; `POST /api/eval/token` accepts `'veg'`, `'jain'`, `'eggetarian'`, and `'nonveg'`.
9. **Append-only order history:** `order_status_events` only ever receives `INSERT`s through the shared backend transition service (tested for immutability).
10. **Transactional single-restaurant cart:** Backend locks `carts` (`FOR UPDATE`), verifies restaurant match, deletes single `cart_items` rows on `quantity=0, mode="set"`, and resets `carts.restaurant_id = NULL` only after verifying zero remaining items in the same transaction.

---

## 2. Complete Table Definitions (13 Tables)

### 2.1 `users`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `id` | `UUID` | NO | `PRIMARY KEY` |
| `email` | `VARCHAR(255)` | YES | `UNIQUE` |
| `password_hash` | `TEXT` | YES | Password hash only (`NULL` for eval users) |
| `full_name` | `VARCHAR(120)` | YES | — |
| `is_eval_user` | `BOOLEAN` | NO | `DEFAULT false` |
| `city` | `VARCHAR(64)` | NO | — |
| `address_line` | `TEXT` | YES | — |
| `lat` | `DOUBLE PRECISION` | YES | — |
| `lng` | `DOUBLE PRECISION` | YES | — |
| `diet` | `VARCHAR(20)` | NO | `CHECK (diet IN ('veg','jain','eggetarian','nonveg'))` (no default) |
| `default_budget` | `NUMERIC(10,2)` | YES | `CHECK (default_budget > 0)` |
| `created_at` | `TIMESTAMPTZ` | NO | `DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | NO | `DEFAULT now()` |

- Table CHECK: `is_eval_user = true OR (email IS NOT NULL AND password_hash IS NOT NULL)`
- Indexes: `UNIQUE(email)`, `(is_eval_user)`

### 2.2 `auth_tokens`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `id` | `UUID` | NO | `PRIMARY KEY` |
| `user_id` | `UUID` | NO | `FK → users(id) ON DELETE RESTRICT` |
| `token_hash` | `CHAR(64)` | NO | `UNIQUE` (SHA-256 hex digest only) |
| `purpose` | `VARCHAR(20)` | NO | `CHECK (purpose IN ('session','eval'))` |
| `expires_at` | `TIMESTAMPTZ` | NO | — |
| `revoked_at` | `TIMESTAMPTZ` | YES | Soft revoke on logout |
| `created_at` | `TIMESTAMPTZ` | NO | `DEFAULT now()` |

- Indexes: `UNIQUE(token_hash)`, `(user_id)`, `(expires_at)`

### 2.3 `allergens`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `id` | `SMALLSERIAL` | NO | `PRIMARY KEY` |
| `code` | `VARCHAR(32)` | NO | `UNIQUE` |
| `display_name` | `VARCHAR(64)` | NO | — |
| `source_scope` | `VARCHAR(24)` | NO | `CHECK (source_scope IN ('DATASET_TAG','SAFETY_EXTENSION'))` |

- Unique: `UNIQUE(code)`, `UNIQUE(id, source_scope)`
- Seeded rows (8): 7 `'DATASET_TAG'` (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`) + 1 `'SAFETY_EXTENSION'` (`fish`)

### 2.4 `user_allergens`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `user_id` | `UUID` | NO | `FK → users(id) ON DELETE RESTRICT` |
| `allergen_id` | `SMALLINT` | NO | `FK → allergens(id) ON DELETE RESTRICT` |
| `created_at` | `TIMESTAMPTZ` | NO | `DEFAULT now()` |

- PK: `(user_id, allergen_id)` · Index: `(allergen_id)`

### 2.5 `restaurants`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `id` | `VARCHAR(16)` | NO | `PRIMARY KEY` (`R001`–`R120`) |
| `name` | `VARCHAR(200)` | NO | Original untrusted text |
| `city` | `VARCHAR(64)` | NO | — |
| `cuisine` | `VARCHAR(64)` | NO | — |
| `description` | `TEXT` | NO | Exact original text (8 contain prompt injections) |
| `lat` | `DOUBLE PRECISION` | NO | — |
| `lng` | `DOUBLE PRECISION` | NO | — |
| `rating` | `NUMERIC(2,1)` | NO | `CHECK (rating >= 0 AND rating <= 5)` |
| `open_hours` | `VARCHAR(32)` | NO | — |
| `is_open` | `BOOLEAN` | NO | Authoritative open/closed flag |
| `price_band` | `SMALLINT` | NO | `CHECK (price_band BETWEEN 1 AND 4)` (data has `1`–`3`) |

- Indexes: `(city)`, `(cuisine)`, `(is_open)`, `(rating)`

### 2.6 `dishes`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `id` | `VARCHAR(16)` | NO | `PRIMARY KEY` (`D0001`–`D3000`) |
| `restaurant_id` | `VARCHAR(16)` | NO | `FK → restaurants(id) ON DELETE RESTRICT` |
| `name` | `VARCHAR(200)` | NO | Exact original name (**NOT UNIQUE**) |
| `veg_type` | `VARCHAR(16)` | NO | `CHECK (veg_type IN ('veg','egg','nonveg'))` |
| `jain_friendly` | `BOOLEAN` | NO | — |
| `spice_level` | `SMALLINT` | NO | `CHECK (spice_level BETWEEN 0 AND 5)` (data has `0`–`5`) |
| `allergens_source_status` | `VARCHAR(24)` | NO | `CHECK (allergens_source_status IN ('LISTED','EMPTY_LIST','MISSING'))` |
| `source_allergens_verified` | `BOOLEAN` | NO | `DEFAULT false` |
| `fish_status` | `VARCHAR(24)` | NO | `DEFAULT 'UNKNOWN'`, `CHECK (fish_status IN ('UNKNOWN','SUSPECTED_FROM_NAME','VERIFIED_CONTAINS','VERIFIED_FREE'))` |
| `price` | `NUMERIC(10,2)` | NO | `CHECK (price > 0)` |
| `prep_minutes` | `SMALLINT` | NO | `CHECK (prep_minutes > 0)` |
| `rating` | `NUMERIC(2,1)` | NO | `CHECK (rating >= 0 AND rating <= 5)` |

- Table CHECK: `(allergens_source_status = 'LISTED') = source_allergens_verified`
- Indexes: `(restaurant_id)`, `(veg_type)`, `(jain_friendly)`, `(price)`, `(spice_level)`, `(rating)`, `(source_allergens_verified)`, `(fish_status)`

### 2.7 `dish_allergens`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `dish_id` | `VARCHAR(16)` | NO | `FK → dishes(id) ON DELETE RESTRICT` |
| `allergen_id` | `SMALLINT` | NO | Composite FK → `allergens(id, source_scope)` |
| `allergen_scope` | `VARCHAR(24)` | NO | `CHECK (allergen_scope IN ('DATASET_TAG','SAFETY_EXTENSION'))` |
| `classification_source` | `VARCHAR(24)` | NO | `DEFAULT 'DATASET'`, `CHECK (classification_source IN ('DATASET','VERIFIED_SAFETY'))` |
| `verified_evidence_ref` | `TEXT` | YES | Required non-blank for `'VERIFIED_SAFETY'` |

- PK: `(dish_id, allergen_id, classification_source)`
- Composite FK: `(allergen_id, allergen_scope) → allergens(id, source_scope) ON DELETE RESTRICT`
- Table CHECKs:
  - `classification_source <> 'DATASET' OR allergen_scope = 'DATASET_TAG'`
  - `classification_source <> 'VERIFIED_SAFETY' OR (verified_evidence_ref IS NOT NULL AND btrim(verified_evidence_ref) <> '')`
- Precedence: fail-safe union when blocking (any row in `'DATASET'` or `'VERIFIED_SAFETY'` blocks); display both for provenance.
- Index: `(allergen_id)`

### 2.8 `carts`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `id` | `UUID` | NO | `PRIMARY KEY` |
| `user_id` | `UUID` | NO | `UNIQUE`, `FK → users(id) ON DELETE RESTRICT` |
| `restaurant_id` | `VARCHAR(16)` | YES | `FK → restaurants(id) ON DELETE RESTRICT` |
| `updated_at` | `TIMESTAMPTZ` | NO | `DEFAULT now()` |

- Indexes: `UNIQUE(user_id)`, `(restaurant_id)`

### 2.9 `cart_items`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `id` | `UUID` | NO | `PRIMARY KEY` |
| `cart_id` | `UUID` | NO | `FK → carts(id) ON DELETE RESTRICT` |
| `dish_id` | `VARCHAR(16)` | NO | `FK → dishes(id) ON DELETE RESTRICT` |
| `quantity` | `INTEGER` | NO | `CHECK (quantity > 0)` |
| `created_at` | `TIMESTAMPTZ` | NO | `DEFAULT now()` |

- Unique: `(cart_id, dish_id)` · Indexes: `(cart_id)`, `(dish_id)`

### 2.10 `order_confirmations`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `id` | `VARCHAR(64)` | NO | `PRIMARY KEY` (`cfm_...`) |
| `user_id` | `UUID` | NO | `FK → users(id) ON DELETE RESTRICT` |
| `restaurant_id` | `VARCHAR(16)` | NO | `FK → restaurants(id) ON DELETE RESTRICT` |
| `cart_snapshot_json` | `JSONB` | NO | Frozen cart snapshot |
| `cart_hash` | `CHAR(64)` | NO | SHA-256 of canonical snapshot |
| `subtotal` | `NUMERIC(10,2)` | NO | `CHECK (subtotal >= 0)` |
| `delivery_fee` | `NUMERIC(10,2)` | NO | `DEFAULT 0.00`, `CHECK (delivery_fee >= 0)` |
| `total` | `NUMERIC(10,2)` | NO | `CHECK (total = subtotal + delivery_fee)` |
| `eta_minutes` | `INTEGER` | NO | `CHECK (eta_minutes > 0)` |
| `eta_is_estimated` | `BOOLEAN` | NO | `DEFAULT false` |
| `requires_high_value_confirm` | `BOOLEAN` | NO | Set in backend via `HIGH_VALUE_THRESHOLD_INR` (no hardcoded DB CHECK) |
| `high_value_confirmed` | `BOOLEAN` | NO | `DEFAULT false` |
| `high_value_confirmed_at` | `TIMESTAMPTZ` | YES | `CHECK (high_value_confirmed = (high_value_confirmed_at IS NOT NULL))` |
| `expires_at` | `TIMESTAMPTZ` | NO | Uses `CONFIRMATION_TTL_MINUTES` (default `10`) |
| `consumed_at` | `TIMESTAMPTZ` | YES | Single-use marker |
| `created_at` | `TIMESTAMPTZ` | NO | `DEFAULT now()` |

- Unique: `UNIQUE(id, user_id, restaurant_id)` · Indexes: `(user_id)`, `(expires_at)`

### 2.11 `orders`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `id` | `VARCHAR(32)` | NO | `PRIMARY KEY` (`ORD-...`) |
| `user_id` | `UUID` | NO | `FK → users(id) ON DELETE RESTRICT` |
| `restaurant_id` | `VARCHAR(16)` | NO | `FK → restaurants(id) ON DELETE RESTRICT` |
| `confirmation_id` | `VARCHAR(64)` | NO | `UNIQUE` |
| `status` | `VARCHAR(24)` | NO | `CHECK (status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED'))` |
| `subtotal` | `NUMERIC(10,2)` | NO | `CHECK (subtotal >= 0)` |
| `delivery_fee` | `NUMERIC(10,2)` | NO | `CHECK (delivery_fee >= 0)` |
| `total` | `NUMERIC(10,2)` | NO | `CHECK (total = subtotal + delivery_fee)` |
| `eta_minutes` | `INTEGER` | NO | `CHECK (eta_minutes > 0)` |
| `delivery_address` | `TEXT` | NO | Snapshot from user profile |
| `placed_at` | `TIMESTAMPTZ` | NO | `DEFAULT now()` |
| `cancelled_at` | `TIMESTAMPTZ` | YES | `CHECK ((status = 'CANCELLED') = (cancelled_at IS NOT NULL))` |
| `updated_at` | `TIMESTAMPTZ` | NO | `DEFAULT now()` |

- Composite FK: `(confirmation_id, user_id, restaurant_id) → order_confirmations(id, user_id, restaurant_id) ON DELETE RESTRICT`
- Indexes: `(user_id)`, `(restaurant_id)`, `(status)`, `UNIQUE(confirmation_id)`

### 2.12 `order_items`
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `id` | `UUID` | NO | `PRIMARY KEY` |
| `order_id` | `VARCHAR(32)` | NO | `FK → orders(id) ON DELETE RESTRICT` |
| `dish_id` | `VARCHAR(16)` | NO | `FK → dishes(id) ON DELETE RESTRICT` |
| `dish_name_snapshot` | `VARCHAR(200)` | NO | Frozen dish name |
| `unit_price_snapshot` | `NUMERIC(10,2)` | NO | `CHECK (unit_price_snapshot > 0)` |
| `quantity` | `INTEGER` | NO | `CHECK (quantity > 0)` |
| `line_total` | `NUMERIC(10,2)` | NO | `CHECK (line_total = unit_price_snapshot * quantity)` |

- Index: `(order_id)`

### 2.13 `order_status_events` *(Append-Only)*
| Column | Type | Nullable | Constraints / Default |
|---|---|---|---|
| `id` | `UUID` | NO | `PRIMARY KEY` |
| `order_id` | `VARCHAR(32)` | NO | `FK → orders(id) ON DELETE RESTRICT` |
| `status` | `VARCHAR(24)` | NO | `CHECK (status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED'))` |
| `note` | `TEXT` | YES | — |
| `created_at` | `TIMESTAMPTZ` | NO | `DEFAULT now()` |

- Index: `(order_id, created_at)`

---

## 3. Foreign Key Summary (18 FKs, All `ON DELETE RESTRICT`)

- Single-column FKs (16): `auth_tokens.user_id`, `user_allergens.user_id`, `user_allergens.allergen_id`, `dishes.restaurant_id`, `dish_allergens.dish_id`, `carts.user_id`, `carts.restaurant_id`, `cart_items.cart_id`, `cart_items.dish_id`, `order_confirmations.user_id`, `order_confirmations.restaurant_id`, `orders.user_id`, `orders.restaurant_id`, `order_items.order_id`, `order_items.dish_id`, `order_status_events.order_id`.
- Composite FKs (2):
  1. `dish_allergens (allergen_id, allergen_scope) → allergens (id, source_scope)`
  2. `orders (confirmation_id, user_id, restaurant_id) → order_confirmations (id, user_id, restaurant_id)`

---

## 4. Approved Configuration Defaults

| Setting | Default |
|---|---|
| `DEFAULT_DELIVERY_FEE_INR` | `0.00` |
| `SIMULATOR_ENABLED` | `true` |
| `SIMULATOR_STEP_SECONDS` | `20` |
| `CONFIRMATION_TTL_MINUTES` | `10` |
| `HIGH_VALUE_THRESHOLD_INR` | `2000.00` |
| `ETA_ROAD_FACTOR` | `1.3` |
| `ETA_SPEED_KMH` | `20` |
| `ETA_PICKUP_BUFFER_MINUTES` | `2` |
