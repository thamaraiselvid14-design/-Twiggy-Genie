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
cd C:\Users\AdminTE\Documents\twiggy-genie\backend
.\.venv\Scripts\pytest.exe -v
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/TEST_LOG.md](docs/TEST_LOG.md) for architecture details and exact recorded test results.
