# M5 acceptance report (local, D11: no AWS)

Date 2026-12-18 · branch `M5-qa` · Mode B of `senior-qa`. Everything below was run in this session; nothing is claimed that was not run. The synthetic fixture verifier is a data check and is not counted as a product test.

## 1. Suites actually run (final state)
| Suite | Command | Result |
|---|---|---|
| Python | `uv run pytest -q` | **365 passed** (was 305) |
| Hooks | `bash tests/hooks/test_hooks.sh` | passed=86 failed=0 (test-runner agent) |
| Portal unit | `npm test` | **149 passed**, 20 files (was 137) |
| Portal static | `tsc --noEmit`, `npm run lint`, `check:api`, `check:ds` | all clean / ok |
| Infra | `npx jest` (scrubbed env) | **21 passed** (was 20) |
| End to end | `npx playwright test` (Chromium, local API + Vite) | **19 passed** |
| Flake proof | `test_logging_privacy` + export log test, 500 consecutive runs | 500 / 500 (an earlier 200-run loop failed 2/200 and exposed a second random source, see summary) |
Not re-run after the final edits: `cdk synth` (the only infra change is one CORS header, covered by Jest). Not run at all: anything needing AWS.

## 2. T01–T10
| Id | Result | Evidence |
|---|---|---|
| T01 | PASS | `unit/test_ledger_identity::test_t01_*`, `unit/test_preview_fixtures::test_t01_*` |
| T02 | PASS | `unit/test_ledger_identity::test_t02_*`; new overlap test |
| T03 | PASS | pytest + `e2e/01-dashboard` (screen equals API equals `expected.json`) |
| T04 | PASS | `unit/test_reconciliation::test_t04_*` |
| T05 | PASS | pytest + `e2e/01-dashboard` |
| T06 | PASS | `unit/test_warnings::test_t06_*`; e2e shows the lights |
| T07 | PASS | `unit/test_top_expenses`; e2e shows eight rows, rent first |
| T08 | PASS after fix | the surplus "עודף חשבונאי" and income vs plan were not on screen; added to the savings card (found by e2e) |
| T09 | PASS | `contract/test_imports`, `e2e/06` (double click = one commit; same file again = no change) |
| T10 | PASS after fix | the form for a new month started empty; it now starts from the plan in force (found by e2e) |

## 3. Edge cases (see `M5-gap-analysis.md` for the full table)
Added and passing: accounting date from an instant (host in another zone, both clock changes), commit refused with row errors until `allowPartial`, overlapping week import, full cancellation, partial refund next month, savings withdrawal, foreign currency never converted, parallel plan edits (409 with `If-Match`), connection lost (idempotent replay), export formula guard, export restore round trip (pytest, API level).
Known limits, not tests: Windows-1255 is reader-only (owner decision), installments and debit+credit in one row wait for the real bank format, duplicate-review decision and import revert are not built (owner decision), retroactive plan change overwrites without a confirmation (owner did not answer; left as is).
N/A until deploy: remote access with the Mac closed, revoked authorization, rate-limit behaviour, cloud pagination timeouts, AWS budget, real-phone check, CORS from a real browser to S3, IAM evaluation, JWT audience.

## 4. Performance (local, not cloud)
50 cold-browser opens of the dashboard: p50 426 ms, p95 435 ms, max 456 ms against the 3 s target. Vite dev server plus in-memory API on one machine; no network, no Lambda, no DynamoDB. `perf-local.json`. This says nothing about cloud latency.

## 5. Display
30 screenshots (5 pages × 360/768/1280 × light/dark) in `screens/`, synthetic data. Axe: no violations on any of them. No sideways scroll, RTL set, no console warnings or errors.

## 6. Go / no-go: file version, private (05 delivery conditions)
| Condition | State |
|---|---|
| T01–T10 | met (local) |
| Classification and external card tests | met |
| Mobile usability | met in a 360 px browser; **owner to try a real phone** |
| Export and restore | met: export (BOM CSV, guarded), restore = per-source re-import, tested; restored export ids differ from the originals (raw external ids are never stored), so restore targets an empty store |
| AWS budget configured | not testable here; CDK declares it, the console step is the owner's |
| Private data only | repo grep below |

**Code side: GO for the file version.** Deployment stays blocked by D11. Residual risks: everything in "N/A until deploy"; owner-visible limits above.

Grep of this branch's new files for account ids, emails and tokens: see M5-summary.md.
