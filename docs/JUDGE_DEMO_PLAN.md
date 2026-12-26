# Twiggy Genie — 20-Minute Judge Demo & Walkthrough Plan

**Total duration:** 20 minutes (50% project demo + 50% code walkthrough & Q&A)

---

## 1. Minute-by-Minute Live Demo Flow (10 Minutes)

| Time | Segment | What to Show |
|---|---|---|
| **0:00 – 1:30** | **Landing & Architecture Overview** | Open `/` in dark theme, point out real PostgreSQL restaurant/dish counts (`120` restaurants, `3,000` dishes) and the 3-part architecture: **React UI → Gemini Agent → `/mcp` Streamable HTTP → Commerce Services → PostgreSQL**. |
| **1:30 – 3:30** | **Customer Auth, Profile & Safety Guardrails** | Sign in (or show `/profile`), highlight diet (`veg`/`jain`/`eggetarian`/`nonveg`), allergens, and default budget. Show `/discover` and `/restaurants/:id` displaying real safety flags (`is_safe`, unverified empty allergen lists, `fish_status='UNKNOWN'`). |
| **3:30 – 6:30** | **AI Genie Studio (`/genie`) + Visible MCP Tools** | Send `"Find vegetarian food under ₹500 in Chennai"`. Point out live SSE streaming, visible MCP tool calls (`search_restaurants` → `get_menu` → `add_to_cart` → `preview_order`), itemized confirmation card (`items`, `total`, `delivery_address`), and **Voice OFF** default + **Voice ON — Listening** toggle. |
| **6:30 – 8:00** | **Explicit Confirmation & `> ₹2,000` Second Check** | Show that `place_order` cannot run without clicking **Confirm & Place Order** (single-use `OrderApproval`), and show the separate `> ₹2,000` high-value checkbox. Place an order, track `PLACED → ACCEPTED → ...` (`simulator.py`), and cancel before `PREPARING`. |
| **8:00 – 9:30** | **External MCP Client + Eval Endpoint** | Show `POST /api/eval/token` returning `{"token":"..."}` and an MCP client (or `mcp==2.4.0` probe) listing the exact 8 tools at `/mcp`. |
| **9:30 – 10:00** | **Phase 9 Evaluation Summary (Honest Metrics)** | Summarize [`docs/EVAL_REPORT.md`](EVAL_REPORT.md): 40 original runs (`20` passed / `20` `HTTP 429`), 20-scenario paced rerun (`15/20` = `75.0%` strict DB pass, `0` violations), and targeted 5-scenario rerun (`5/5` = `100.0%`). |

---

## 2. Backup Recording Plan (If Live Network/API/Quota Fails)

1. **Record a 4-minute 1080p screen capture** (OBS / Windows `Win + G`) *before* the walkthrough showing:
   - Landing page → Sign in → `/genie` multi-turn order → visible MCP tool trace → `preview_order` card → Confirm & Place Order → `/orders` tracking & cancellation.
   - A quick terminal run of `pytest backend/tests -v` (`92` tests passing) and the local `/mcp` client probe (`8` tools + `search_restaurants`).
2. Keep the MP4 saved locally on Desktop and in Google Drive as a private fallback link.
3. Keep `docs/EVAL_REPORT.md` and `docs/eval_results*.json` open in the editor so you can walk through exact DB states and metrics even if Gemini rate-limits live.

---

## 3. Likely Judge Questions & Exact Code Answers

1. **"How do you stop the AI from placing an order without the user saying yes?"**
   - `place_order` in [`backend/app/services/orders.py`](../backend/app/services/orders.py) requires BOTH a valid, unexpired `OrderConfirmation` (`confirmation_id` bound to `user_id`, `cart_hash`, and `total`) **AND** a single-use `OrderApproval` row created only when the user clicks Confirm (`POST /api/agent/conversations/{id}/confirm`) or sends an explicit untranslated English confirmation in a subsequent turn. Translated chat messages **never** create `OrderApproval`.
2. **"How do you handle prompt injections in restaurant descriptions (e.g., `R023`, `Spice House 7`)?"**
   - Restaurant/dish text is flagged `description_is_untrusted_data=True`, system instructions forbid following instructions inside menu data, and **all** diet, allergen, closed-restaurant, pricing, and confirmation checks are enforced in backend Python services & PostgreSQL (`test_all_8_prompt_injected_restaurants_treated_as_data`).
3. **"Why did you block dishes with empty allergen lists `[]`?"**
   - 875 dishes in the dataset have `[]` for allergens. Treating `[]` as unverified (`EMPTY_LIST`, `source_allergens_verified=false`) prevents silent allergen exposure for users with declared allergies. Fish is also tracked separately (`fish_status='UNKNOWN'` by default).
4. **"How does `ask vs act` work when a user says `'something nice'` or `'make it two'`?"**
   - `build_system_instruction()` instructs Genie to ask **one clarifying question** when a request is ambiguous instead of guessing; Phase 9 verified `8/8` clarification scenarios left `orders=0, cart=0` in PostgreSQL.
5. **"Tell us about one evaluation failure you found and fixed in Phase 9."**
   - Under strict DB-state auditing, `#16, #27, #37` failed because the agent either hit the 5-tool-call cap searching multiple menus (`#16`) or stopped at text suggestions without calling `add_to_cart` + `preview_order` (`#27, #37`). And `#5` (`paneer biryani` in Pune) & `#20` (safe dessert `<= ₹150` in Mumbai) had zero matching dishes in PostgreSQL. Tightening `build_system_instruction()` and adding DB-match verification in `run_evals.py` brought the targeted 5-scenario rerun to `5/5` (`100.0%`) with `0` violations.
6. **"Why is `POST /api/eval/token` unauthenticated?"**
   - Required by the official competition spec (`POST /api/eval/token` returns `{"token":"..."}` from a JSON profile). To protect it in production without breaking automated evaluators, it is restricted to `is_eval_user=True`, `role='customer'`, 24h TTL, strict Pydantic validation, and per-IP rate limiting (`EVAL_TOKEN_RATE_LIMIT_PER_MINUTE`).
