# M1b summary — ledger, identity/dedupe, reconciliation, categorization

2026-12-16 · branch `feat/m1a-parsers` (not switched, see decisions) · Sonnet 5.5 (plan approved by owner in Plan mode)

## Status per acceptance criterion

| Criterion | Status | Evidence |
|---|---|---|
| Plan approved before code | done | Plan mode, owner approved |
| Tests written first; first failing run recorded | done | First run: 86 passed, 5 collection errors (4 missing modules `categorize`/`ledger`, 1 my relative-import mistake in `test_xlsx_security.py`, fixed) |
| `test-runner` subagent used | done | Available and used for every run (baseline, failing run, green run, final run) |
| T01, T02, T04, T09 (ingest) proven | done | `test_ledger_identity.py`, `test_reconciliation.py`, plus demo output below |
| Domain imports no sqlite3/framework/AWS/LLM | done | `grep -rnE "sqlite3\|boto3\|fastapi\|anthropic\|openai" services/domain` → no matches |
| No `float` in `services/` | done | `grep -rniE "\bfloat\b" services/` → no matches |
| Demo output pasted | done | below |
| No analytics/KPIs/dashboard JSON | done | none added |

## Commands run and real output

- Baseline `uv run pytest -q`: 86 passed.
- Final `uv run pytest -q`: **125 passed, 0 failed** (39 new tests). `bash tests/hooks/test_hooks.sh`: passed=86 failed=0.
- `uv run python -m services.demo.run_m1b`:

```
import                 bank.csv   new=14 ... -> total=14
import                 card.xlsx  new=17 ... -> total=31
import again           bank.csv   new=0 file_noop=True -> total=31
import again           card.xlsx  new=0 file_noop=True -> total=31
import reversed rows   bank.csv   new=0 unchanged=14 -> total=31
import reversed rows   card.xlsx  new=0 unchanged=17 -> total=31
delta                  delta.csv  new=1 -> total=32
delta again            delta.csv  new=0 file_noop=True -> total=32
duplicate candidates flagged: 2 rows (kept, never deleted)
  C1-10: matched   settled=66000 net=66000 gap=0
  C1-11: matched   settled=66000 net=66000 gap=0
  C1-12: open      settled=0 net=120000 gap=0   (includes delta row)
```

## Files changed

- Domain: `services/domain/{ports,categorize,ledger,reconciliation}.py`
- Adapter: `services/adapters/sqlite_repo.py`
- Imports security: `services/imports/xlsx_reader.py`, `services/imports/preview.py` (`.xlsm`)
- Demo: `services/demo/{__init__,run_m1b}.py`
- Tests: `tests/unit/{test_ledger_identity,test_reconciliation,test_external_card,test_categorize,test_xlsx_security}.py`, helpers appended to `tests/unit/conftest.py`

## Decisions made / assumptions

- Did not create `feat/m1b-ledger`: M1a work is still uncommitted on `feat/m1a-parsers`; owner should commit M1a, then branch.
- Only `sourceRefHash` is stored, not the raw external id.
- Unknown source category strings are ignored (fall through to rule / unclassified); fixture `other` is a valid code.
- Weak-fingerprint rows (no external id) with any existing candidate go to `pending_review`; otherwise inserted with a fingerprint-derived ref.
- Manual rules are matched by exact normalized merchant. External-card aliases are matched by normalized substring and apply to any `settlement`/`expense` row passed in; the importer decides which source that is (checking only in practice).
- A settlement row for external-card issuers is turned into an expense by the ledger; it never enters reconciliation (tested).
- Settlement currency mismatch is treated as no matching cycle (`unmatched_no_detail` + open card cycle).
- `.local/` is not in `.gitignore`, but `*.sqlite` is, so the demo DB is ignored.
- Updating a row that was a duplicate candidate keeps the flag; flags are only added, never cleared (revisit in M1c).

## Not done / open items

- `PlanRepository` is a protocol stub only (M1c).
- Duplicate-candidate flag is not recomputed if a twin's amount/date is later changed.
- Real Hapoalim adapter still waits for a redacted sample.

## Proposed commits (owner runs)

1. `feat(domain): ports, categorization, ledger identity, reconciliation (M1b)`
2. `feat(adapters): SQLite repository`
3. `feat(imports): reject macro, external-link and encrypted xlsx`
4. `test: M1b identity, reconciliation, external card, categorize, xlsx security`
5. `feat(demo): run_m1b and docs/evidence/M1b-summary.md`
