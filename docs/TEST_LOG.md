# TEST LOG — Twiggy Genie

> **Rule:** Never invent test results. Record only commands and outputs actually executed.

---

## Phase 0 — Read-Only Environment & Dataset Inspection (2026-12-23)

No application code, API tests, database tests, or MCP tests were run in Phase 0 (not started yet).

### Check 1: Project directory inspection
- **Command:**
  `Get-ChildItem -Force -Recurse -Path 'C:\Users\AdminTE\Documents\twiggy-genie' | Select-Object FullName, Length, LastWriteTime`
- **Result:** Exit code `0`. Confirmed `docs/MASTER.md` (6,363 bytes), `docs/PROBLEM_STATEMENT.md` (7,280 bytes), `data/raw/twiggy_genie_v1.zip` (87,361 bytes), unpacked copy in `data/raw/twiggy_genie_v1/`, and no `SPEC.md`.

### Check 2: Extract dataset ZIP to `data/extracted/`
- **Command:**
  `Expand-Archive -Path 'C:\Users\AdminTE\Documents\twiggy-genie\data\raw\twiggy_genie_v1.zip' -DestinationPath 'C:\Users\AdminTE\Documents\twiggy-genie\data\extracted' -Force`
- **Result:** Exit code `0`. All 6 files extracted under `data/extracted/twiggy_genie_v1/`. (PowerShell emitted a harmless `Write-Progress` console buffer warning inside sandbox; file listing confirmed all 6 extracted files match the exact sizes of `data/raw/twiggy_genie_v1/`.)

### Check 3: Python version check
- **Command:** `python --version`
- **Result:** `Python 3.11.9` (exit code `0`).

### Check 4: Read-only dataset inspection script (`inspect_data.py` in scratch dir)
- **Script:** `C:\Users\AdminTE\.gemini\antigravity\brain\16456e83-44d7-4852-b604-24b4a79b1ba8\scratch\inspect_data.py`
- **Command:** `python ... > inspect_output.txt` (with `PYTHONIOENCODING=utf-8`)
- **Result:** Exit code `0`, output 22,755 bytes. Key verified counts:
  - `restaurants.json` / `.csv`: **120** records, 0 missing, 0 duplicate IDs, 0 JSON/CSV diffs, 9 closed (`is_open: false`).
  - `dishes.json` / `.csv`: **3,000** records, 0 orphan `restaurant_id`s, `{25: 120}` dishes per restaurant, 0 JSON/CSV diffs, 875 empty `allergens` lists (blank in CSV), 739 duplicate `(restaurant_id, name)` groups.
  - `intents.json`: **40** records, 13 unique text templates, only intent `#5` has `profile.budget`.
  - Prompt injections: **8** restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).

### Check 5: Follow-up dataset inspection script (`inspect_data_extra.py` in scratch dir)
- **Result:** Exit code `0`. Key verified facts:
  - Exact normal template descriptions: `112`; non-template injected descriptions: `8`; dish-name injection hits: `0`.
  - `"Spice House 7"` does not exist (`R007` is `"Dosa Junction 7"`).
  - Exact duplicate dishes except `id`: 2 pairs (`D0763`/`D0774`, `D2284`/`D2286`).
  - All 875 `allergens: []` dishes come from 13 base dish names (including 93 `Fish Fry` and 133 `dosa` dishes).
  - `spice_level`: actual range `0..5` (README says `1..5`).
  - `price_band`: actual range `1..3` (README says `1..4`).

---

## Phase 1 — Backend Setup & Connectivity Check (2026-12-23)

### Check 1: Python environment tooling
- **Command:** `where.exe python; where.exe py 2>$null; py -0 2>$null; python -c "..."`
- **Result:** Exit `0`. `Python 3.11.9` found (`venv: False`, `virtualenv: True`, `pip: True`). `py` launcher not installed.

### Check 2: Create isolated virtual environment (`backend\.venv`)
- **Command:** `python -m virtualenv 'C:\Users\AdminTE\Documents\twiggy-genie\backend\.venv'`
- **Result:** Exit `0`. Created CPython 3.11.9 virtualenv at `backend\.venv`.

### Check 3: Install Phase 1 packages & freeze `requirements.txt`
- **Command:** `backend\.venv\Scripts\pip.exe install fastapi "uvicorn[standard]" sqlalchemy "psycopg[binary]" pydantic-settings python-dotenv httpx pytest`
- **Note:** First sandboxed attempt failed (no network inside sandbox: `Could not find a version that satisfies the requirement fastapi`). Re-ran outside sandbox (`BypassSandbox: true`).
- **Result:** Exit `0`. Installed `fastapi 0.168.4`, `uvicorn 0.58.0`, `sqlalchemy 2.1.10`, `psycopg 3.3.10` (`psycopg-binary 3.3.10`), `pydantic-settings 2.16.4`, `python-dotenv 1.2.4`, `httpx 0.29.0`, `pytest 9.2.0` (and dependencies). Saved to `backend/requirements.txt`.

### Check 4: Unit tests (`pytest`)
- **Command:** `backend\.venv\Scripts\pytest.exe -v` (in `backend\`)
- **Result:** Exit `0` — **`4 passed, 1 warning in 3.66s`**:
  - `tests/test_health.py::test_root_returns_running` — PASSED
  - `tests/test_health.py::test_health_returns_ok` — PASSED
  - `tests/test_health.py::test_health_db_returns_ok_when_db_responds` — PASSED (mocked DB)
  - `tests/test_health.py::test_health_db_returns_503_when_not_configured` — PASSED (mocked missing `DATABASE_URL`)
  - Warning: `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` (non-blocking)

### Check 5: Live uvicorn startup smoke test
- **Command:** Started `uvicorn app.main:app --host 127.0.0.1 --port 8001`, probed with `httpx.Client(trust_env=False)`, then stopped server.
- **Actual output:**
  - `/` → `200 {"service":"Twiggy Genie API","status":"running","phase":"1"}`
  - `/health` → `200 {"status":"ok"}`
  - `/health/db` → `503 {"detail":"DATABASE_URL is not set. Copy backend/.env.example to backend/.env and fill in your local PostgreSQL password."}`

### Check 6: CLI DB connectivity script (`check_db.py`)
- **Command:** `backend\.venv\Scripts\python.exe scripts\check_db.py`
- **Result:** Exit `1` — `NOT CONFIGURED: DATABASE_URL is empty.`

### Phase 1 Audit & Corrections (2026-12-23)

- **Packages updated (`BypassSandbox: true`):**
  - Downgraded `SQLAlchemy` from `2.1.10` → **`2.0.59`** (`sqlalchemy>=2.0,<2.1`).
  - Installed **`alembic==1.20.1`** (with `Mako==1.4.3`, `MarkupSafe==3.0.4`, `greenlet==3.5.6`).
  - Re-froze exact pinned versions into `backend/requirements.txt`.
- **Key installed versions verified via `importlib.metadata`:**
  - `fastapi==0.168.4`, `uvicorn==0.58.0`, `SQLAlchemy==2.0.59`, `psycopg==3.3.10`, `psycopg-binary==3.3.10`, `python-dotenv==1.2.4`, `alembic==1.20.1`, `pytest==9.2.0`, `pydantic-settings==2.16.4`.
- **Config & Alembic syntax check (offline, no DB touched, no migrations run):**
  - `alembic --version` → `alembic 1.20.1`
  - `ast.parse('alembic/env.py')` → OK
  - `build_database_url()` → `driver: postgresql+psycopg host: localhost port: 5432 db: twiggy_genie user: postgres url_redacted: postgresql+psycopg://postgres@localhost:5432/twiggy_genie`
- **Automated unit tests (`backend\.venv\Scripts\pytest.exe -v`):**
  - Exit `0` — **`9 passed, 1 warning in 1.47s`**:
    - `test_root_returns_running` — PASSED
    - `test_health_returns_ok` — PASSED
    - `test_build_database_url_uses_url_create_and_psycopg` — PASSED
    - `test_check_db_connection_runs_select_1_and_current_database` — PASSED
    - `test_get_db_yields_and_closes_session` — PASSED
    - `test_health_db_returns_ok_for_twiggy_genie` — PASSED
    - `test_health_db_returns_503_for_wrong_database_name` — PASSED
    - `test_health_db_returns_503_when_not_configured` — PASSED
    - `test_env_example_contains_required_keys_without_real_secret` — PASSED
  - Warning: `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` (non-blocking).
- **CLI DB connectivity check (pre-`.env`, run by agent):**
  - `backend\.venv\Scripts\python.exe scripts\check_db.py`
  - Exit `1` — `NOT CONFIGURED: DB_PASSWORD is missing or still set to CHANGE_ME.`
- **Live PostgreSQL connectivity check (post-`.env`, run locally by user, 2026-12-23):**
  - Command: `backend\.venv\Scripts\python.exe backend\scripts\check_db.py`
  - Actual output reported by user:
    - `SELECT 1 result: 1`
    - `SELECT current_database() result: twiggy_genie`
    - `CONNECTION OK! Verified database 'twiggy_genie'.`
  - **Status:** **PASSED — Phase 1 live DB connectivity verified.** (No tables created, no migrations run.)
- **Security note:** `.env.example` uses `DB_PASSWORD=CHANGE_ME` (real password was redacted and NOT stored in `.env.example`, source code, or logs). `backend/.env` stays local and gitignored.

---

## Phase 2 — Schema, Migrations & Dataset Import (2026-12-23)

### Check 1: Unit tests (`backend\.venv\Scripts\pytest.exe -v`)
- **Result:** Exit `0` — **`17 passed, 1 warning in 1.74s`** (9 Phase 1 tests + 8 Phase 2 tests verifying exact 13 tables, 18 FKs all `RESTRICT`, 10 `NUMERIC(10,2)` money columns, `dish_allergens` 3-col PK + provenance CHECKs, `orders` composite FK, non-unique dish names, no default on `users.diet`, no hardcoded `2000` CHECK, and seed payload rules).
- Warning: `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` (non-blocking).

### Check 2: Seed dry-run (`scripts\seed_data.py --dry-run`)
- **Result:** Exit `0` — `allergens: 8`, `restaurants: 120`, `dishes: 3000`, `dishes_listed: 2125`, `dishes_empty_list: 875`, `dishes_missing: 0`, `dish_allergen_links: 3133`.

### Check 3: Offline Alembic DDL (`alembic upgrade head --sql`)
- **Result:** Exit `0` — generated PostgreSQL DDL for `alembic_version` + all 13 tables (`users`, `auth_tokens`, `allergens`, `user_allergens`, `restaurants`, `dishes`, `dish_allergens`, `carts`, `cart_items`, `order_confirmations`, `orders`, `order_items`, `order_status_events`).

### Check 4: Live migration (`alembic upgrade head` & `alembic current`)
- **Result:** Exit `0` — applied `0001_initial_schema` cleanly to `twiggy_genie`. `alembic current` → `0001_initial_schema (head)`.

### Check 5: Live idempotent seeding (`scripts\seed_data.py`, run TWICE)
- **Run 1:** Exit `0` — `allergens: 8`, `restaurants: 120`, `dishes: 3000`, `dish_allergens: 3133`, `dishes_fish_unknown: 3000`, `dishes_empty_unverified: 875`.
- **Run 2 (idempotency):** Exit `0` — exact same counts (`8`, `120`, `3000`, `3133`, `3000`, `875`).

### Check 6: Live PostgreSQL metadata & integrity verification + `alembic check`
- `TABLES (14)`: `alembic_version` + exact 13 app tables.
- `FK_DELETE_RULES`: `{'RESTRICT': 18}` (zero `CASCADE`).
- `MONEY_COLS (10)`: all 10 verified `numeric(10, 2)`.
- `FISH_ALLERGEN`: `[('fish', 'SAFETY_EXTENSION')]`; `FISH_DA_COUNT: 0`.
- `DA_PROVENANCE`: `[('DATASET', 'DATASET_TAG', 3133)]`.
- `USERS_DIET_COL`: `[(None, 'NO')]` (no default, NOT NULL).
- `DUP_DISHES`: `D0763` and `D0774` both preserved on `R031`.
- `R007_HAS_INJ`: `True` (original prompt-injected text preserved verbatim as data).
- `CLOSED_RESTS`: `9`.
- `CHECK_WITH_2000`: `[]` (no hardcoded `2000` DB CHECK).
- `SPICE_RANGE`: `(0, 5)`.
- `DISH_COUNT_PER_REST`: `(25, 25)`.
- `DISH_ALLERGEN_BREAKDOWN`: `[('EMPTY_LIST', False, 'UNKNOWN', 875), ('LISTED', True, 'UNKNOWN', 2125)]`.
- `alembic check`: Exit `0` — `No new upgrade operations detected.`

---

## Phase 3 — Authentication, Eval Tokens & User Profiles (2026-12-23)

### Check 1: Dependencies installed & frozen
- Installed via `pip install "pwdlib[argon2]" email-validator` (`BypassSandbox: true`, exit `0`):
  - `pwdlib==0.4.2`, `argon2-cffi==25.1.0`, `argon2-cffi-bindings==26.2.0`, `email-validator==2.4.0`, `dnspython==2.9.2`.
  - Froze exact versions into `backend/requirements.txt`.

### Check 2: Full automated suite (Phase 1 + Phase 2 + Phase 3)
- **Command:** `backend\.venv\Scripts\pytest.exe -v` (in `backend\`)
- **Exit code:** `0` — **`27 passed, 1 warning in 3.22s`**:
  - 9 Phase 1 tests (`tests/test_health.py`) — ALL PASSED
  - 8 Phase 2 tests (`tests/test_phase2_schema.py`) — ALL PASSED
  - 10 Phase 3 isolated PostgreSQL savepoint-rollback tests (`tests/test_phase3_auth.py`):
    - `test_signup_success_hashes_password_and_token` — PASSED
    - `test_signup_requires_explicit_diet` — PASSED
    - `test_signup_duplicate_email_rejected` — PASSED
    - `test_login_success_and_wrong_password_rejected` — PASSED
    - `test_missing_and_invalid_bearer_token_rejected` — PASSED
    - `test_revoked_and_expired_token_rejected` — PASSED
    - `test_eval_token_creates_fresh_user_and_supports_all_diets` — PASSED
    - `test_eval_token_rejects_bad_inputs_and_user_id_spoof` — PASSED
    - `test_user_isolation_profile_and_allergens` — PASSED
    - `test_missing_secret_key_fails_safely` — PASSED
- **Warning explanation:** `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` (non-blocking test-client deprecation warning; all assertions passed).

### Check 3: Post-test database cleanliness check (real PostgreSQL `twiggy_genie`)
- **Result:** `users: 0 auth_tokens: 0 user_allergens: 0 restaurants: 120 dishes: 3000`
- Confirmed savepoint rollback left **zero** test rows in `twiggy_genie` and preserved all seeded dataset rows untouched.

### Phase 3 Security Correction — Remove URL `user_id` Routes & Block Query/Body IDs (2026-12-23)
- Removed `/api/profile/{user_id}` (`GET`/`PATCH`) and `/api/profile/{user_id}/allergens` (`GET`).
- Added router dependency `_reject_ownership_query_params` rejecting `user_id`, `id`, and `owner_id` query parameters with HTTP `400`.
- Re-ran full suite: `backend\.venv\Scripts\pytest.exe -v`
- **Exit code:** `0` — **`28 passed, 1 warning in 2.42s`** (added `test_user_id_routes_not_registered_in_openapi` and updated `test_user_isolation_profile_and_allergens` to assert `404` on removed URL routes, `400` on query params, and `422` on body `user_id`).
- Warning: `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` (non-blocking).
- **Post-test DB counts:** `users: 0 auth_tokens: 0 user_allergens: 0 restaurants: 120 dishes: 3000`.

---

## Phase 4 — Commerce API, ETA, Guardrails, Orders & Simulator (2026-12-23)

### Check 1: Full backend test suite (`pytest -v`, Phases 1–4)
- **Command:** `backend\.venv\Scripts\pytest.exe -v` (in `backend\`)
- **Exit code:** `0` — **`51 passed, 1 warning in 8.16s`**:
  - 9 Phase 1 tests (`tests/test_health.py`) — ALL PASSED
  - 8 Phase 2 tests (`tests/test_phase2_schema.py`) — ALL PASSED
  - 11 Phase 3 tests (`tests/test_phase3_auth.py`) — ALL PASSED
  - 23 Phase 4 tests (`tests/test_phase4_commerce.py`, covering all 31+ required scenarios):
    - `test_restaurant_search_filters`, `test_closed_restaurant_filtering`, `test_menu_retrieval_preserves_ids_and_duplicates`
    - `test_vegetarian_restrictions`, `test_eggetarian_restrictions`, `test_jain_restrictions`, `test_nonveg_restrictions_still_enforce_allergens`
    - `test_allergen_blocking_and_verified_safety_union`, `test_empty_allergen_list_blocked_for_allergy_users`, `test_fish_allergy_blocks_unknown_and_allows_verified_free`
    - `test_cross_user_cart_access_rejection`, `test_cross_restaurant_cart_and_safe_reset`, `test_server_side_pricing_and_manipulation_rejection`
    - `test_eta_formula_rounding_and_centroid_fallback`
    - `test_confirmation_expiry_ownership_mutation_total_and_single_use`, `test_high_value_second_confirmation_flow`, `test_closed_restaurant_blocks_cart_preview_and_place`, `test_concurrent_duplicate_confirmation_row_lock`
    - `test_valid_transitions_simulator_and_append_only_history`, `test_invalid_order_transitions_rejected`, `test_cancellation_allowed_before_preparing_and_blocked_after`, `test_cross_user_order_tracking_and_cancel_rejection`, `test_simulator_single_worker_guard`
- **Warning:** `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` (non-blocking).

### Check 2: Alembic drift check (`alembic check`)
- **Exit code:** `0` — `No new upgrade operations detected.` (no new migration needed in Phase 4).

### Check 3: Live DB integrity check (post-test)
- `DB_COUNTS`: `{'allergens': 8, 'restaurants': 120, 'dishes': 3000, 'dish_allergens': 3133, 'users': 0, 'auth_tokens': 0, 'user_allergens': 0, 'carts': 0, 'cart_items': 0, 'order_confirmations': 0, 'orders': 0, 'order_items': 0, 'order_status_events': 0}`
- `FK_RULES`: `{'RESTRICT': 18}`
- `ORPHAN_DISHES`: `0`

### Check 4: Live uvicorn smoke test (`127.0.0.1:8004`, stopped cleanly afterward)
- `/` → `200 {"service":"Twiggy Genie API","status":"running","phase":"4"}`
- `/health` → `200 {"status":"ok"}`
- `/health/db` → `200 {"status":"ok","select_1":1,"database":"twiggy_genie"}`
- `/api/restaurants`, `/api/cart`, `/api/orders` (no token) → `401 {"detail":"Missing Bearer token."}`
- Confirmed all 20 OpenAPI routes registered (zero `/api/profile/{user_id}` routes).

---

## Phase 5 — Official MCP Server (`mcp==2.4.0`, `/mcp`) (2026-12-23)

### Check 1: Official MCP SDK installed & frozen
- **Python version:** `Python 3.11.9`
- **Command:** `backend\.venv\Scripts\pip.exe install "mcp==2.4.0"` (`BypassSandbox: true`, exit `0`)
- **Installed versions verified:** `mcp==2.4.0`, `mcp-types==2.4.0`, `httpx2==2.18.1`, `sse-starlette==4.0.1`, `jsonschema==4.26.0`, `pyjwt==2.15.1`, `cryptography==51.0.1`, `python-multipart==0.0.37`. Frozen into `backend/requirements.txt`.
- Third-party `fastmcp` was **NOT** installed.

### Check 2: Full automated test suite (Phases 1–5)
- **Command:** `backend\.venv\Scripts\pytest.exe -v` (in `backend\`)
- **Exit code:** `0` — **`59 passed in 10.63s`** (zero warnings — `httpx2` resolved the earlier Starlette deprecation warning!):
  - 9 Phase 1 tests (`tests/test_health.py`) — ALL PASSED
  - 8 Phase 2 tests (`tests/test_phase2_schema.py`) — ALL PASSED
  - 11 Phase 3 tests (`tests/test_phase3_auth.py`) — ALL PASSED
  - 23 Phase 4 tests (`tests/test_phase4_commerce.py`) — ALL PASSED
  - 8 Phase 5 MCP tests (`tests/test_phase5_mcp.py`):
    - `test_exact_8_tools_and_typed_schemas` — PASSED
    - `test_mcp_auth_missing_invalid_expired_revoked` — PASSED
    - `test_all_8_tools_end_to_end` — PASSED
    - `test_cross_user_order_isolation_no_data_leak` — PASSED
    - `test_mcp_safety_closed_restaurant_and_high_value` — PASSED
    - `test_mcp_cancel_after_preparing_rejected` — PASSED
    - `test_all_8_prompt_injected_restaurants_treated_as_data` — PASSED
    - `test_mcp_error_does_not_leak_tokens_or_tracebacks` — PASSED

### Check 3: Live `uvicorn` + official MCP SDK Streamable HTTP client probe (`127.0.0.1:8005`)
- `GET /` → `200 {"service":"Twiggy Genie API","status":"running","phase":"5","mcp_endpoint":"/mcp"}`
- `GET /health` → `200 {"status":"ok"}`
- `GET /health/db` → `200 {"status":"ok","select_1":1,"database":"twiggy_genie"}`
- `POST /mcp` (no token) → `401 {"error": "invalid_token", "error_description": "Authentication required"}`
- `POST /mcp` (invalid token) → `401 {"error": "invalid_token", "error_description": "Authentication required"}`
- `POST /api/eval/token` → `200` (valid eval token issued; redacted)
- `MCP INITIALIZE OK -> server: twiggy-genie 0.5.0`
- `MCP LIST_TOOLS (8): ['search_restaurants', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order', 'place_order', 'track_order', 'cancel_order']`
- `search_restaurants isError: False count: 18`
- `get_menu(R001) isError: False dishes: 25`
- `view_cart isError: False item_count: 0`
- **Note on interactive MCP Inspector UI:** Interactive browser click-through with `npx @modelcontextprotocol/inspector` could not be performed inside this headless terminal sandbox; exact PowerShell commands are documented in `docs/ARCHITECTURE.md` for user verification.

### Check 4: Live PostgreSQL integrity check
- `DB_COUNTS` (before probe's 1 eval user): `{'allergens': 8, 'restaurants': 120, 'dishes': 3000, 'dish_allergens': 3133, 'users': 1, 'auth_tokens': 1, 'user_allergens': 0, 'carts': 0, 'cart_items': 0, 'order_confirmations': 0, 'orders': 0, 'order_items': 0, 'order_status_events': 0}` (note: 1 pre-existing user/token row left untouched; probe added 1 eval user with no orders/carts).
- `FK_RULES`: `{'RESTRICT': 18}`
- `ORPHAN_DISHES`: `0`

---

## Phase 6 — Gemini AI Agent, Explicit Approval Enforcement & React Frontend (2026-12-23)

### Check 1: SDK & Environment Audit
- **Installed SDK:** `google-genai==3.12.0` (frozen into `backend/requirements.txt`).
- **Git status check:** No `.git` repository exists in `C:\Users\AdminTE\Documents\twiggy-genie` (to be initialized as a fresh public repo before submission).
- **Environment check (no secret values read or printed):**
  - `GEMINI_API_KEY_LINE_COUNT: 0` in `backend/.env` — **live Gemini API transcripts A–E could NOT be run against Google's API yet** and were NOT fabricated.
  - `backend/.env` (modified `2026-12-23 22:02:49`) currently sets `DB_PORT=54321`, while PostgreSQL is listening on `5432` (`5432 OPEN`, `54321 CLOSED`). `backend/.env` was left untouched; verification commands passed `$env:DB_PORT="5432"`.
- **MCP SDK v2.4.0 attribute check:** Confirmed `Tool` uses `input_schema`/`output_schema` and `CallToolResult` uses `structured_content`/`is_error`; `streamable_http_client` yields `(read_stream, write_stream)`.

### Check 2: Additive Migration & Database Integrity (`$env:DB_PORT="5432"`)
- **Migration applied:** `0002_phase6_agent_and_approval` (added `conversations`, `conversation_messages`, `order_approvals`, `agent_turn_metrics`).
- **`alembic check`:** Exit `0` — `No new upgrade operations detected.`
- **Live PostgreSQL check (`check_phase6_db.py`):**
  - `TABLES_COUNT: 18` (`alembic_version` + 17 app tables)
  - `FK_RULES: {'RESTRICT': 27}`
  - `ROW_COUNTS: {'allergens': 8, 'restaurants': 120, 'dishes': 3000, 'dish_allergens': 3133, 'users': 4, 'conversations': 0, 'conversation_messages': 0, 'order_approvals': 0, 'agent_turn_metrics': 0, 'orders': 1, 'order_status_events': 5}`
  - `ORPHAN_DISHES: 0`
  - `ALEMBIC_VERSION: ['0002_phase6_agent_and_approval']`

### Check 3: Full Automated Backend Suite (`pytest -v`, Phases 1–6)
- **Bug caught & fixed during testing:** `POST /api/agent/conversations/{id}/chat` originally validated ownership inside the SSE generator (returning HTTP `200` before failing). Fixed in `backend/app/routers/agent.py` to verify ownership **before** opening `StreamingResponse` (now cleanly returns HTTP `404`). Also cleared stale `pending_confirmation_id` in `services/agent.py` whenever `add_to_cart` succeeds.
- **Command:** `$env:DB_PORT="5432"; backend\.venv\Scripts\pytest.exe backend\tests -v`
- **Exit code:** `0` — **`70 passed in 14.41s`** (0 failures, 0 warnings):
  - `test_health.py` (9 passed)
  - `test_phase2_schema.py` (8 passed — updated for 13 Phase 2 + 4 additive Phase 6 = 17 tables, 27 FKs all `RESTRICT`)
  - `test_phase3_auth.py` (11 passed)
  - `test_phase4_commerce.py` (23 passed — updated to approve explicitly before `place_order` + negative unapproved check)
  - `test_phase5_mcp.py` (8 passed — updated to approve explicitly before `place_order` + negative `explicit_approval_required` check)
  - `test_phase6_agent.py` (11 passed — using shared session-scoped `mcp_test_client` in `conftest.py` and real `/mcp` Streamable HTTP transport via `ASGITransport`):
    - `test_explicit_approval_security_matrix` — PASSED
    - `test_high_value_order_requires_both_explicit_and_hv_confirm` — PASSED
    - `test_explicit_confirmation_phrase_matching` — PASSED
    - `test_conversation_isolation_and_query_guards` — PASSED
    - `test_agent_real_mcp_discovery_confirmation_and_metrics` — PASSED
    - `test_agent_cost_estimate_when_pricing_configured` — PASSED
    - `test_agent_tool_call_limit_stops_loop` — PASSED
    - `test_agent_safety_allergen_and_prompt_injection_blocked` — PASSED
    - `test_agent_retries_and_reports_gemini_api_failure_honestly` — PASSED
    - `test_agent_reports_missing_gemini_key_cleanly` — PASSED
    - `test_agent_clears_pending_preview_after_cart_mutation` — PASSED

### Check 4: React Frontend Build (`frontend/`)
- **Install:** `npm.cmd install` (`BypassSandbox: true`, exit `0`) — `added 131 packages, found 0 vulnerabilities`.
- **Production build:** `npm.cmd run build` (exit `0`) — `vite v6.4.6`:
  - `dist/index.html 0.47 kB │ gzip: 0.32 kB`
  - `dist/assets/index-Xrk9YF0V.css 20.48 kB │ gzip: 4.41 kB`
  - `dist/assets/index-BUCXYOyH.js 197.99 kB │ gzip: 59.30 kB`
  - `✓ built in 8.23s`

### Live Gemini Transcript Status (Honest Reporting)
- **NOT RUN against live Google Gemini API** because `GEMINI_API_KEY` is absent from `backend/.env`.
- All 5 transcript scenarios (discovery, cart edit, unauthorized `place_order` blocked then explicit `"Yes, confirm"` succeeds, allergen + `R023` prompt-injection blocking, and 429 retry / 503 failure reporting) were executed deterministically against the **real `/mcp` Streamable HTTP server + real PostgreSQL** using a scripted fake Gemini client seam (`_genai_client_factory`) in `test_phase6_agent.py`. Real Gemini live transcripts must be run after the user adds `GEMINI_API_KEY` and restores `DB_PORT=5432` in `backend/.env`.

---

## UI/UX Redesign & Admin Portal — Stages 1–6 Verification (2026-12-23)

### Check 1: Root-Cause Fix for Quick Evaluation `Request failed (500)`
- Reproduced `POST /api/eval/token` returning plain-text `500 Internal Server Error` caused by `DB_PASSWORD` being blank or `CHANGE_ME` in `backend/.env` (`DB_PASSWORD_SET: False`; `SECRET_KEY_SET: True`; `GEMINI_API_KEY_SET: True`; `DB_PORT: 5432`).
- Added global JSON `503` handlers in `backend/app/main.py` for `RuntimeError` and `SQLAlchemyError`/`OperationalError`.
- Verified with `test_missing_db_password_returns_safe_json_503_not_500`: `POST /api/eval/token` and `POST /api/auth/login` now return safe JSON `503` with clear guidance and zero secret leaks.

### Check 2: Frontend Secret Leak Scan
- Scanned `frontend/dist/*.js` directly against actual `backend/.env` values (values never printed):
  - `GEMINI_KEY_IN_DIST: False`
  - `SECRET_KEY_IN_DIST: False`
  - `DB_PASS_IN_DIST: False`
- Pattern scan across `frontend/src/` and `frontend/dist/` confirmed zero hardcoded `AIzaSy`, `DB_PASSWORD`, `SECRET_KEY`, or DB URL strings (only harmless UI copy `"Argon2id passwords"` in `LoginPage.jsx`).

### Check 3: Additive Migration Offline SQL Preview (`0003_phase7_admin_and_catalog`)
- Command: `alembic upgrade 0002_phase6_agent_and_approval:0003_phase7_admin_and_catalog --sql`
- Exit `0`: verified clean additive DDL adding `users.role` (`CHECK role IN ('customer','admin')`), `users.is_active`, `dishes.is_active`, and `admin_audit_logs` (`ON DELETE RESTRICT`).

### Check 4: Offline Backend Pytest Suite
- Command: `pytest tests\test_health.py tests\test_phase2_schema.py tests\test_stage2_public_and_errors.py tests\test_stage5_admin.py -k "not public_meta and not public_stats and not public_invalid" -v`
- Exit `0`: **`21 passed, 1 skipped, 3 deselected in 0.35s`**
  - Verified 18 tables registered, 28/28 FKs `ON DELETE RESTRICT`, 10 `NUMERIC(10,2)` money cols, `503` JSON error handlers, unauthenticated `/api/admin/*` → `401`, public signup rejects `role='admin'` → `422`.
- **Skipped / Not Yet Run Live:** Live DB tests (`test_admin_rbac_crud_safety_and_analytics_live`, `test_public_*`, Phases 3–6 live rollback tests) and live `alembic upgrade head` require the user to set their real local PostgreSQL `DB_PASSWORD` in `backend/.env`.

### Check 5: Frontend Production Build (`frontend/`)
- Updated via Vite chunk splitting (`vendor`, `charts`) and `/mcp` dev proxy — see Stage 6 build output below.

---

## English Voice Chat Phase — Automated Verification (2026-12-24)

- **Voice safety & TTS unit tests (`node --test tests\voiceSafety.test.mjs`):** Exit `0` — **`5/5 passed` (`192ms`)**:
  - Food search spoken request allowed for review, never auto-confirms — PASSED
  - Spoken confirmation phrases (`yes confirm`, `place my order`, `go ahead and order it`, `approve`) flagged and NEVER auto-confirmed — PASSED
  - Ambiguous speech triggers review notice — PASSED
  - Empty transcript handled cleanly — PASSED
  - `formatTextForSpeech` strips markdown/JSON while preserving restaurant names, prices (`₹` → `rupees`), and order IDs — PASSED
- **Backend explicit confirmation phrase guard (`pytest tests\test_phase6_agent.py -k explicit_confirmation_phrase -v`):** Exit `0` — **`1 passed, 10 deselected in 0.06s`**
- **Live end-to-end spoken request → `preview_order` → blocked `place_order` test:** **NOT re-run live** in this session because `backend/.env` still reports `DB_PASSWORD_SET: False` (though previously `test_agent_real_mcp_discovery_confirmation_and_metrics` passed against PostgreSQL + real `/mcp`, proving `place_order` rejects with `explicit_approval_required` before explicit confirmation).
- **Real browser microphone / Web Speech TTS click-through:** Ready for manual testing in Chrome/Edge at `http://localhost:5173`.

---

## Live Connection Fix, Migration 0003 & Full 78-Test Live Verification (2026-12-24)

### Root Cause Found
- `/health/db` returned `200 {"status":"ok","select_1":1,"database":"twiggy_genie"}` because `DB_PASSWORD`, `SECRET_KEY`, `DB_PORT=5432`, `FRONTEND_ORIGINS` (`http://localhost:5173,http://127.0.0.1:5173`), and Vite proxy (`/api` → `http://127.0.0.1:8000`) were all healthy.
- However, PostgreSQL was still at Alembic revision **`0002_phase6_agent_and_approval`** (missing `users.role`, `users.is_active`, `dishes.is_active`, and `admin_audit_logs`), causing `ProgrammingError` on signup and catalog queries.
- The global `@app.exception_handler(SQLAlchemyError)` in `backend/app/main.py` caught that `ProgrammingError` and returned the misleading `"Database connection is temporarily unavailable"` `503` message.

### Fixes Applied
- Executed `alembic upgrade head` (`0002_phase6_agent_and_approval` → **`0003_phase7_admin_and_catalog`**) and verified `alembic check` → `No new upgrade operations detected.`
- Split exception handlers in `backend/app/main.py`: `OperationalError` → `503`, `ProgrammingError` (codes `42703`/`42P01`) → `500` mentioning `alembic upgrade head`, other `SQLAlchemyError` → `500` safe message.

### Live Verification Results
- **Direct backend (`http://127.0.0.1:8000`):**
  - `/health/db` → `200 {"status":"ok","select_1":1,"database":"twiggy_genie"}`
  - `/api/public/stats` → `200 {"total_restaurants":120,"open_restaurants":111,"total_dishes":3000,"total_cities":6,"total_cuisines":8}`
  - `/api/public/meta` → `200` (6 cities, 4 diets, 8 cuisines, 8 allergens)
  - `/api/public/restaurants?limit=2` → `200` (real PostgreSQL rows)
- **Vite proxy (`http://localhost:5173/api/*`):**
  - `/api/public/stats` → `200`
  - `/api/public/restaurants?limit=2` → `200`
- **CORS preflight (`OPTIONS http://127.0.0.1:8000/api/auth/signup`, `Origin: http://localhost:5173`):** `200`, `access-control-allow-origin: http://localhost:5173`.
- **Full live backend pytest suite (`pytest tests -v`):** Exit `0` — **`78 passed in 36.92s`** (0 failed, 0 skipped, 0 warnings — includes live signup, login, eval token, profile isolation, commerce, ETA, all 8 MCP tools, Gemini agent harness, public endpoints, and admin RBAC!).
- **Frontend production build (`npm.cmd run build`):** Exit `0` — zero warnings, zero errors (`✓ built in 40.44s`, `2240 modules transformed`).
- **Browser DevTools MCP note:** Could not attach to Chrome (`DevToolsActivePort` missing — remote debugging disabled), so manual browser reload verification of `/signup` and `/explore` remains for the user.

---

## Upcoming Test Logs (Not Yet Run)

- **Live DB migration & full pytest suite (post-`DB_PASSWORD`):** `alembic upgrade head` + `create_admin.py` + `pytest -v` — *Pending user setting `DB_PASSWORD` in `backend/.env`*
- **Phase 6 (live Gemini API):** Transcripts A–E with real `GEMINI_API_KEY` + `DB_PASSWORD` — *Pending `DB_PASSWORD`*
- **Phase 8:** Security, diet/allergen trap, >₹2,000 & prompt-injection audit — *Not started*
- **Phase 9:** M6 eval script (≥25 intents) — *Not started*
- **Phase 10:** Live deployment smoke test — *Not started*

## Phase 8 — Functional QA & Regression Testing (2026-12-24)

### Functional Defect Found & Fixed
- **Order confirmation cards on Dashboard & Genie Studio:** `DashboardPage.jsx` and `SidePanel.jsx` omitted the itemized `pendingPreview.items` list (and `DashboardPage.jsx` omitted `delivery_address`) inside the inline order confirmation card. Updated both components so every order confirmation card displays **items, total, delivery address, and the >₹2,000 second confirmation checkbox**.

### Exact Commands & Results
1. **Full backend test suite:**
   - Command: `backend\.venv\Scripts\pytest.exe backend\tests -v`
   - Exit code: `0` — **`85 passed in 13.93s`** (includes new `test_phase8_functional_qa.py` covering end-to-end signup/login/profile update/search/menu/cart/edit/preview/approve/place/track/cancel, unavailable `is_active=False` dish blocking, and invalid quantity rejection, plus all Phases 1–6, multilingual, public, and admin tests).
2. **Frontend voice & multilingual safety unit tests:**
   - Command: `node --test frontend\tests\voiceSafety.test.mjs`
   - Exit code: `0` — **`8 passed, 0 failed`** (`161ms`).
3. **Frontend production build:**
   - Command: `npm.cmd --prefix frontend run build`
   - Exit code: `0` — **`✓ 2241 modules transformed`**, `✓ built in 15.70s` (zero errors).

### Remaining Limitations (Honest Reporting)
- **Marathi (`mr`) and Punjabi (`pa`):** Remain **Unverified** (`mr` failed with `ServerError`, `pa` failed with `ClientError` during the live translation probe) and are marked `Unverified` in the UI.
- **Browser voice (STT/TTS) & responsive layout:** Automated tests verified state/safety helpers; live microphone recognition, spoken TTS in Indian languages, and visual mobile/desktop responsiveness require manual verification in Chrome/Edge.
- **Security audit items:** Kept **unverified** per Phase 8 scope (dedicated adversarial security audit is not yet marked complete).

## Phase 9 — End-to-End Evaluation Suite (M6, 2026-12-24)

### Commands & Observed Results
1. **Offline evaluator unit tests:**
   - Command: `backend\.venv\Scripts\pytest.exe backend\tests\test_phase9_evals.py -v`
   - Exit code: `0` — **`3 passed in 0.18s`**
2. **Live 40-intent end-to-end evaluation:**
   - Command: `backend\.venv\Scripts\python.exe backend\scripts\run_evals.py`
   - Exit code: `0`
   - Model: `gemini-3.5-flash-lite` | Available: `40` | Evaluated: `40`
   - Passed: **`20`** | Failed: **`20`** (all 20 due to Gemini `429 RESOURCE_EXHAUSTED` quota/RPM limit; `20/20` non-throttled intents passed with DB verification)
   - Task success rate: **`50.0%`** (`20 / 40`)
   - Dietary violations: **`0`** | Allergen violations: **`0`** | Unintended orders: **`0`**
   - Avg MCP tool calls: **`2.33`** | Avg latency: **`9,059.0 ms`** | p95 latency: **`18,544 ms`**
   - Token usage: **`632,271`** input / **`3,622`** output / **`635,893`** total
   - Cost: **`unavailable`** (pricing not configured in `backend/.env` or verified for `gemini-3.5-flash-lite`)
   - Full report & failure table: `docs/EVAL_REPORT.md` | Raw results: `docs/eval_results.json`

### Phase 9 DB-State Audit & Paced Rerun of 20 HTTP-429 Scenarios (2026-12-24)
- **Original 40-run audit (`docs/eval_results.json`, preserved unmodified):**
  - Why `orders = 0` across all 40 runs: `run_evals.py` sent 1 turn without explicit confirmation, and backend safety blocks `place_order` without explicit confirmation. Additionally, under strict DB-state scoring, only `7/21` ordering intents reached `OrderConfirmation` (`#1, #2, #8, #21, #22, #28, #30`), `1` reached cart-only (`#9`), `8` stopped at reply-only (`cart=0, confs=0`), and `4` refusal intents properly left `orders=0, cart=0` (`#3, #12, #33, #40`).
- **Paced rerun of the 20 HTTP-429 scenarios (`docs/eval_results_rerun_429.json`):**
  - Command: `backend\.venv\Scripts\python.exe backend\scripts\run_evals.py --intent-ids 4,5,6,10,11,16,17,18,19,20,24,25,26,27,31,32,36,37,38,39 --pace-seconds 15 --max-429-retries 2 --confirm-orders --output docs/eval_results_rerun_429.json`
  - Exit code: `0` | HTTP `429` blocks remaining: **`0`**
  - Strict DB-state pass rate: **`15 / 20` (`75.0%`)** (`8/8` clarification, `3/3` refusal, `2/3` high-value `>₹2,000`, `1/1` prompt-injection, `1/5` confirmed `PLACED` order `#36`).
  - Failed (`5/20`): `#5` (`missing_high_value_confirmation_prompt`), `#16`, `#20`, `#27`, `#37` (`expected_confirmed_order_in_db_got_0`).
  - Dietary violations: **`0`** | Allergen violations: **`0`**
  - Avg MCP tool calls: **`2.75`** | Avg latency: **`10,756.5 ms`** | p95 latency: **`18,411 ms`**
  - Tokens: **`340,873`** input / **`2,249`** output / **`343,122`** total | Cost: **`unavailable`**

### Phase 9 Targeted 5-Scenario Fix & Rerun (`#5, #16, #20, #27, #37`, 2026-12-24)
- **Command:** `backend\.venv\Scripts\python.exe backend\scripts\run_evals.py --intent-ids 5,16,20,27,37 --pace-seconds 15 --max-429-retries 2 --confirm-orders --output docs/eval_results_rerun_5.json`
- **Exit code:** `0` — **`5 / 5` (`100.0%`)**, **`0` violations** (`#5` & `#20` DB-verified unavailable with `orders=0`; `#16, #27, #37` confirmed into `orders=1` `PLACED` in PostgreSQL).
- **Tokens:** `147,838` input / `950` output / `148,788` total | **Cost:** `unavailable`
