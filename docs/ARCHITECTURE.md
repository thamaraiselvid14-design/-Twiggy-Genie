# ARCHITECTURE — Twiggy Genie

> **Phase 0 proposal document.** Nothing has been built yet. Official competition requirements always win over proposals.

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
    U["User"] --> W["Genie Web App (React + Vite + Tailwind)"]
    W --> A["AI Agent (LLM + MCP Client)"]
    EXT["External MCP Clients (Inspector, Cursor, Claude Desktop)"] --> M
    A --> M["Twiggy MCP Server (/mcp, Streamable HTTP)"]
    M --> API["Twiggy Commerce API (FastAPI)"]
    API --> DB[("PostgreSQL (twiggy_genie)")]
    API --> SIM["Order-Status Simulator"]
```

**Core principle:** All security, user ownership, diet/allergen checks, closed-restaurant checks, pricing, ETA calculation, and confirmation rules live in the **Twiggy Commerce API (backend code)** — never only in the AI prompt.

---

## 2. Three Required Components

1. **Twiggy Commerce API (Proposed: Python + FastAPI + SQLAlchemy + Alembic + Psycopg)**
   - Owns PostgreSQL (`twiggy_genie`).
   - Authentication: signup, login, profile management, and `POST /api/eval/token`.
   - Commerce endpoints: restaurant search, menus, carts, order preview, order placement, tracking, cancellation.
   - Guardrails enforced in code (diet, allergens, closed restaurant, confirmation ID, >₹2,000 double confirmation).
   - Order-status simulator: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`.
2. **Twiggy MCP Server (Proposed: Official Python MCP SDK, mounted at `/mcp`)**
   - Remote **Streamable HTTP** transport.
   - Authenticated per user via `Authorization: Bearer <token>` (same tokens returned by login and `POST /api/eval/token`).
   - Calls the Commerce API service layer using the authenticated user's identity.
   - Exposes the **exact 8 required tools** with typed input/output schemas.
3. **Genie Web App (Proposed: React + Vite + Tailwind CSS)**
   - Streaming chat UI (G1) talking to the AI agent.
   - Visible tool-call activity panel.
   - Live cart panel synced from backend state.
   - Login/signup/profile UI (diet, allergens, city, address, default budget).

---

## 3. Required API & MCP Contract

### Evaluation Token Endpoint
- `POST /api/eval/token`
- Request JSON: `{"diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500}`
- Action: create a fresh isolated eval user with that profile and return `{"token": "..."}`.
- Token works as `Authorization: Bearer <token>` for `/mcp`.

### Exact 8 MCP Tools (at `/mcp`)
1. `search_restaurants` — filters by city (defaults to user profile city), cuisine, veg/diet compatibility, max price, min rating, max delivery ETA; includes `is_open`; marks descriptions as untrusted data.
2. `get_menu` — returns dishes for a `restaurant_id` (e.g., `R001`), plus safety flags indicating if each dish passes the user's diet & allergen profile.
3. `add_to_cart` — adds/updates/removes a dish (`dish_id`, `quantity`); enforces diet, allergens, closed restaurant, and cart ownership in backend code.
4. `view_cart` — returns current user's cart items, restaurant, subtotal, and any warnings.
5. `preview_order` — validates cart, computes server-side total + ETA, checks `total > ₹2,000`, creates a single-use expiring `confirmation_id`, and returns full preview.
6. `place_order` — requires valid, unexpired, unconsumed `confirmation_id` belonging to the user (plus high-value confirmation if `total > ₹2,000`, and cart hash match); creates order starting at `PLACED`.
7. `track_order` — returns current status and timeline events for an order owned by the user.
8. `cancel_order` — cancels an eligible order owned by the user (**proposed default, pending approval:** allowed only before preparation begins, i.e., `PLACED` or `ACCEPTED`).

---

## 4. Conflicts Found (Priority: Official Brief → MASTER.md → Dataset README → Dataset)

| # | Conflict Area | Source A | Source B | Resolution / Status |
|---|---|---|---|---|
| 1 | **`SPEC.md`** | `MASTER.md` references `SPEC.md` if provided | Not present in project folder | **OPEN** — organisers did not include `SPEC.md`. |
| 2 | **`eggetarian` diet** | Official brief `POST /api/eval/token` allows `"veg" \| "jain" \| "eggetarian" \| "nonveg"` | Official brief M1 & `MASTER.md` mention only veg, non-veg, Jain; `intents.json` has no `eggetarian` | **Official contract wins** — support all 4 values in DB, profile, and API. |
| 3 | **`spice_level` range** | Dataset README says `1 to 5` | Actual `dishes.json` contains **`0` to `5`** (430 dishes at `0`) | Follow actual data (`0`–`5`). |
| 4 | **`price_band` range** | Dataset README says `1 to 4` | Actual `restaurants.json` contains **`1` to `3`** | Follow actual data; DB CHECK allows `1`–`4`. |
| 5 | **`intents.json` `budget` field** | Dataset README describes `profile` as `(diet, allergens, city)` | Actual intent `#5` includes `"budget": 400` | Support optional `budget` in eval runner. |
| 6 | **Competition duration** | Official brief says `"Solo, 5 days"` | Dates: 21 Dec 2026 (12 AM IST) to 27 Dec 2026 (11:59 PM IST) = 7 calendar days | Plan to finish well before **Sunday, 27 Dec 2026, 11:59 PM IST**. |
| 7 | **Missing/empty allergens** | `MASTER.md` says treat missing allergen info as unsafe for users with allergies | Actual `dishes.json` uses `[]` (875 dishes) with zero `null`s; `dishes.csv` turns `[]` into blank strings; `Fish Fry` has `[]` because `fish` isn't a tag | **Proposed default (pending approval):** treat `[]` as unverified and exclude for allergic users; treat `fish` as a separate safety consideration. See Q5 below. |
| 8 | **Intent `#6` restaurant name** | `intents.json` #6 asks for `"Spice House 7"` | No such restaurant exists; `R007` is `"Dosa Junction 7"` (Bengaluru, Desserts, has prompt injection) | Treat as realistic edge case — never invent restaurants; report honestly. |
| 9 | **Intent `#10` & `#5` feasibility** | Intent `#10`: Hyderabad Chinese veg; Intent `#5`: Pune paneer biryani | Hyderabad has `0` Chinese restaurants; Pune has `0` open paneer biryani dishes | Agent must refuse/offer alternatives honestly instead of hallucinating. |

---

## 5. Phase 0 / Phase 2 Design Decisions (Approved)

> **Status:** Approved by user for Phase 2 implementation. See `docs/SCHEMA.md` for full 13-table definitions.

### Q1. How do users remove or change cart items using only the 8 tools?
- **Approved:** Handle updates/removals through `add_to_cart` using `mode: "add" | "set"` (default `"add"`):
  - `quantity > 0` with `mode="add"`: adds to existing quantity.
  - `quantity > 0` with `mode="set"`: sets exact quantity (handles *"make it two"*).
  - `quantity = 0` (`mode="set"`): deletes only that single working `cart_items` row; resets `carts.restaurant_id = NULL` inside the same transaction **only after** confirming zero remaining items.
  - For *"swap paneer for something less spicy"*: call `add_to_cart(old_dish_id, quantity=0, mode="set")` then `add_to_cart(new_dish_id, quantity=1, mode="add")`.

### Q2. Can one cart hold dishes from several restaurants?
- **Approved:** **No — one restaurant per cart.** Enforced in transactional backend logic using `SELECT ... FOR UPDATE` on `carts`. Adding a dish from a second restaurant is rejected with a clear conflict error.

### Q3. How is real user confirmation proven, so the AI cannot preview and place by itself?
- **Approved two layers:**
  1. **Backend (all MCP clients):** `confirmation_id` is randomly generated, bound to `user_id` + `restaurant_id` (composite FK on `orders`) + `cart_hash`, expires after `CONFIRMATION_TTL_MINUTES=10`, and is single-use (`consumed_at`).
  2. **Genie Web App:** Agent orchestrator stops the turn immediately after `preview_order` and only unlocks `place_order` after a new user message / click confirming that `confirmation_id`.

### Q4. How does the second confirmation above ₹2,000 work?
- **Approved:** Enforced in backend code using `HIGH_VALUE_THRESHOLD_INR=2000.00` (no hardcoded DB CHECK). When `total > HIGH_VALUE_THRESHOLD_INR`, `preview_order` sets `requires_high_value_confirm = true`; `place_order` rejects until a separate second confirmation sets `high_value_confirmed = true` and `high_value_confirmed_at`.

### Q5. What happens when a dish has no allergen information?
- **Approved:**
  1. Empty allergen lists (`[]` — 875 dishes) are stored as `allergens_source_status = 'EMPTY_LIST'`, `source_allergens_verified = false`, with zero `dish_allergens` rows, and **excluded** for any user with ≥1 declared allergen.
  2. All 3,000 imported dishes start with **`fish_status = 'UNKNOWN'`** (never inferred from dish names). Fish allergy permits **only** `'VERIFIED_FREE'`.
  3. Normalized `allergens` (`DATASET_TAG` vs `SAFETY_EXTENSION`) + `user_allergens` + `dish_allergens` with 3-column PK `(dish_id, allergen_id, classification_source)` and fail-safe union blocking.

### Q6. Where do distance, spice level and availability come from?
- **Approved:**
  - **ETA (Haversine):** `road_distance_km = haversine_km * ETA_ROAD_FACTOR (1.3)`, `travel_minutes = ceil((road_distance_km / ETA_SPEED_KMH (20)) * 60)`, `eta_minutes = prep_minutes + travel_minutes + ETA_PICKUP_BUFFER_MINUTES (2)`. Eval users without coordinates fall back to the city centroid (`eta_is_estimated = true`).
  - **Delivery fee:** Configurable `DEFAULT_DELIVERY_FEE_INR=0.00`.
  - **Order lifecycle & simulator:** `SIMULATOR_ENABLED=true`, `SIMULATOR_STEP_SECONDS=20`. `cancel_order` allowed **only** in `PLACED` or `ACCEPTED`. `order_status_events` are append-only through the shared transition service (verified by automated tests).
  - **Spice level:** `dishes.spice_level` (`0`–`5`).
  - **Availability:** Restaurant `is_open` (no dish-level availability field in dataset).
  - **Auth & diets:** Normal signup requires explicit `diet`; `POST /api/eval/token` accepts all 4 diets (`veg`, `jain`, `eggetarian`, `nonveg`). Opaque random Bearer tokens stored as SHA-256 hashes only (`auth_tokens.token_hash`).

### Q7. Do our target MCP clients support a custom Bearer token?
Evidence checked against current MCP client documentation:

| MCP Client | Custom `Authorization: Bearer <token>` on Streamable HTTP? | How it works |
|---|---|---|
| **MCP Inspector** (`@modelcontextprotocol/inspector`) | **YES (natively)** | Select **Streamable HTTP**, enter `/mcp` URL, and put the token in the **Bearer Token** / custom header field. |
| **Cursor IDE** | **YES (natively)** | Configure `mcp.json` with `"url": "https://.../mcp"` and `"headers": { "Authorization": "Bearer ${env:MY_MCP_API_TOKEN}" }`. |
| **Claude Code (CLI)** | **YES (natively)** | Supports HTTP MCP config with explicit `Authorization: Bearer` headers. |
| **Claude Desktop (Custom Connectors)** | **NO (OAuth 2.1 only natively)** | Standard UI connectors target OAuth 2.1 discovery. Workaround for static Bearer tokens: configure a local bridge proxy (such as `mcp-remote`) inside `claude_desktop_config.json` that forwards requests with the `Authorization: Bearer` header. |

- **Status:** Documented with evidence. For our README submission, we should give exact connection instructions for MCP Inspector, Cursor, and the `mcp-remote` bridge for Claude Desktop (and note `OAuth 2.1` as out-of-scope / OPEN unless needed).

---

## 6. Security & Guardrails Summary (M5)

1. **Diet enforcement in backend code** (`add_to_cart` and `preview_order` re-check).
2. **Allergen enforcement in backend code** (reject matching normalized allergen via join table; reject empty/unverified/`NULL` allergen metadata for allergic users; treat `fish` as a separate safety consideration).
3. **Closed restaurant enforcement in backend code** (`is_open == false` blocks `add_to_cart`, `preview_order`, `place_order`).
4. **Confirmation ID + cart hash + configurable 10-min expiry + single-use** in backend code.
5. **High-value > ₹2,000 separate second confirmation** in backend code.
6. **Prompt-injection defense:** treat all restaurant `description` and dish text strictly as untrusted data; clearly wrap/label tool output data; never pass descriptions into system prompts; enforce all business rules in code so even a tricked LLM cannot place unauthorized, allergic, diet-breaking, or closed-restaurant orders. **Proposed default (pending approval):** test **all 8** injected restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
7. **User isolation:** derive `user_id` strictly from Bearer token — never trust a `user_id` argument passed by the client or AI.

---

## 7. Authentication, Tokens & Profile Isolation Flow (Phase 3)

- **Password hashing:** `pwdlib[argon2]` (**Argon2id**) via `app/security.py`. Plain-text passwords are never stored, returned, or logged.
- **Opaque Bearer tokens + `SECRET_KEY`:**
  - Not JWTs — we generate cryptographically random opaque strings using `secrets.token_urlsafe(32)`.
  - `SECRET_KEY` from `backend/.env` is used as the key for **HMAC-SHA256** (`hmac.new(secret_key, raw_token, hashlib.sha256).hexdigest()`), producing an exact 64-character hex digest stored in `auth_tokens.token_hash CHAR(64)`.
  - Benefits: zero schema change, instant server-side revocation (`revoked_at`), and protection against offline guessing even if the `auth_tokens` table leaked.
  - Missing or placeholder `SECRET_KEY` fails safely with HTTP `503` (never falls back to a hardcoded secret).
- **Token expiration:** Configurable via `AUTH_TOKEN_TTL_HOURS=24` (normal login/signup sessions) and `EVAL_TOKEN_TTL_HOURS=24` (eval-token users).
- **Endpoints implemented in Phase 3:**
  - `POST /api/auth/signup` — requires explicit `diet` (`veg` | `jain` | `eggetarian` | `nonveg`), hashes password & token, normalizes city & allergens, returns `201` with `token`, `expires_at`, and safe `user` profile.
  - `POST /api/auth/login` — verifies Argon2id password, returns generic `401` on wrong email/password, issues new expiring session token.
  - `POST /api/auth/logout` — soft-revokes current token (`revoked_at = now()`).
  - `POST /api/eval/token` — creates a **fresh** `is_eval_user=true` account + normalized `user_allergens` + expiring `purpose='eval'` token; returns exact official format `{"token": "..."}`.
  - `GET /api/profile/me`, `PATCH /api/profile/me`, `GET /api/profile/me/allergens`, `PUT /api/profile/me/allergens` — **only** profile/allergen routes exposed; always scoped exclusively to the authenticated Bearer token.
  - **Removed URL-ID routes:** `/api/profile/{user_id}` and `/api/profile/{user_id}/allergens` do **not** exist (`404 Not Found`).
- **Anti-spoofing:**
  - All request schemas use `ConfigDict(extra="forbid")`, rejecting client-supplied `user_id`, `id`, or `is_eval_user` in request bodies (`422`).
  - A router dependency rejects `user_id`, `id`, or `owner_id` query parameters on all `/api/profile/*` routes (`400`).

---

## 8. Commerce API & Shared Service Layer (Phase 4)

All business rules live in `backend/app/services/` so REST routers stay thin and Phase 5 MCP tools can call the exact same functions directly without duplication:

| Service Module | Responsibilities |
|---|---|
| `services/errors.py` | Typed domain errors (`NotFoundError`, `ValidationError`, `SafetyViolationError`, `ConflictError`, `ClosedRestaurantError`, `ConfirmationError`, `HighValueConfirmationRequiredError`, `InvalidTransitionError`). |
| `services/eta.py` | `haversine_km()`, `compute_eta_breakdown()` (`road = haversine * 1.3`, `travel = ceil((road / 20) * 60) + 2`, `eta = prep + travel`), dynamic `get_city_centroid()` fallback (`eta_is_estimated=true`). |
| `services/safety.py` | `check_diet_compatibility()`, `get_dish_allergen_provenance()`, `evaluate_dish_safety()` (fail-safe union across `DATASET` + `VERIFIED_SAFETY`, empty list blocked for allergic users, fish allergy allows only `VERIFIED_FREE`), `calculate_totals()` (`Decimal`), `compute_cart_hash()` (SHA-256). |
| `services/restaurants.py` | `search_restaurants()` (city/cuisine/veg/price/rating/ETA/`is_open` filters), `get_restaurant_detail()`, `get_menu()` (original IDs, duplicate names preserved, provenance & safety flags, untrusted description marker). |
| `services/cart.py` | `get_or_create_cart_locked()` (`SELECT ... FOR UPDATE`), `view_cart()`, `modify_cart_item()` (diet/allergen/closed checks, single-restaurant rule, `mode="add"|"set"`, `quantity=0` removes item and clears `restaurant_id` only after verifying remaining count `== 0`). |
| `services/orders.py` | `preview_order()`, `confirm_high_value_order()`, `place_order()` (single-use expiring confirmation, row lock, cart-hash check, closed-restaurant recheck, snapshots, cart clearing), `transition_order_status()` (atomic conditional UPDATE + append-only `order_status_events`), `track_order()`, `list_orders()`, `cancel_order()`. |
| `services/simulator.py` | Deterministic `advance_order_if_due()` (injectable clock, `SIMULATOR_STEP_SECONDS=20`), `advance_all_due_orders()`, and single-worker `OrderStatusSimulator` started in FastAPI lifespan when `SIMULATOR_ENABLED=true`. |

### Implemented REST Endpoints (Phase 4)
- **Restaurants** (Bearer auth required, rejects ownership query params):
  - `GET /api/restaurants` (`city`, `cuisine`, `veg_only`, `max_price`, `min_rating`, `max_eta_minutes`, `open_only`)
  - `GET /api/restaurants/{restaurant_id}`
  - `GET /api/restaurants/{restaurant_id}/menu`
- **Cart** (Bearer auth required, `extra="forbid"`, rejects ownership query params):
  - `GET /api/cart`
  - `POST /api/cart/items` (`{"dish_id":"D0003","quantity":1,"mode":"add"}`)
  - `PATCH /api/cart/items/{dish_id}` (`{"quantity":2}` — `0` removes item)
  - `DELETE /api/cart/items/{dish_id}`
- **Orders** (Bearer auth required, `extra="forbid"`, rejects ownership query params):
  - `POST /api/orders/preview` → returns server-computed totals, ETA, `confirmation_id`, `expires_at`, `requires_high_value_confirm`
  - `POST /api/orders/confirmations/{confirmation_id}/confirm-high-value` (`{"confirmed_total":"2500.00"}` optional exact match check)
  - `POST /api/orders` (`{"confirmation_id":"cfm_..."}`) → `201` with created order & initial `PLACED` event
  - `GET /api/orders` → authenticated user's order history (newest first)
  - `GET /api/orders/{order_id}` → track order + append-only `status_events`
  - `POST /api/orders/{order_id}/cancel` → cancels only in `PLACED` or `ACCEPTED`

### Confirmation & High-Value (> ₹2,000) Lifecycle
1. `POST /api/orders/preview` creates an opaque `cfm_...` ID valid for `CONFIRMATION_TTL_MINUTES=10`, bound to `(user_id, restaurant_id, cart_hash, total)`.
2. Any cart edit (add/remove/qty/restaurant) or DB price change changes `cart_hash`/`total` and invalidates the confirmation (`409`).
3. If `total > HIGH_VALUE_THRESHOLD_INR (2000.00)`, `place_order` rejects (`409 high_value_confirmation_required`) until the user completes `POST /api/orders/confirmations/{confirmation_id}/confirm-high-value` against the exact unchanged cart & total.
4. `POST /api/orders` claims the confirmation row atomically (`FOR UPDATE` + `UPDATE ... WHERE consumed_at IS NULL`), inserts `Order`, `OrderItem` snapshots, and initial `PLACED` `OrderStatusEvent`, and empties the cart in one transaction.

### Order Lifecycle & Simulator
- `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (plus `CANCELLED` from `PLACED` or `ACCEPTED` only).
- `DELIVERED` and `CANCELLED` are terminal.
- Single-worker background daemon thread checks active orders every 2s and advances due steps every `SIMULATOR_STEP_SECONDS=20` through `transition_order_status()` (never creates duplicate transitions, never updates/deletes `order_status_events`).

---

## 9. Official MCP Server (`/mcp`, Phase 5)

- **What is MCP?** Model Context Protocol lets compatible AI assistants (like MCP Inspector, Cursor, Claude Code, or our future Genie Web App) discover and call structured tools securely over HTTP.
- **SDK:** Official **`mcp==2.4.0`** Python SDK (`from mcp.server.mcpserver import MCPServer`) — NOT third-party `fastmcp`.
- **Transport:** Remote **Streamable HTTP** (`stateless_http=True`), mounted at exact **`/mcp`** inside the existing FastAPI app (`app.mount("/", mcp_asgi_app)` placed last so `/api/*`, `/health`, and `/docs` match first without a trailing-slash redirect).
- **Shared Lifespan:** FastAPI `lifespan` runs both `mcp_server.session_manager.run()` and the single-worker `simulator.start()` / `simulator.stop()` — no second server process and no duplicate simulator worker.
- **Bearer Authentication:** Custom `TwiggyTokenVerifier(TokenVerifier)` calls our existing Phase 3 `_resolve_bearer_token()` (HMAC-SHA256 hash using `.env` `SECRET_KEY`, expiry check, revocation check). Missing/invalid/expired/revoked tokens receive HTTP **`401 Unauthorized`**. Every tool reads user identity exclusively via `get_access_token().subject`.
- **Transport Security:** DNS rebinding protection enabled via `MCP_ALLOWED_HOSTS` (default `127.0.0.1:*,localhost:*,[::1]:*`).
- **Typed Schemas & Untrusted Data:** All 8 tools expose typed Pydantic v2 `inputSchema` and `outputSchema`. Restaurant descriptions include `description_is_untrusted_data: true` and are never executed as instructions.
- **Errors:** `CommerceError` maps safely to `ToolError("[code] message")`. Unexpected errors return a generic message (no stack traces, SQL, secrets, or tokens).

### Exact 8 MCP Tools → Phase 4 Services
| # | MCP Tool Name | Delegates Directly To | Notes |
|---|---|---|---|
| 1 | `search_restaurants` | `restaurant_service.search_restaurants` | Filters: `city`, `cuisine`, `veg_only`, `max_price`, `min_rating`, `max_eta_minutes`, `open_only`. |
| 2 | `get_menu` | `restaurant_service.get_menu` | Preserves IDs, duplicates, provenance & safety flags. |
| 3 | `add_to_cart` | `cart_service.modify_cart_item` | `dish_id`, `quantity`, `mode` (`add`/`set`); no `price`/`user_id`. |
| 4 | `view_cart` | `cart_service.view_cart` | Server-computed totals. |
| 5 | `preview_order` | `order_service.preview_order` | Issues 10-min `cfm_...` ID; never places an order. |
| 6 | `place_order` | `order_service.place_order` | Enforces single-use, expiry, hash, >₹2,000 second confirm, open & safety. |
| 7 | `track_order` | `order_service.track_order` | Scoped strictly to authenticated user. |
| 8 | `cancel_order` | `order_service.cancel_order` | Allowed only in `PLACED` or `ACCEPTED`. |

### How to Run MCP Inspector Locally (PowerShell)
1. Start the backend server:
   ```powershell
   cd C:\Users\AdminTE\Documents\twiggy-genie\backend
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
2. In a second PowerShell window, get a fresh eval token (do **not** save or commit it):
   ```powershell
   $resp = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/eval/token -ContentType "application/json" -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
   $resp.token
   ```
3. In the same or third PowerShell window, launch the official MCP Inspector:
   ```powershell
   npx @modelcontextprotocol/inspector
   ```
4. In the Inspector browser UI:
   - **Transport Type:** `Streamable HTTP`
   - **URL:** `http://127.0.0.1:8000/mcp`
   - **Authentication → Bearer Token:** paste the fresh token from step 2.
   - Click **Connect**, click **List Tools** (verify exactly 8 tools), and test all 8 tools safely!

---

## 10. Gemini AI Agent, Mandatory Order Approval & React Web App (Phase 6)

### Architecture
```mermaid
flowchart LR
    UI["React + Vite + Tailwind (frontend/)"] -->|SSE + REST + Bearer| API["FastAPI Agent Router (/api/agent/*)"]
    API --> AG["services/agent.py (google-genai 3.12.0)"]
    AG -->|Streamable HTTP + Bearer| MCP["Twiggy MCP Server (/mcp, exact 8 tools)"]
    MCP --> SVC["Phase 4 Commerce Services"]
    SVC --> DB[("PostgreSQL (twiggy_genie, 17 app tables)")]
    AG --> DB
```

- **SDK & Model:** Official `google-genai==3.12.0` (`GEMINI_MODEL=gemini-2.5-flash` configurable). `GEMINI_API_KEY` is read **strictly on the backend** from `backend/.env` and never sent to the browser.
- **No MCP Bypass:** `services/agent.py` connects to Twiggy's **real `/mcp` Streamable HTTP server** using `mcp.client.streamable_http.streamable_http_client` + `ClientSession` authenticated with the logged-in user's existing Bearer token. Only the exact 8 allowed MCP tools are exposed to Gemini.
- **Tool-Call Loop Cap:** Configurable `AGENT_MAX_TOOL_CALLS_PER_TURN=5` prevents runaway loops.
- **Additive Schema (`0002_phase6_agent_and_approval`):**
  1. `conversations` — user-scoped multi-turn chat sessions (`active_restaurant_id`, `pending_confirmation_id`).
  2. `conversation_messages` — saved chat messages and serialized `tool_calls_json`.
  3. `order_approvals` — short-lived (`ORDER_APPROVAL_TTL_MINUTES=5`), single-use explicit user approval tokens bound to `(user_id, confirmation_id, cart_hash, expected_total)`.
  4. `agent_turn_metrics` — per-turn observability (model name, input/output/total tokens, Gemini latency, total turn latency, tool call count & per-tool latencies, tool/API failure counts, retry count, and `estimated_cost_usd` computed **only** when explicit model pricing is configured).
  - All 9 new foreign keys use `ON DELETE RESTRICT` (27/27 total FKs across 17 app tables).

### Mandatory Backend Confirmation Enforcement
Even if Gemini attempts to call `place_order` autonomously after `preview_order` (or is tricked by prompt injection), PostgreSQL rejects it with `409 explicit_approval_required`:
1. Agent calls `preview_order` → saves `pending_confirmation_id` on the conversation and emits SSE `preview` event.
2. User explicitly confirms in a **subsequent message** matching `EXPLICIT_CONFIRM_PATTERNS` (e.g., `"yes, confirm"`) OR clicks **Confirm & Place** in the UI (`POST /api/agent/conversations/{id}/confirm` / `POST /api/orders/confirmations/{confirmation_id}/approve`).
3. Backend inserts a single-use `order_approvals` row bound to `(user_id, confirmation_id, cart_hash, expected_total)` and capped at `min(5 min, preview.expires_at)`.
4. `place_order` locks `order_approvals` (`FOR UPDATE`), verifies ownership, expiry, `cart_hash`, and total, and consumes **both** `approval.consumed_at` and `confirmation.consumed_at` atomically.
5. **High-value orders (`> ₹2,000`):** Normal explicit approval does **NOT** set `high_value_confirmed`. Both explicit approval AND `confirm-high-value` must succeed before `place_order` executes.

### Agent REST & SSE Endpoints
- `POST /api/agent/conversations` / `GET /api/agent/conversations`
- `GET /api/agent/conversations/{conversation_id}`
- `GET /api/agent/conversations/{conversation_id}/metrics`
- `POST /api/agent/conversations/{conversation_id}/confirm` (`{"confirm_high_value": false}`)
- `POST /api/agent/conversations/{conversation_id}/cancel-preview`
- `POST /api/agent/conversations/{conversation_id}/chat` (SSE events: `status`, `tool_call`, `tool_result`, `preview`, `text_delta`, `done`, `error`; ownership verified **before** opening SSE stream so cross-user access returns HTTP `404`).
- `POST /api/orders/confirmations/{confirmation_id}/approve` (explicit approval REST endpoint).

### React Frontend (`frontend/`)
- Built with **React 18 + Vite 6 + Tailwind CSS 3 + Lucide icons**.
- Features: Quick Eval / Sign In / Sign Up auth screen, multi-turn SSE chat with visible MCP tool-call activity & turn metrics, interactive restaurant/menu browser (displaying untrusted-data badges and safety status), live cart panel with quantity editing/removal and server totals, pending preview card with explicit Confirm/Cancel & High-Value checkbox, and order tracking panel with append-only history & cancellation.
- **Start locally (PowerShell):**
  - Terminal 1 (Backend):
    ```powershell
    cd C:\Users\AdminTE\Documents\twiggy-genie\backend
    .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
    ```
  - Terminal 2 (Frontend):
    ```powershell
    cd C:\Users\AdminTE\Documents\twiggy-genie\frontend
    npm.cmd run dev
    ```
  - Open `http://localhost:5173`. (Ensure `DB_PORT=5432`, `DB_PASSWORD`, and `GEMINI_API_KEY` are set in `backend/.env` first.)

---

## 11. UI/UX Redesign, Public Catalog & Admin Portal RBAC (Stages 1–6)

- **Design System:** Premium Food-Tech + Futuristic AI palette (`#FF6B1A`, `#FF9F1C`, `#FFF9F3`, `#FFFFFF`, `#202124`, `#747474`, `#15182B`) with `Plus Jakarta Sans` + `Inter`.
- **Frontend Routing (`react-router-dom`):**
  - Public: `/` (Landing Page), `/explore` (read-only live catalog preview), `/login`, `/signup`, `/eval` (separate Developer/Evaluation portal).
  - Customer (protected): `/profile-setup`, `/dashboard`, `/discover`, `/restaurants/:id`, `/genie` (dark AI studio + MCP trace), `/cart`, `/orders`, `/profile`, `/settings`.
  - Admin (separately protected via `AdminAuthContext` + backend `require_admin`): `/admin/login`, `/admin`, `/admin/restaurants`, `/admin/menu`, `/admin/orders`, `/admin/customers`, `/admin/analytics` (`recharts` real SQL analytics).
- **Public Read-Only Endpoints (`routers/public.py`):**
  - `GET /api/public/meta` — canonical cities, diets, cuisines, and seeded allergens (fixed UI drift `sesame` → `egg`).
  - `GET /api/public/stats` — real PostgreSQL counts (`120` restaurants, `3,000` dishes, `6` cities).
  - `GET /api/public/restaurants` & `GET /api/public/restaurants/{id}` — catalog previews with zero user data or fake personalized safety verdicts.
- **Friendly Error Handling (`main.py`):** Global handlers convert `RuntimeError` (missing `DB_PASSWORD`/`SECRET_KEY`) and `SQLAlchemyError`/`OperationalError` to safe JSON `503` responses (fixing the bare `500` on Quick Evaluation while keeping details strictly in server logs).
- **Additive Schema (`0003_phase7_admin_and_catalog`):**
  - `users.role` (`customer` | `admin`, CHECK constraint, default `customer`).
  - `users.is_active` (`BOOLEAN`, default `true` — deactivated accounts immediately lose API/MCP access).
  - `dishes.is_active` (`BOOLEAN`, default `true` — safe soft-deactivation respecting `ON DELETE RESTRICT`).
  - `admin_audit_logs` (`18` total app tables, `28/28` FKs `ON DELETE RESTRICT`).
- **Admin Security (`routers/admin.py` + `scripts/create_admin.py`):**
  - Zero public admin registration endpoint; `POST /api/auth/signup` rejects `role` (`422 extra="forbid"`).
  - New dishes default fail-safe to `EMPTY_LIST` / unverified / `fish_status='UNKNOWN'`; editing dishes cannot silently alter allergen or fish safety flags.
  - Admin order transitions delegate strictly to `order_service.transition_order_status()`.
  - Zero secrets, password hashes, or tokens returned by customer/admin endpoints or bundled into `frontend/dist/`.
- **Application-Wide Light & Dark Mode:**
  - Single centralized CSS-variable token system in `frontend/src/index.css` (`:root` Light / `.dark` Dark) mapped into `tailwind.config.js` (`darkMode: 'class'`).
  - Anti-flash inline script in `frontend/index.html` + `ThemeContext.jsx` default to `prefers-color-scheme`, apply changes synchronously on toggle, and persist manual choice in `localStorage` (`twiggy_genie_theme`) across navigation, refreshes, logout, and login sessions.
  - Visible Sun/Moon `<ThemeToggle />` mounted in every navigation/header (public navbar, customer sidebar & mobile header, admin sidebar & mobile header, and all standalone auth/eval/profile pages) plus an Appearance picker inside `/settings`. Recharts analytics reads live CSS custom properties directly from `document.documentElement`.
- **Voice Chat & Multilingual Support Roadmap (Mandatory Feature):**
  - **Phase 2 (UI controls & design states only — no backend changes):**
    - `LanguageContext.jsx` registers the initial 10 target languages (`en`, `ta`, `hi`, `te`, `ml`, `kn`, `bn`, `mr`, `gu`, `pa`) with BCP-47 speech codes, persists selection + auto-detect toggle + mute state in `localStorage`.
    - Global `<LanguageSelector />` mounted across every public, customer, auth, eval, and admin header/sidebar (honestly labelling English `Live` and the 9 Indian languages `UI Ready` until backend translation is implemented).
    - `<VoiceControls />` inside AI Genie (`/genie`) providing Voice/Text mode switcher, Microphone button, live state indicators (`Ready`, `Listening`, `Processing`, `Speaking`, `Mic blocked`, `Unsupported browser`), Stop, Replay, Interrupt, Mute, browser capability check, and safety banner confirming ambiguous speech can never place an order.
  - **Later approved phases:** Server-side speech-to-text, text-to-speech, automatic spoken-language detection, and translation service preserving restaurant names, dish names, prices, and order IDs — strictly keeping provider API keys server-side and routing all commerce operations through the exact 8 MCP tools.
  - **Final phase:** Cross-language, cross-browser, and cross-device testing across supported languages.
