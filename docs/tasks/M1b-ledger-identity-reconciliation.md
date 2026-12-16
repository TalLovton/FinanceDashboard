# Task M1b · Ledger, identity/dedupe, settlement reconciliation, categorization

Status: **Approved workflow, ready to run** · Milestone: M1 (P1 data engine), part 2 of 3
Teams: Unit Testing (tests first) → Backend · Skills: `unit-testing`, `senior-backend-dev`
Recommended model: **Opus in Plan mode** for the plan (money and identity rules), then **Sonnet** to execute. Use the `test-runner` subagent for every test run (restart Claude Code first so `.claude/agents/` loads; as the first step, use `test-runner` to run the current suite and report whether it was available).
Session rules: `/clear` first. Branch: `feat/m1b-ledger` from `main` (after the M1a commits are merged). Do NOT commit or push. Summary: `docs/evidence/M1b-summary.md` using `docs/evidence/TEMPLATE-summary.md`.

Read first: `docs/00-Decisions.md` (D4, D5, D6), `docs/02-Engineering.md` sections "תכנון נתונים" and "יבוא קבצים והיסטוריה" (items 4–6, 5א, 5ב), `docs/05-Acceptance.md` (T01, T02, T04, T09, edge cases "זהות" and "סיווג"), `fixtures/manifest.json`, and the M1a code in `services/domain` and `services/imports`.

## Scope

### 1. Repository interfaces + SQLite (`services/domain/ports.py`, `services/adapters/sqlite_repo.py`)
- Protocols (typing.Protocol) for: `TransactionRepository`, `ImportRepository` (file hash, import records), `RuleRepository` (merchant rules + manual overrides), `PlanRepository` (stub only, used in M1c).
- SQLite implementation using stdlib `sqlite3` only; schema created in code with a `schema_version`. In-memory DB for tests, file DB under `.local/` for the demo (already git-ignored via `*.sqlite`; verify).
- Domain code depends only on the protocols, never on sqlite3.
- Internal ids: random UUID per transaction; `sourceRefHash` = SHA-256 of (source_id, external_id); store `revision` per transaction.

### 2. Import commit and identity (`services/domain/ledger.py`)
- `commit_import(preview, repo, clock) -> ImportResult` (counts: new, updated, unchanged, rejected, pending_review).
- **File-level idempotency:** same `file_sha256` for the same source → no-op result, no new rows (T02).
- **Strong identity:** (household, source, external_id) → same transaction. Re-import in any order never duplicates (T02, both files, reversed order).
- **Status change:** pending → posted with the same identity updates the row and bumps `revision` (no duplicate).
- **Two legitimate identical charges** with different external ids are both kept (T02 restaurant pair) and flagged as a duplicate candidate (input for the M1c warning), never auto-deleted.
- **Weak fingerprint** (merchant normalized, date, amount, installment no.) is used only to find candidates when external id is missing; ambiguous matches go to `pending_review`, never auto-merged.
- Delta import (T09): `delta.csv` adds exactly 1 row → 32 total; repeating it adds 0.

### 3. Settlement reconciliation (`services/domain/reconciliation.py`)
- A checking-account `settlement` row matches a card cycle by (account, issuer/source, cycle, currency) and the cycle's net = expenses − refunds.
- T04: the 660 ₪ settlement on 10.12 matches cycle C1-11. Settlement counts in **cash flow only**, never as an expense.
- Mismatch → visible gap in agorot (`ReconciliationResult.gap_agorot`), never absorbed into "other".
- Settlement with no card detail → status `unmatched_no_detail` ("חיוב ללא פירוט" in UI later); mark the month's expenses as partial.
- Card cycle C1-12 is not yet settled (manifest note): it must show as open, not as an error.

### 4. External (non-bank) card rows — D5 / 02 item 5א
- Checking rows whose normalized merchant matches the configured external-card issuer alias (configured value, default pattern for "מקס איט פיננסי") are classified as **direct expense**, category `external_card`, by posting date; they are NOT settlements and are never matched to a cycle.
- The fixtures do not contain such rows: build them in-test as synthetic data.

### 5. Categorization (`services/domain/categorize.py`) — D4
- Stable English category codes: `housing, groceries, dining, transport, subscriptions, shopping, external_card, other, unclassified` (Hebrew labels belong to the frontend copy module, not the domain).
- Order: **manual override** > **source category** > **merchant rule** (normalized merchant) > `unclassified`. Manual override always wins and is saved as a rule applied to future transactions of the same normalized merchant.
- Merchant normalization: trim, collapse spaces, strip RTL marks/punctuation, case-fold Latin; deterministic and unit-tested.
- Re-import or sync never overwrites a manual category.
- No AI anywhere in categorization.

### 6. Import security leftovers from M1a (docs/02 item 2)
- xlsx: reject macro-enabled content (`vbaProject.bin` in the zip / `.xlsm`), external links (`xl/externalLinks/`), and password-protected/encrypted files with explicit error codes (`macro_not_allowed`, `external_link_not_allowed`, `encrypted_file`). Tests build the files in-test.

### 7. Demo script (`services/demo/run_m1b.py`, runnable with `uv run python -m services.demo.run_m1b`)
Loads `bank.csv` + `card.xlsx`, imports twice (also reversed), then `delta.csv` twice, and prints counts + reconciliation status per cycle. No totals hardcoded.

## Tests first (`tests/unit/`, docstrings reference T-ids)
- `test_ledger_identity.py`: T01 31 rows persisted; T02 re-import both/reversed → 31, restaurant pair kept; T09 delta → 32, repeat → 32; pending→posted update; weak-fingerprint ambiguity → pending_review.
- `test_reconciliation.py`: T04 match 660 ₪ to C1-11; C1-12 open; mismatch gap; no-detail settlement.
- `test_external_card.py`: synthetic "מקס איט פיננסי" rows → expense, `external_card`, by posting date, not settlement.
- `test_categorize.py`: precedence order, manual override persisted as rule and applied to a new transaction, re-import keeps manual category, normalization cases.
- `test_xlsx_security.py`: macro, external link, encrypted.
- Expected numbers come from `fixtures/expected.json` or are computed in the test from the raw fixture files. Never literals copied into production code.

## Acceptance criteria
- [ ] Plan approved by owner before code (Plan mode).
- [ ] Tests written first; first failing run counts recorded.
- [ ] `test-runner` subagent used for test runs (state it).
- [ ] T01, T02, T04, T09 (ingest part) proven by tests.
- [ ] Domain modules import no `sqlite3`, no framework, no AWS, no LLM (show `grep`).
- [ ] No `float` in `services/` (show `grep`).
- [ ] Demo script output pasted (short) in the summary.
- [ ] No analytics / KPIs / dashboard JSON (M1c).

## Definition of Done
Evidence in `docs/evidence/M1b-summary.md`; owner commits; owner tells the Team Lead "M1b ready".
