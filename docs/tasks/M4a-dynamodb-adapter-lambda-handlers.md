# Task M4a · DynamoDB adapter + Lambda handlers (cloud-ready code, no AWS account)

Status: **Ready to run after the M3c smoke passes** · Milestone: M4 (P3), part 1 of 2 · Team: Backend (+ Unit Testing)
Skills: `senior-backend-dev`, `unit-testing` · Model: **Opus in Plan mode** (data layout + idempotency + versioning), then **Sonnet** to execute. `test-runner` for all runs.
D11 applies: no AWS account, no credentials, no deploy, no network calls to AWS. Everything runs against local fakes.

## Pre-flight (owner, before starting this task)
1. M3 (`m3_portal`) committed, **pushed**, PR merged to `main`; M3c smoke recorded in `docs/evidence/M3c-summary.md`.
2. `git switch main && git pull`
3. `git switch -c feat/m4a-dynamo-lambdas`
4. Claude Code: `/clear`. First action: `git status` + `git branch --show-current`; **stop and report** if not clean or wrong branch. Do not continue on a dirty tree.

Read first: `docs/00-Decisions.md` (D6, D9, D11, D12), `docs/02-Engineering.md` "תכנון נתונים" (DynamoDB keys table) + "הגנות, פרטיות ותפעול" items 2, 3, 5, 6, `docs/03-AWS.md` (whole, for later context only), `services/domain/ports.py`, `services/adapters/sqlite_repo.py`, `services/owner/{auth,store,idempotency,settings}.py`.

## Scope

### 1. `services/adapters/dynamo_repo.py`
- Implements every protocol in `ports.py` (and the Owner API store/idempotency needs) on **one table** (D6: single ledger table, also holding summaries; no projection table in v1) using the key design from 02 "תכנון נתונים" (`H#h#M#yyyy-mm / TX#date#uuid`, `H#h#S#s / EXT#digest`, `H#h#JOBS / JOB#uuid`, `H#h#PLAN / MONTH#yyyy-mm`, etc.). Document the final key map in `docs/contracts/dynamodb-keys.md`.
- **Query only, never Scan.** Pagination with `LastEvaluatedKey`.
- Idempotent writes: conditional puts (`attribute_not_exists`), small batches, retry-safe by operation id; no assumption that a whole file fits one transaction (02).
- Versioning: write version pages first, then **conditional pointer swap** to CURRENT; never publish a summary built from mixed versions (02).
- Money stays integer agorot (DynamoDB `N`), no `float` and no `Decimal` leaking out of the adapter.
- `boto3` is a runtime dependency of the adapter only (domain still imports nothing from AWS). Tests use **`moto`** (dev dependency, in-memory, no network). If moto cannot model something (e.g. a condition), say so and cover it with a focused fake.

### 2. Contract parity
- A shared repository test-suite (parametrized fixture) runs the **same** ledger/plan/snapshot tests against SQLite and Dynamo(moto). T01–T10 engine-level tests must pass on both.

### 3. Lambda handlers (D6: three functions, least privilege)
- `services/owner/lambda_handler.py`: Mangum wrapping the FastAPI app with a **Cognito JWT verifier** seam: claims come from API Gateway HTTP API JWT authorizer context (`requestContext.authorizer.jwt.claims`); the app re-checks `token_use`, `client_id`/`aud`, `exp`, and that `sub` is in the **owner allowlist** from config (closes the M2 note: today any valid token maps to the household). No access to bank secrets.
- `services/ingest/handler.py`: S3 `ObjectCreated` event → preview/commit pipeline → recompute changed months only → new version → pointer swap. Async, idempotent on re-delivery (same object key + etag = no-op).
- `services/bank_sync/handler.py`: **disabled by default** (env flag), FakeBank provider only, feeds the same ingest pipeline; returns `BANK_DISABLED` when off. No real bank code, no secret read when disabled.
- Config only via environment variables (table name, bucket name, allowlisted subs, flags); no secrets in code or env defaults. Settings validated at cold start.
- Logging per 02 item 6: operation id, timing, counts, status codes only. Reuse the M2 privacy log test for all three handlers.

### 4. Packaging check (local)
- A script `scripts/package_lambdas.sh` building one zip per function (dependencies via `uv export` + `pip install --target`), reporting sizes. Owner API zip must include only what it needs (no openpyxl if not required, etc.). Do not upload anywhere.

## Tests first
- `tests/integration/test_repo_parity.py` (SQLite vs moto, same suite).
- `tests/integration/test_dynamo_versioning.py` (pointer swap, mixed-version prevention, retry of a half-written import).
- `tests/unit/test_owner_lambda_auth.py` (allowlist, wrong aud, expired, missing claims → 401/403).
- `tests/integration/test_ingest_handler.py` (event → new version; duplicate delivery no-op; bad file → job failed, previous version kept).
- `tests/unit/test_bank_sync_disabled.py`.

## Acceptance criteria
- [ ] Pre-flight passed on a clean tree.
- [ ] Same repository test-suite green on SQLite and Dynamo(moto); no `Scan` in code (grep shown).
- [ ] Owner sub allowlist enforced and tested.
- [ ] Three handlers with least-privilege-friendly boundaries (state what each touches); bank sync disabled by default.
- [ ] Package sizes reported; no AWS calls made (state how verified).
- [ ] No `float`; domain imports no boto3 (grep shown). Python + hooks + portal checks green.
- [ ] New deps listed: `boto3` (runtime, adapter/handlers), `moto` (dev). Nothing else without asking.

## Definition of Done
Evidence in `docs/evidence/M4a-summary.md`; owner commits, pushes, PR; "M4a ready". M4b (CDK stacks, `cdk synth` + assertions, cost worksheet) follows.
