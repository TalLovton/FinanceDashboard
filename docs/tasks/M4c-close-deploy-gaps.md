# Task M4c · Close the pre-deploy gaps found in M4b (still no AWS)

Status: **Ready to run** · Milestone: M4 (P3), part 3 (last) · Team: Backend + Unit Testing
Skills: `senior-backend-dev`, `unit-testing` · Model: **Sonnet** (Plan mode for the plan). `test-runner` for runs.
D11 still applies: no AWS account, no credentials, no deploy, no AWS calls. moto + `cdk synth` only.

## Pre-flight (owner)
1. M4b committed and pushed on `feat/m4a-dynamo-lambdas` (all M4 stays on this branch; one PR at the end).
2. Claude Code: `/clear`. First action: `git status` + `git branch --show-current`; **stop and report** if not clean (task file excepted) or not on `feat/m4a-dynamo-lambdas`.

Read first: `docs/evidence/M4a-summary.md`, `docs/evidence/M4b-summary.md` ("Open items", "What synth cannot prove"), `docs/02-Engineering.md` API table (imports rows), `services/owner/app.py`, `services/runtime.py`, `services/ingest/`, `infra/lib/*.ts`.

## Scope (exactly the three M4b open items)

### 1. Import upload path: presigned upload (fixes the 6 MB API limit vs 10 MB import limit)
- `POST /v1/imports` (cloud mode): body `{sourceId, sha256, sizeBytes, contentType}` → returns `importId` + a **presigned S3 PUT** (or POST policy) for key `inbox/<household>/<importId>`, expiry ≤ 5 min, content-length range ≤ 10 MB, content-type pinned. The browser uploads directly to S3; the API never sees the bytes.
- Local/dev mode keeps the existing multipart path (SQLite + local object store) so M3 tests and the smoke keep working. One `UploadStrategy` seam chooses; the OpenAPI change is additive and versioned (update the snapshot deliberately, list the diff in the summary). Regenerate `portal/src/models/api.ts` and add the S3-upload step to `useImportFlow` behind the same seam (mocked in tests).
- S3 `ObjectCreated` on `inbox/` → Ingest **preview only** (writes preview + job `needs_review`); `POST /v1/imports/{id}/commit` then commits (idempotent, `Idempotency-Key`). This keeps "preview → explicit confirm" (02 item 4) in cloud mode.
- IAM in CDK: Owner role gets `s3:PutObject` signing rights on `inbox/*` only (presign) and loses `staging/*` get/delete if no longer needed; Ingest keeps `GetObject` on `inbox/*`. Update assertion tests.

### 2. Real-data runtime path behind a guard
- `services/runtime.py` reads `MOCK_MODE` (default **true**). When true: current fixture wiring. When false: sources and coverage come from the table (Source items), never from fixtures; fixtures must not be importable in that mode (packaging excludes `fixtures/` for prod zips).
- Cold start **fails closed** if `MOCK_MODE=false` and any fixture path is configured, or if the owner allowlist is empty.
- Tests for both modes (moto).

### 3. Ingest producer
Resolved by §1 (the presigned upload is the producer of `inbox/`). Add an end-to-end moto test: presign → put object → S3 event → preview job → commit → new `dataVersion` → dashboard via Mangum shows it (T09 path in cloud mode).

## Acceptance criteria
- [ ] Pre-flight passed.
- [ ] Cloud upload path: presign constraints tested (size, type, expiry, key prefix per household); no bytes through API Gateway in cloud mode.
- [ ] Local multipart path unchanged; portal tests + smoke-relevant tests green.
- [ ] OpenAPI diff listed; `api.ts` regenerated; `check:api` green.
- [ ] `MOCK_MODE` read and enforced; prod zip has no fixtures (show listing); fail-closed cold start tested.
- [ ] CDK assertions updated and green; `cdk synth` dev + prod still OK under scrubbed env.
- [ ] Python, hooks, portal, infra suites green (counts).

## Definition of Done
Evidence in `docs/evidence/M4c-summary.md`. Owner commits + pushes, then opens the single M4 PR `feat/m4a-dynamo-lambdas` → `main`. P3 (code) complete; next M5 QA.
