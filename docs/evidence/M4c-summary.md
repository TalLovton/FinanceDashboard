# M4c summary: close the pre-deploy gaps (no AWS)

Date 2026-12-18 · Branch `feat/m4a-dynamo-lambdas` · Model Sonnet 5.5. Nothing was deployed, bootstrapped or called in AWS (D11); moto and `cdk synth` only. Not committed by Claude.

## Status per acceptance criterion
| Criterion | Status | Evidence |
|---|---|---|
| Pre-flight | **partial** | Branch correct. The tree was not clean: the M4b `infra/lib` repair (root `.gitignore` had `lib/`) was staged but uncommitted because the git hook blocks my commits. M4c sits on top of it. |
| Cloud upload path: presign constraints tested; no bytes through API Gateway | done | `tests/integration/test_cloud_upload.py`: policy pins bucket, exact key `inbox/h/<importId>`, content type, SSE, `content-length-range` = exact declared size, expiry ≤ 300 s; rejects unknown source (422), bad type (422), > 10 MB (413), 0 size, bad sha256, extra fields (household never from the client); multipart refused in cloud mode (409). |
| Local multipart unchanged; portal tests + smoke-relevant tests green | done | Contract tests unchanged except the route list; portal 137 tests (131 + 6 new). The manual M3c smoke was **not** re-run. |
| OpenAPI diff listed; `api.ts` regenerated; `check:api` green | done | Diff: **+1 path** `POST /v1/imports/uploads`; **+3 schemas** `UploadIn`, `UploadCreated`, `PresignedPost`; **+409** on `POST /v1/imports`. `npm run check:api` ok. |
| `MOCK_MODE` read and enforced; prod zips have no fixtures; fail-closed tested | done | `tests/integration/test_runtime_modes.py` (3 tests). `bash scripts/package_lambdas.sh --no-fixtures` → `build/lambda-prod`: `unzip -l` shows **0** `fixtures/` entries in owner, ingest and bank_sync (mock zips: 7). The three handlers import in a copy of the tree without `fixtures/`. |
| CDK assertions updated and green; synth dev + prod OK under scrubbed env | done | `npx jest`: **20 passed**. `cdk synth '*'` dev and prod: 2 stacks each, 0 warnings, no account-id-like numbers (`env -i`, throwaway `HOME`). |
| Python, hooks, portal, infra suites green | done | pytest **305 passed**; hooks passed=86 failed=0; portal 137 passed, typecheck clean; infra 20 passed. |

## What changed
- **Upload (cloud):** `POST /v1/imports/uploads` → `importId` + presigned POST (`services/adapters/cloud_uploads.py`, `S3Presigner`, `CloudUploads`; seam = `Backend.uploads`, set only by the Lambda). A `STAGED` item records source, size, sha256 and key. Local mode answers 409 `PRESIGNED_UPLOAD_UNAVAILABLE`.
- **Ingest = preview only:** S3 event on `inbox/<household>/<importId>` → checks the object against the announced size and sha256 (`HASH_MISMATCH`), builds the preview, writes job `JOB#<importId>` status `needs_review`, stage `preview`. It never commits. The old `inbox/<source>/<file>` shape is gone (`BAD_KEY`).
- **Commit stays the owner's explicit step:** preview and commit run in the Owner Lambda reading the object from the recorded key; the object is deleted once decided (D9).
- **MOCK_MODE:** `services/config.py` (`MOCK_MODE` default true; `false` refuses `FIXTURES_DIR` and the `OwnerSubs` placeholder), `services/runtime.py` (`read_catalog` from `H#h#SOURCES`, as-of = today in Asia/Jerusalem, refuses fixtures in the package or an empty catalog).
- **Portal:** `services/uploads.ts` (announce, post to storage with `postFormToStorage`, poll the job, fall back to multipart once if the API has no presigned upload), wired into `useImportFlow`.
- **CDK:** Owner S3 actions Put/Get/Delete on `inbox/*` only (no `staging/`); Ingest `GetObject` on `inbox/*` only; bucket CORS (POST, exact origins; dev adds localhost); default zip dir `build/lambda-prod` when fixtures are off.

## Decisions and deviations
1. **Route:** the task said `POST /v1/imports` takes the JSON body in cloud mode. I added the additive `POST /v1/imports/uploads` instead of making one route serve two content types (it would have rewritten the existing multipart schema). The old route returns 409 in cloud mode.
2. **No `fileName` in the request:** the type comes from `contentType` (csv or xlsx only), which also keeps names out of the API.
3. **Owner keeps Get/Delete** on `inbox/*` (the task said it might lose staging get/delete): commit needs the bytes and D9 needs the delete.
4. **Stricter size pin:** `content-length-range` is the exact declared size, not just ≤ 10 MB.
5. **Bug fixes found on the way:** `DynamoTable.query` failed without a sort-key condition (unused `#sk`); `services/owner/app.py` built the fixture-backed demo app at import time, which would break a no-fixtures zip, so `app` is now lazy (`__getattr__`); `test_logging_privacy` was flaky (~7%) because random trace ids can contain an amount like `300`: trace ids are masked now. It failed once more in a 60-run loop and not in 230 further runs, so a small residual flake may remain.
6. The `MOCK_MODE` env var is now actually read (M4b only set it).

## Not proven / open
- The presigned POST was verified by inspecting its signed policy, and the upload was simulated by `put_object`. moto does not enforce POST policies, and S3 CORS is unverified against a real browser.
- Hash integrity is checked in Ingest; a client that skips the job and calls `preview` directly is still protected by the `previewVersion` match but not by the announced sha256.
- Real-data mode needs `SRC#` items written by hand (no API or script yet) and the first prod deploy has not been rehearsed.
- Reserved concurrency 1, API Gateway JWT audience behaviour and IAM evaluation remain unproven without an account.
- Staged items in `STAGED` for abandoned uploads expire by TTL (1 day); the file by the bucket lifecycle (1 day).

## Proposed commits (owner runs them)
1. `fix(m4b): track infra/lib (root .gitignore ignored lib/)`: already staged: `infra/.gitignore`, `infra/lib/*`, `M4b-summary.md`.
2. `feat(m4c): presigned upload, preview-only ingest, MOCK_MODE real-data path, CDK/IAM/CORS updates`: everything else.
