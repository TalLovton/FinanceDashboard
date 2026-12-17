# Task M2 · Owner API: OpenAPI 3.1 contract + local FastAPI service

Status: **Ready to run** · Milestone: M2 · Team: Backend (+ Unit Testing for contract tests)
Skills: `senior-backend-dev`, `unit-testing` · Model: **Sonnet** (Plan mode for the plan; Opus not required: no new money math). `test-runner` for all runs.
Session: `/clear`. Branch `feat/m2-owner-api` from `main` after the M1 PR is merged. Do NOT commit or push. Summary: `docs/evidence/M2-summary.md` (template).

Read first: `docs/00-Decisions.md` (D6, D12), `docs/02-Engineering.md` section "חוזה ה־API של הבעלים" + items 3, 4, 6 of "הגנות, פרטיות ותפעול", `docs/contracts/dashboard-snapshot.schema.json`, `services/domain/snapshot.py`, `services/domain/ports.py`.

## Principles
- **Thin adapter.** `services/owner/` only translates HTTP ↔ domain. No business logic, no SQL, no money math in routes. Domain stays framework-free.
- **Contract frozen.** The generated OpenAPI 3.1 is written to `docs/contracts/owner-api.openapi.json` and a snapshot test fails on any unintended change (D12).
- **Local only.** Runs with `uvicorn` against the SQLite adapter and synthetic fixtures. No AWS, no S3, no Cognito, no Mangum handler wiring beyond a stub `services/owner/lambda_handler.py` (import-safe, not deployed).
- Runtime dependencies added now: `fastapi`, `mangum`, `uvicorn` (dev group for uvicorn). Pin via `uv.lock`. Nothing else without asking.

## Scope

### 0. Record decision D14 (owner-approved 2026-12-17)
Add row D14 to `docs/00-Decisions.md`, written in Hebrew in the same style as the other rows, date 17.12.2026. Content: "Subscription warnings are detected only in the categories subscriptions, unclassified and other (constant `SUB_ELIGIBLE_CATEGORIES`). Recurring rent, groceries, fuel, dining and shopping are never flagged as subscriptions."

### 1. Auth seam (no real auth yet)
- `services/owner/auth.py`: dependency `current_owner()` that validates a bearer token via an injected verifier. Local mode uses `FakeVerifier` accepting one static dev token from env `OWNER_DEV_TOKEN` (never committed; test fixtures generate their own). Household id is derived server-side from `sub`; **never** read from client input.
- All `/v1` routes require it → 401 without/invalid token.

### 2. Endpoints (v1 scope for local mock)
| Route | Behaviour |
|---|---|
| `GET /v1/dashboard?month&sourceId&cardId&version` | returns `build_snapshot(...)`; response model generated from / validated against `dashboard-snapshot.schema.json` |
| `GET /v1/transactions?from&to&category&sourceId&cursor` | page ≤ 50, opaque `nextCursor` (signed or base64 of stable sort key, not an offset the client can tamper with to reach other data) |
| `PATCH /v1/transactions/{id}` | body `categoryOverride` or `reviewDecision`; requires `If-Match: <revision>` → 412 if missing, 409 on mismatch; uses `apply_manual_override` |
| `PUT /v1/plan/{month}` | P, S, `allowDeficit`; `Idempotency-Key` required; returns plan + version (T10 behaviour) |
| `POST /v1/imports` | multipart file + `sourceId`; size limit; returns `importId`; stores bytes in local temp dir (stand-in for private S3) |
| `POST /v1/imports/{id}/preview` | runs M1a preview; returns counts, 10-row sample, row errors |
| `POST /v1/imports/{id}/commit` | `previewVersion`, `allowPartial`; `Idempotency-Key`; runs synchronously locally but returns `202` + `jobId` to keep the async contract |
| `GET /v1/jobs/{id}` | `queued/running/needs_review/complete/failed`, stage, dataVersion |
| `POST /v1/sync` | always `409 BANK_DISABLED` in v1 (D6) |
- Out of scope now: `/v1/export`, `/v1/imports/{id}/revert` (document as `501` in OpenAPI or omit with a TODO in the summary).

### 3. Cross-cutting
- **Errors:** one envelope `{ "error": { "code", "message", "traceId" } }`; random `traceId` per request (also response header `X-Trace-Id`). English codes; no Hebrew in the API.
- **Idempotency:** same key + same body → same response, no second write; same key + different body → `409 IDEMPOTENCY_MISMATCH`. Keys stored in SQLite with TTL field.
- **Logging:** only trace id, route, status, duration, counts. Never amounts, merchants, bodies, tokens or headers. Add a test that captures logs during a dashboard + import call and asserts no merchant/amount strings appear.
- **Untrusted input:** file names and merchant text treated as data; responses JSON only (no HTML).
- **Money:** integer agorot in every schema (`type: integer`, `maximum: 9007199254740991`).

### 4. Contract tests (`tests/contract/`)
- OpenAPI snapshot test (regenerate → diff against `docs/contracts/owner-api.openapi.json`).
- Dashboard response validates against `dashboard-snapshot.schema.json` and reproduces T03 numbers via HTTP.
- Auth: 401 on every `/v1` route without token (parametrized over the route table).
- PATCH If-Match 412/409/200 path; idempotency replay/mismatch; sync 409; import flow preview → commit → job complete → dashboard `dataVersion` changes (T09 via HTTP).
- Use FastAPI `TestClient` (httpx); no network.

### 5. Dev ergonomics
- `uv run uvicorn services.owner.app:app --reload` serves the API with a fresh SQLite seeded from fixtures (`--seed-demo` flag or env).
- `docs/contracts/README.md`: how to regenerate the OpenAPI file and that the frontend (M3) generates its TS types from it.

## Acceptance criteria
- [ ] Plan approved before code; contract tests written first (first failing counts recorded).
- [ ] `owner-api.openapi.json` (OpenAPI 3.1) committed; snapshot test green.
- [ ] All routes above implemented or explicitly 501/omitted with reason; 401 test covers all.
- [ ] Dashboard via HTTP matches T03; import flow via HTTP proves T09.
- [ ] Logging privacy test green.
- [ ] `services/domain` still imports no fastapi/sqlite3 (grep shown); no `float` in `services/`.
- [ ] Full suite + hook tests green via `test-runner`.
- [ ] No AWS, no deploy, no real token or secret in repo.

## Definition of Done
Evidence in `docs/evidence/M2-summary.md`; owner commits; "M2 ready" to the Team Lead. After M2 the contract is frozen and M3 (design system + portal) starts against it.
