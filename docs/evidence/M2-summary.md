# M2 summary: Owner API contract and local FastAPI service

Branch: `feat/m2-owner-api` (from `feat/m1-data-engine`; rebase onto `main` after the M1 PR merges). Not committed.

## What was built
- `services/owner/`: `app.py` (factory + routes), `auth.py` (bearer verifier seam, `FakeVerifier`, household derived from `sub`), `errors.py` (one envelope, `X-Trace-Id`), `idempotency.py`, `store.py` (idempotency keys, staged uploads, jobs), `paging.py` (HMAC-signed cursor), `schemas.py`, `settings.py`, `demo.py` (seed from synthetic fixtures), `lambda_handler.py` (Mangum stub), `export_openapi.py`.
- `docs/contracts/owner-api.openapi.json` (OpenAPI 3.1, frozen by a snapshot test) and `docs/contracts/README.md`.
- D14 added to `docs/00-Decisions.md`.
- Dependencies: `fastapi`, `mangum`, `python-multipart` (runtime); `uvicorn`, `httpx` (dev). The last two beyond the task list (multipart upload and `TestClient`) were approved with the plan.

## Tests (written first)
- First failure before any implementation: collection error `ModuleNotFoundError: services.owner.app`, 0 tests ran.
- `tests/contract/`: 29 tests, all passing. Full suite 203 passed (run before a final float-to-int tweak in the idempotency TTL; the 29 contract tests were re-run after it and pass). Hook tests: 86 passed, 0 failed.
- Covered: 401 on every `/v1` route and wrong token; route table; OpenAPI 3.1 snapshot and bounded integer money; dashboard validates against the snapshot schema and matches T03 values from `fixtures/expected.json`; stale `version` gives 409; PATCH If-Match 412/409/200; idempotency replay and mismatch; sync 409 `BANK_DISABLED`; import upload, preview, commit, job complete and `dataVersion` change (T09, including re-commit idempotency); upload size/type limits; row errors by row number; logging privacy (no merchants, amounts, token or file name in logs).

## Checks
- `grep -w float services/*.py`: no matches. No `fastapi` or `sqlite3` import in `services/domain`.
- `services.owner.lambda_handler` imports cleanly. No AWS calls, no secrets in the repo (tests generate their own tokens).

## Not done / deviations (owner to review)
- `PATCH` with `reviewDecision` returns `501 NOT_IMPLEMENTED` (domain has no review-decision persistence).
- `/v1/export` and `/v1/imports/{id}/revert` are omitted (out of scope per the task).
- T10 over HTTP: the PUT and the unchanged December plan are tested, but January's budget cannot be read through the dashboard because the domain rejects future months (API returns `422 FUTURE_MONTH`). January math stays covered by the domain unit tests.
- Live `uvicorn` smoke run was not done: the repo hook blocked the command that set a dev token env var. Needs owner approval; the TestClient tests cover the same routes.
- Mutating routes run in a single event-loop thread on one SQLite connection (`check_same_thread=False`); fine locally, to be revisited for Lambda.

## Owner actions
1. Review and commit (git writes are hook-gated). 2. Optionally approve the live uvicorn smoke test. 3. After the M1 PR merges, rebase this branch onto `main`.
