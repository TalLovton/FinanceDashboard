# M4a summary: DynamoDB adapter and Lambda handlers (no AWS)

Branch `feat/m4a-dynamo-lambdas`. Nothing was deployed, uploaded or called in AWS (D11). Not committed by Claude; the owner commits, pushes and opens the PR.

## What was built
- `services/adapters/dynamo_table.py`, `dynamo_repo.py`: `DynamoRepository` implements every port in `services/domain/ports.py` on one table. Query only, paginated, strongly consistent; integer agorot only. Key map: `docs/contracts/dynamodb-keys.md`.
- `services/adapters/projection_store.py`: versioned dashboard pages, manifest, conditional `CURRENT` pointer swap; reader refuses mixed versions.
- `services/adapters/object_store.py` (local + S3), `dynamo_owner_store.py`; `services/owner/store.py` now exposes `OwnerStorePort` (dataclasses instead of `sqlite3.Row`); `services/owner/backend.py`; `create_app(settings, backend=None)` keeps the SQLite default.
- Owner Lambda: `services/owner/lambda_handler.py` (Mangum), claims policy in `services/owner/auth.py` (`ClaimsPolicy`: `token_use=access`, `client_id`/`aud`, `exp`, optional `iss`, `sub` on the owner allowlist; 401 for missing or invalid claims, 403 for a valid token not on the allowlist). Closes the M2 gap "any valid token maps to the household".
- `services/ingest/{pipeline,handler}.py`, `services/bank_sync/handler.py` (off by default, `FakeBank` only), `services/config.py` (environment only, errors name the variable, never a value), `services/runtime.py` (cold-start wiring).
- `scripts/package_lambdas.sh`: one zip per function, uploads nothing.

## Checks actually run
- `uv run pytest -q`: **293 passed** (203 before M4a). The OpenAPI snapshot test and all M2 tests are unchanged and green.
- Parity: `tests/integration/test_repo_parity.py` runs the same port, engine (T01 to T10 style fixture import, delta, re-import, manual override) and snapshot comparisons on SQLite and Dynamo (moto); `test_owner_store_parity.py` does the same for the owner store.
- `tests/integration/test_dynamo_versioning.py`: pointer swap, stale expectation conflict, crash between pages and swap, mixed-version refusal, a crash at 3 different points of an import followed by a retry that converges to the same ledger as a clean run.
- `tests/unit/test_owner_lambda_auth.py` (allowlist, wrong client/aud, wrong `token_use`, expired, missing claims, header ignored in claims mode); `tests/integration/test_ingest_handler.py` (event to new version, re-delivery no-op, same file new etag, bad file keeps previous version, bad keys, logs, owner Lambda end to end through Mangum on moto); `tests/unit/test_bank_sync_disabled.py` (no AWS client created when disabled; ingest and bank_sync import without fastapi/mangum/starlette).
- `bash tests/hooks/test_hooks.sh`: passed=86 failed=0. Portal `npm run typecheck` clean (portal code unchanged in M4a; the full portal suite was not re-run).
- Greps: no `Scan` API use in `services/` (the only hits are a comment and the Query parameter `ScanIndexForward`); no `float` in `services/adapters/`; no `boto3` under `services/domain/` (boto3 appears only in `services/runtime.py` and `services/adapters/dynamo_table.py`).
- `bash scripts/package_lambdas.sh` (arm64, python3.12, boto3 left to the runtime): owner 3,383,623 bytes zip (about 11 MB unzipped), ingest 304,240 bytes (about 1.5 MB), bank_sync 53,525 bytes (about 0.2 MB). This step downloaded wheels from the package index; no AWS call.

## How "no AWS calls" was verified
Dummy credentials and region via the integration `conftest.py`; a guard patches `socket.connect` so any non-loopback connection fails the test; AWS is simulated by moto only; the bank-sync test fails if `runtime.boto_client` is ever called while disabled. This shows the tests make no real call; it is not a proof about a deployed stack.

## What moto could not prove
IAM and least privilege, real throttling and conditional-write contention under concurrency, TTL deletion timing (expiry is checked on read as well), S3 event delivery semantics and ordering, API Gateway authorizer behaviour (the claims shape follows the HTTP API JWT authorizer, unverified against a real one), Lambda cold start and memory. M4b/M5 must check these.

## Deviations and notes
1. The task file `docs/tasks/M4a-...md` was untracked at start.
2. M3c owner smoke: the owner said "smoke approve" without per-step results; recorded as approval only in `M3c-summary.md`.
3. **Every new projection version rebuilds pages for all ledger months**, not only changed ones: pages embed `dataVersion` and prior-period data, so reusing old pages would mix versions. `months_to_rebuild()` is the seam to narrow this later.
4. New dependencies: `boto3` (runtime) and `moto[dynamodb,s3]` (dev) only (their transitive packages are in `uv.lock`).
5. Mock mode stays on: the Lambdas take sources, coverage and as-of date from the synthetic fixture manifest (`services/runtime.py`) until the owner defines real sources. Fixtures ship in the zips.
6. Retry safety relies on deterministic ids (uuid5 from the file hash) and the `FILE#` marker written last. Known limit: after crash and retry the recorded counts of an import may show an update as "unchanged".
7. The privacy log check for the Owner Lambda reuses the M2 test (same app); ingest has its own log test; bank_sync logs only operation id, status and timing. I did not build one parametrized test over all three handlers.
8. Old projection versions are not cleaned up (later task). Owner `POST /v1/imports` still stages through the owner process (multipart); presigned upload is not part of M4a.

## Owner actions
Review and commit; open the PR. Then "M4a ready"; M4b (CDK stacks, no deploy) follows.
