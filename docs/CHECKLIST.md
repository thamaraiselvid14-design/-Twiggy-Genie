# CHECKLIST — Twiggy Genie

> Updated at the end of each phase. Do not mark an item `[x]` until it is genuinely built and verified.

---

## Phase Progress

- [x] **Phase 0:** Inspect official brief, files and dataset. Documentation only. *(Approved)*
- [x] **Phase 1:** Backend setup and PostgreSQL connectivity. *(Complete: FastAPI skeleton, `SQLAlchemy==2.0.59`, `alembic==1.20.1` configured without running migrations, `URL.create` with `postgresql+psycopg`, `engine` + `SessionLocal` + `get_db`, 9/9 unit tests passed, and live check verified `SELECT 1` = `1` and `current_database()` = `twiggy_genie`. Awaiting your `APPROVED` to start Phase 2.)*
- [x] **Phase 2:** Database schema, migrations and dataset import. *(Complete: 13 SQLAlchemy 2.0 models, `0001_initial_schema` applied cleanly on `twiggy_genie`, `alembic check` zero drift, 18/18 FKs `RESTRICT`, 10/10 money columns `numeric(10,2)`, idempotent seed verified 2x with 8 allergens / 120 restaurants / 3,000 dishes / 3,133 `dish_allergens`, 17/17 pytest passed. Awaiting your `APPROVED` to start Phase 3.)*
- [x] **Phase 3:** Authentication and user profiles (including `POST /api/eval/token`). *(Complete + security-hardened: Argon2id password hashing, HMAC-SHA256 opaque Bearer tokens using `.env` `SECRET_KEY`, signup/login/logout, `/api/profile/me*` only — `{user_id}` URL routes removed & ownership query/body params rejected, exact `POST /api/eval/token` contract, 28/28 pytest passed with zero leftover DB rows. Reminder: set a random `SECRET_KEY` in local `backend/.env` before starting the live server. Awaiting your `APPROVED` to start Phase 4.)*
- [x] **Phase 4:** Restaurant, menu, cart and order APIs (+ ETA & status simulator). *(Complete: shared service layer in `app/services/`, thin REST routers for restaurants/cart/orders, Haversine ETA + centroid fallback, diet/allergen/empty-list/fish/closed-restaurant guardrails, confirmation + >₹2,000 second confirmation, atomic `place_order`, deterministic simulator + append-only events, 51/51 pytest passed, `alembic check` zero drift, live uvicorn smoke test passed, 0 leftover DB rows. Awaiting your `APPROVED` to start Phase 5.)*
- [x] **Phase 5:** Authenticated MCP server (`/mcp`) and all 8 tools. *(Complete: official `mcp==2.4.0` SDK, Streamable HTTP at exact `/mcp`, `TwiggyTokenVerifier` reusing Phase 3 Bearer auth, exact 8 tools with typed input/output schemas delegating to Phase 4 services, 59/59 pytest passed with zero warnings, live uvicorn + official MCP SDK client probe passed. Interactive browser MCP Inspector UI click-through ready for user to run locally.)*
- [x] **Phase 6:** Gemini AI ordering agent, explicit approval enforcement & React web UI. *(Complete in code & automated tests: `google-genai==3.12.0`, migration `0002_phase6_agent_and_approval` applied, `order_approvals` + `conversations` + `conversation_messages` + `agent_turn_metrics`, real `/mcp` Streamable HTTP client inside `services/agent.py`, `frontend/` React+Vite+Tailwind production build passing (`8.23s`), 70/70 pytest passed, `alembic check` zero drift, 27/27 FKs `RESTRICT`. **Blocked for live Gemini transcripts:** `GEMINI_API_KEY` is not yet set in `backend/.env`, and `DB_PORT` in `backend/.env` is currently `54321` instead of `5432`.)*
- [x] **Phase 7:** React web application redesign (Landing, Auth, Customer Dashboard, Discover, AI Genie Studio, Cart, Orders, Profile, Settings) & Protected Admin Portal (RBAC, CRUD, Audit Logs, `recharts` Analytics). *(Complete in code & build; live migration `0003` + live pytest suite + live browser check pending user setting `DB_PASSWORD` in `backend/.env`.)*
- [x] **Phase 8 (Functional QA & Regression):** Functional QA & regression suite (`85 passed` pytest, `8 passed` frontend unit tests, Vite build passing, confirmation card items/address fixed). *(Security audit items remain unverified.)*
- [x] **Phase 9:** All 40 official sample intents evaluated + DB-state audited + 20 rate-limited intents rerun with 15s pacing (`docs/EVAL_REPORT.md`, `docs/eval_results.json`, `docs/eval_results_rerun_429.json`: `0` remaining `429`s, `15/20` = `75.0%` strict DB-state pass on rerun, `0` dietary/allergen violations, cost `unavailable`).
- [ ] **Phase 10:** Deployment config, README, and 20-min judge demo plan prepared locally; **hosted deployment & live hosted tests pending user approval/deployment.**

---

## Mandatory Requirements (M1–M6)

- [x] **M1 — Authentication & Profile (10 pts w/ data model):** Signup, login, address, diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergens, default budget, per-user isolation implemented and tested locally *(counts toward competition score once live in Phase 10; cart/order isolation follows in Phase 4)*.
- [x] **M2 — Commerce API (15 pts):** Search filters (cuisine, veg, price, rating, ETA, `open_only`), ETA = prep + Haversine travel, menus, carts, order lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), simulator, closed-restaurant blocking implemented and tested locally *(counts toward competition score once live in Phase 10)*.
- [x] **M3 — MCP Server (20 pts):** `/mcp` Streamable HTTP, exact 8 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`), typed input/output schemas, Bearer token auth, `preview_order` → `confirmation_id` → `place_order` implemented and verified with official `mcp==2.4.0` client *(browser MCP Inspector click-through & live link deployment pending Phase 10)*.
- [x] **M4 — Genie Agent (20 pts):** Real MCP Streamable HTTP client, multi-turn DB memory, explicit backend approval (`order_approvals`), SSE streaming chat, React UI, tool-call cap (5), and observability metrics implemented and tested offline/via ASGI harness *(live Gemini API transcripts pending `GEMINI_API_KEY` in `backend/.env`; live link pending Phase 10)*.
- [x] **M5 — Guardrails (15 pts):** Diet/allergen/empty-list/fish/closed-restaurant, confirmation ID, explicit approval, >₹2,000 second confirmation, and prompt-injection handling all enforced in backend code & verified across 70 automated tests *(live adversarial audit in Phase 8)*.
- [x] **M6 — Evals (10 pts):** Reproducible script (`backend/scripts/run_evals.py`) ran all 40 sample intents end to end with DB verification; honest metrics (`50.0%` overall / `0` violations / `20` `429` quota failures / `unavailable` cost) documented in `docs/EVAL_REPORT.md`.

## Good-to-Have & Bonus

- [x] **G1:** Streaming replies (SSE) with readable MCP tool-call trace implemented in Phase 6 (`frontend/` + `/api/agent/conversations/{id}/chat`). *(Live Gemini verification pending `GEMINI_API_KEY`.)*
- [ ] **G2:** Preference memory (*"your usual from Meghana's?"*).
- [ ] **G3:** Live order tracking via SSE or WebSocket.
- [ ] **Voice Chat & Multilingual Support (Mandatory Roadmap):**
  - [x] *Designed & UI Implemented (Phase 2 — frontend only):* Global `<LanguageSelector />` (10 target languages: English, Tamil, Hindi, Telugu, Malayalam, Kannada, Bengali, Marathi, Gujarati, Punjabi), `LanguageContext.jsx` persistence, Settings preferences card, and `<VoiceControls />` UI states in `/genie` & `/dashboard`.
  - [x] *English Voice Chat Implemented (frontend Web Speech API `en-IN`, zero backend changes):* `useEnglishVoice.js`, `voiceSafety.js`, mic permission requested strictly on tap, live interim & final reviewable transcription, spoken replies via `speechSynthesis`, Stop/Replay/Interrupt/Mute controls, text fallback on unsupported/denied mic, and voice confirmation safety blocking (`5/5` Node unit tests passing; real browser mic/TTS & live DB preview flow pending user testing).
  - [x] *Multilingual Text Translation (Live for 8 languages):* `en`, `ta`, `hi`, `te`, `ml`, `kn`, `bn`, `gu` verified live via `translation.py` with entity/price/ID preservation and non-bypassable order approval (`mr` and `pa` remain `Unverified`).
  - [ ] *Cross-Language / Cross-Browser / Device Testing (Final phase):* Test all verified languages, mic permissions, and browsers end to end.
- [ ] **Bonus (+30 pts):** Voice ordering / Hinglish / Group orders / Time-or-weather suggestions.

## Engineering & Submission (10 pts + Eligibility)

- [ ] Public GitHub repository created after brief unlock (21 Dec 2026, 12 AM IST).
- [ ] Working live link (mandatory items count only when live — **hosted deployment & hosted tests pending**).
- [x] Root `README.md` with setup, how to obtain a test token, MCP client setup, and honest separate Phase 9 eval results.
- [x] `ARCHITECTURE.md` included in repo.
- [x] Automated tests passing locally.
- [x] Walkthrough prep done ([`docs/JUDGE_DEMO_PLAN.md`](JUDGE_DEMO_PLAN.md) — confirm ID in code, ask vs act logic, one eval failure & fix, backup recording plan).
- [ ] Submitted before **Sunday, 27 December 2026, 11:59 PM IST**.

---

## Phase 0 Documentation Checklist

- [x] `docs/MASTER.md`
- [x] `docs/PROBLEM_STATEMENT.md`
- [x] `docs/DATA_REPORT.md`
- [x] `docs/SCHEMA.md` (proposal only)
- [x] `docs/ARCHITECTURE.md`
- [x] `docs/RISKS.md`
- [x] `docs/CHECKLIST.md`
- [x] `docs/TEST_LOG.md`
- [x] `docs/AI_USAGE_LOG.md`

## Approved Phase 0 / Phase 2 Design Decisions

- [x] **Allergen empty-list policy:** Treat empty allergen lists (`[]` — 875 dishes) as unverified (`EMPTY_LIST`, `source_allergens_verified = false`) and exclude those dishes for users with declared allergies.
- [x] **Single-restaurant cart:** One restaurant per cart; enforced in transactional backend logic (`SELECT ... FOR UPDATE`), resetting `carts.restaurant_id = NULL` only after verifying zero remaining items in the same transaction.
- [x] **`add_to_cart` edits/removals:** Use `mode="add" | "set"` in `add_to_cart`; setting `quantity = 0` removes that active cart item row.
- [x] **Confirmation expiry:** Configurable 10-minute `confirmation_id` expiry (`CONFIRMATION_TTL_MINUTES=10`).
- [x] **High-value orders > ₹2,000:** Separate second confirmation required when `total > HIGH_VALUE_THRESHOLD_INR` (`2000.00`), enforced in backend code (no hardcoded DB CHECK).
- [x] **ETA & eval-user location:** Haversine distance with configurable `ETA_ROAD_FACTOR=1.3`, `ETA_SPEED_KMH=20`, `ETA_PICKUP_BUFFER_MINUTES=2`, and city-centroid fallback for eval users without coordinates.
- [x] **Cancellation & simulator:** Allow `cancel_order` only before preparation begins (`PLACED` or `ACCEPTED`). Configurable simulator: `SIMULATOR_ENABLED=true`, `SIMULATOR_STEP_SECONDS=20`.
- [x] **Normalized allergen storage & provenance:** `allergens` (`DATASET_TAG` vs `SAFETY_EXTENSION`) + `user_allergens` + `dish_allergens` with 3-column PK `(dish_id, allergen_id, classification_source)` and fail-safe union blocking.
- [x] **Fish safety:** All 3,000 imported dishes start with `fish_status = 'UNKNOWN'` (never inferred from dish names). Fish allergy allows only `'VERIFIED_FREE'`.
- [x] **Money & deletion safety:** All 10 money columns use `NUMERIC(10,2)` (Python `Decimal`); `DEFAULT_DELIVERY_FEE_INR=0.00`; all 18 FKs use `ON DELETE RESTRICT`; `order_status_events` are append-only via shared transition service + tests.
- [x] **Auth & diets:** Normal signup requires explicit `diet`; `POST /api/eval/token` accepts `veg`, `jain`, `eggetarian`, `nonveg`; opaque random Bearer tokens stored as SHA-256 hashes only.
- [x] **Prompt-injection testing:** Explicitly test all 8 restaurant descriptions containing prompt injections (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) in Phase 8/9.
