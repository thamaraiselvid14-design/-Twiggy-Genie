# Twiggy Genie — Order Food from Any AI Assistant, Over MCP

Twiggy Genie is a full-stack AI-powered food ordering platform built with **FastAPI**, **PostgreSQL**, **SQLAlchemy 2.0**, **Alembic**, the official **MCP Python SDK (`mcp==2.4.0`)**, **Google Gemini (`google-genai==3.12.0`)**, and **React + Vite + Tailwind CSS**.

Every safety check — diet compatibility, allergen blocking, empty-list unverified blocking, separate fish safety, closed-restaurant blocking, server-side pricing, explicit single-use order approval, and high-value (`> ₹2,000`) double confirmation — is enforced **in backend code and PostgreSQL**, never only in prompts or frontend UI.

---

## Key Features

- **Public Landing Page (`/`) & Explore (`/explore`):** Real restaurant stats and live catalogue previews from PostgreSQL.
- **Customer Auth (`/login`, `/signup`, `/profile-setup`) & Separate Eval Mode (`/eval`):** Argon2id password hashing, HMAC-SHA256 opaque Bearer tokens, strict per-user isolation, and `POST /api/eval/token` kept cleanly for evaluators.
- **Customer Dashboard (`/dashboard`, `/discover`, `/restaurants/:id`, `/cart`, `/orders`, `/profile`, `/settings`):** Responsive sidebar, cuisine pills, personalized safe dish counts, Haversine ETA calculation, full menu transparency, and append-only order tracking.
- **Futuristic AI Genie Studio (`/genie`):** Multi-turn Gemini assistant connected to the **real `/mcp` Streamable HTTP server** using the user's Bearer token, SSE streaming, visible MCP tool execution trace, inline result cards, live cart panel, and mandatory explicit order confirmation.
- **Protected Admin Portal (`/admin/login`, `/admin/*`):** Backend-verified RBAC (`role='admin'`), no public admin signup, restaurant & menu management (never silently altering allergen/fish safety flags), lifecycle-safe order transitions, safe customer management, audit logs, and real-SQL `recharts` analytics.

---

## Exact 8 MCP Tools (`/mcp`, Streamable HTTP)

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

---

## Local Setup & Run (Windows PowerShell)

### 1. Configure `backend\.env`
Copy `backend\.env.example` to `backend\.env` and fill in your local values (**never commit `backend\.env`**):
- `DB_HOST=localhost`
- `DB_PORT=5432`
- `DB_NAME=twiggy_genie`
- `DB_USER=postgres`
- `DB_PASSWORD=<your local PostgreSQL password>`
- `SECRET_KEY=<random 32+ char secret>`
- `GEMINI_API_KEY=<your Google Gemini API key>`

### 2. Apply migrations & verify database
```powershell
cd C:\Users\AdminTE\Documents\twiggy-genie\backend
.\.venv\Scripts\python.exe scripts\check_db.py
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\alembic.exe check
```

### 3. Bootstrap a local Admin account (no public admin signup)
```powershell
cd C:\Users\AdminTE\Documents\twiggy-genie\backend
.\.venv\Scripts\python.exe scripts\create_admin.py --email admin@example.com --name "Platform Admin"
```

### 4. Start Backend (`:8000`) & Frontend (`:5173`)
**Terminal 1 — Backend + `/mcp` + Order Simulator:**
```powershell
cd C:\Users\AdminTE\Documents\twiggy-genie\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — React Web App:**
```powershell
cd C:\Users\AdminTE\Documents\twiggy-genie\frontend
npm.cmd run dev
```

Open **http://localhost:5173** (Landing Page), **http://localhost:5173/eval** (Developer / Evaluator Portal), or **http://localhost:5173/admin/login** (Admin Portal).

---

## How to Obtain a Test Token (`POST /api/eval/token`)

```powershell
$resp = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/eval/token `
  -ContentType "application/json" `
  -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$resp.token
```

Supported diets: `veg`, `jain`, `eggetarian`, `nonveg`.
Supported allergens: `dairy`, `egg`, `fish`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut`.

Use the returned token as `Authorization: Bearer <token>` on `/mcp` (Streamable HTTP) in MCP Inspector (`npx @modelcontextprotocol/inspector`), Cursor, or Claude Code.

---

## Running Tests

```powershell
# Backend (from project root)
backend\.venv\Scripts\pytest.exe backend\tests -v

# Frontend unit tests & production build
node --test frontend\tests\voiceSafety.test.mjs
npm.cmd --prefix frontend run build
```

---

## Phase 9 Evaluation Results (M6 — Separate Runs Reported Honestly)

All three raw result files are preserved in `docs/` (`eval_results.json`, `eval_results_rerun_429.json`, `eval_results_rerun_5.json`). Cost is reported as **`unavailable`** because per-1M token pricing for `gemini-3.5-flash-lite` is unset/unverified.

| Run | Command / Scope | Pass Rate | Violations (Diet / Allergen) | Avg Tool Calls | Avg Latency | Tokens (In / Out) |
|---|---|---:|---:|---:|---:|---:|
| **1. Original 40-Intent Run** (`docs/eval_results.json`) | `run_evals.py` (all `40` intents, 1 turn) | `20 / 40` (`50.0%`; `11 / 40` strict DB-state; `20` hit `HTTP 429`) | `0` / `0` | `2.33` | `9,059.0 ms` | `632,271` / `3,622` |
| **2. Paced 20-Scenario Rerun** (`docs/eval_results_rerun_429.json`) | Re-ran the `20` `429`-blocked intents (`15s` pace, `--confirm-orders`) | **`15 / 20`** (`75.0%` strict DB-state; `0` `429` blocks) | `0` / `0` | `2.75` | `10,756.5 ms` | `340,873` / `2,249` |
| **3. Targeted 5-Scenario Retest** (`docs/eval_results_rerun_5.json`) | Re-ran `#5, #16, #20, #27, #37` after prompt + DB-match fix | **`5 / 5`** (`100.0%` on these 5 scenarios only) | `0` / `0` | `4.0` | `11,424.0 ms` | `147,838` / `950` |

*(Unverified items: Marathi `mr` and Punjabi `pa` text translation, live browser audio STT/TTS across non-English locales, and dedicated security audit.)*

---

## Production Deployment (Render Backend + Hosted PostgreSQL + Vercel Frontend)

> **IMPORTANT:** Do **not** run hosted migration/seed commands against your local PostgreSQL database. Always set `DATABASE_URL` to the **new Render PostgreSQL External/Internal Connection String**.

### 1. Backend + Hosted PostgreSQL (Render)
1. Use [`render.yaml`](render.yaml) to provision:
   - `twiggy-genie-db` (managed PostgreSQL, database `twiggy_genie`)
   - `twiggy-genie-api` (FastAPI + `/mcp` Streamable HTTP, `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"`)
2. Set these Render environment variables (HTTPS only, restricted CORS):
   - `GEMINI_API_KEY` (secret)
   - `SECRET_KEY` (auto-generated random 32+ chars)
   - `PUBLIC_BASE_URL=https://<your-render-service>.onrender.com`
   - `FRONTEND_ORIGINS=https://<your-vercel-app>.vercel.app`
   - `MCP_ALLOWED_HOSTS=<your-render-service>.onrender.com,127.0.0.1:*,localhost:*`
   - `EVAL_TOKEN_ENABLED=false` (disabled by default in `render.yaml`; set to `true` in the Render Dashboard when running official competition evaluations), `EVAL_TOKEN_RATE_LIMIT_PER_MINUTE=60`
3. **Migrate & Seed the NEW Hosted Database (from local shell targeting `$env:DATABASE_URL`):**
   ```powershell
   $env:DATABASE_URL = "<YOUR_RENDER_POSTGRES_CONNECTION_STRING>"
   cd C:\Users\AdminTE\Documents\twiggy-genie\backend
   .\.venv\Scripts\alembic.exe upgrade head
   .\.venv\Scripts\python.exe scripts\seed_dataset.py
   ```

### 2. Frontend (Vercel)
1. Import the `frontend/` directory in Vercel (`vercel.json` handles SPA rewrites + security headers).
2. Set Vercel Environment Variable:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`
3. **Hosted live tests:** *Pending deployment.*

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/EVAL_REPORT.md`](docs/EVAL_REPORT.md), [`docs/JUDGE_DEMO_PLAN.md`](docs/JUDGE_DEMO_PLAN.md), and [`docs/TEST_LOG.md`](docs/TEST_LOG.md) for full details.
