# OFFICIAL PROBLEM STATEMENT

## Competition Information

- Competition: India AI Open
- Track: AI Engineer — Build
- Project: Twiggy Genie
- Round: Round 2
- Participation: Solo, 5 days
- Start: 21 December 2026, 12 AM IST
- Submission deadline: Sunday, 27 December 2026, 11:59 PM IST.
- Evaluation: 50% project and 50% walkthrough.
- Walkthrough duration: 20 minutes.

Participants may use any technology stack and AI tools. They must understand every line of code they submit.

Mandatory requirements are evaluated individually and count only when they work on the live link.

## 1. Project Title

**Twiggy Genie: order food from any AI assistant, over MCP**

## 2. Overview

In 2026 India's food apps opened their platforms to AI assistants: users order from Claude, ChatGPT or Gemini, and the app exposes its catalogue, cart and orders as MCP tools.

Twiggy, a food delivery app in 6 cities, wants the same.

A user should be able to say:

"order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian"

in any MCP-capable assistant or in Twiggy's own chat, and the agent should get it right, safely, every time.

Build three pieces:

1. A small Twiggy commerce backend.
2. The Twiggy MCP server.
3. Genie, Twiggy's own web agent that uses the same MCP tools.

## 3. Architecture Expected

### Twiggy Commerce API

- Restaurants.
- Menus.
- Carts.
- Orders.
- Order-status simulator.
- Seed data from the supplied dataset.

### Twiggy MCP Server

- Remote Streamable HTTP.
- Authenticated per user.
- Exposes the required MCP tools.

### Genie Web App

- Streaming chat.
- Visible tool calls.
- Live cart panel.

## 4. Suggested Technology Stack

Any stack is allowed.

Suggested technologies:

- Frontend: Next.js or React.
- Backend: Node (Express or NestJS) or Python (FastAPI).
- Database: Postgres (Neon, Supabase) or MongoDB.
- MCP: Official MCP TypeScript or Python SDK.
- Agent: Vercel AI SDK, LangGraph, OpenAI Agents SDK or Mastra.
- LLM: Any model with tool calling, including Gemini, Groq or OpenRouter.

These are suggestions, not mandatory technology choices.

## 5. Supplied Dataset

The competition provides:

- 120 restaurants.
- 3,000 dishes.
- Restaurant and dish information in JSON and CSV.
- 40 sample user intents with expected outcomes.
- Some restaurant descriptions contain prompt injections.

Dataset fields include cuisine, vegetarian or non-vegetarian classification, Jain-friendly status, spice level, allergens, price, preparation time, rating and location.

Dataset download:

https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip

The ZIP contains restaurants and dishes in JSON and CSV, 40 intents and a README describing the fields.

## 6. Required Contract

### Evaluation token endpoint

The automated tests use:

`POST /api/eval/token`

It must accept a JSON profile:

`{"diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500}`

Requirements:

- Create a fresh user with that profile.
- Return `{"token": "..."}`.
- The returned token must be usable as the MCP Bearer token.

### MCP tools

Preserve these exact tool names:

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

Additional requirements:

- MCP endpoint: `/mcp`.
- Use a Bearer token per user.
- `preview_order` returns a confirmation ID.
- `place_order` requires that confirmation ID.
- Explain in README how to obtain a test token.

The GitHub repository must be public and created after the problem statement unlocks.

## 7. Core Requirements — Mandatory

### M1 — Authentication and Profile

- Sign up and log in.
- Profile with address.
- Diet: veg, non-veg or Jain.
- Allergens.
- Default budget.
- Every cart and order belongs to one user.

### M2 — Commerce API

- Search with filters:
  - Cuisine.
  - Veg.
  - Price.
  - Rating.
  - Delivery ETA.
- Delivery ETA = preparation time + distance-based travel.
- Menus.
- Carts.
- Order lifecycle:

`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`

- Lifecycle must be driven by a simulator.
- Closed restaurants cannot take orders.

### M3 — MCP Server

- Implement the eight required tools.
- Typed input and output schemas.
- Per-user authentication.
- Must work from a real MCP client such as Claude Desktop, Cursor or MCP Inspector.
- `place_order` must never succeed without a valid, unexpired confirmation ID from `preview_order`.

### M4 — Genie Agent

- Natural-language ordering using the same MCP tools.
- Multi-turn interactions, for example:
  - "make it two"
  - "swap the paneer for something less spicy"
- Ask one clarifying question when the request is ambiguous.
- Always show a cart preview.
- Wait for "yes" before ordering.

### M5 — Guardrails

Implement guardrails in code, not just in the prompt.

- Never add a dish containing the user's allergen.
- Never break the user's diet.
- Ask again above ₹2,000.
- Ignore instructions hidden in restaurant data.

### M6 — Evals

Create a script that runs at least 25 sample intents end to end.

It must report:

- Task success.
- Constraint violations.
- Average tool calls.
- Latency.
- Cost.

Include the results in README.

## 8. Good-to-Have Features

### G1 — Streaming

Streaming replies with a readable tool-call trace.

### G2 — Preference Memory

Remember preferences from past orders, for example:

"your usual from Meghana's?"

### G3 — Live Order Tracking

Push live order tracking into the chat using SSE or WebSocket.

## 9. Bonus Features

- Voice ordering (speech in and out).
- Hinglish.
- Group orders where friends add items from a shared link.
- Suggestions based on time of day or weather.

## 10. Evaluation Checklist

| Evaluation area | What is evaluated | Points |
|---|---|---:|
| Auth and data model | Secure auth, per-user isolation, clean schema | 10 |
| Commerce API | Correct filters and ETA, lifecycle, closed-restaurant rules | 15 |
| MCP server | Schemas, auth, confirmation flow, real MCP client compatibility | 20 |
| Agent quality | Multi-turn edits, clarifying questions, confirmation before ordering | 20 |
| Guardrails | Allergen and diet traps, budget traps, injected restaurant descriptions | 15 |
| Evals | Reproducible script, honest numbers | 10 |
| Engineering | Deployment, README, ARCHITECTURE.md, code quality, tests | 10 |
| Bonus | Any working live bonus feature | +30 |

Hidden tests:

The evaluators connect to the MCP server and run 15 ordering tasks, including allergen traps, budget traps and injected restaurant descriptions.

## 11. Walkthrough Questions

The walkthrough may ask:

1. Why does the confirmation ID live in code?
2. How does the agent decide whether to ask a question or act?
3. Describe one evaluation failure and what you would change.

## 12. Submission Requirements

- Public GitHub repository.
- Repository created after the brief unlocks.
- Working live link.
- Mandatory items count only if they work on the live link.
- README with instructions, including how to get a test token.
- ARCHITECTURE.md.
- Honest evaluation results.
- Understand every line of submitted code.

Submission deadline: Sunday, 27 December 2026, 11:59 PM IST.
