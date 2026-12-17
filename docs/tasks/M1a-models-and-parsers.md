# Task M1a · Workflow setup + domain models + file parsers

Status: **Approved by owner 2026-12-16** · Milestone: M1 (P1 data engine), part 1 of 3
Teams: Unit Testing (tests first) → Backend · Skills: `unit-testing`, `senior-backend-dev`
Recommended model: **Sonnet** (Plan mode for the plan, then execute). Delegate test runs and code search to the Haiku subagents created in Part A.
Session rules: one task per session, `/clear` before starting. Do NOT commit or push; propose commits at the end.

---

## Part A · Token-efficient workflow (do first, small)

### A1. Subagents in `.claude/agents/`
Check the current official Claude Code subagents documentation for the file format (frontmatter fields `name`, `description`, `tools`, `model`) and cite the URL in the commit message.

- `test-runner.md` · `model: haiku` · tools: Bash, Read, Grep, Glob (no Edit/Write).
  Purpose: run `uv run pytest -q` (or a given subset) and `bash tests/hooks/test_hooks.sh`; return ONLY: pass/fail counts, and for each failure the test id, assertion line and ≤10 lines of relevant traceback. Never paste full logs. Never modify files.
- `code-explorer.md` · `model: haiku` · tools: Read, Grep, Glob (read-only).
  Purpose: locate code/symbols/usages and answer with file:line references and short excerpts. Never modify files.

Add one line to `CLAUDE.md`: "Use the `test-runner` subagent for running tests and `code-explorer` for searching; keep the main context for design and edits."

### A2. Task summary template
Create `docs/evidence/TEMPLATE-summary.md` and use it for this task's summary at `docs/evidence/M1a-summary.md`:

```
# <Task id> summary
Date · Branch · Model(s) used
## Status per acceptance criterion   (table: criterion | done/partial/not done | evidence)
## Commands run and real output       (short; counts, not full logs)
## Files changed                      (grouped by purpose)
## Decisions made / assumptions       (each labelled; anything needing owner approval)
## Not done / open items
## Proposed commits                   (owner runs them)
```
The Team Lead reads this file directly from the repo; no need to paste it in chat.

---

## Part B · Domain models and parsers

### Scope
Pure Python in `services/domain` and `services/imports`. No persistence, no dedupe, no categorization rules, no analytics (those are M1b / M1c). No FastAPI yet. Read `docs/02-Engineering.md` sections "תכנון נתונים" and "יבוא קבצים והיסטוריה", `docs/05-Acceptance.md`, `fixtures/manifest.json`.

### B1. Money and dates (`services/domain/money.py`, `dates.py`)
- `parse_amount(text) -> int` agorot: via `Decimal`, accepts `-4500`, `4,500.00`, `₪ 1,234.5`, Unicode minus, RTL/LRM marks, surrounding spaces; rejects empty, `NaN`, >2 decimal places, non-numeric, values beyond ±(2^53−1). Raises a typed error, never returns 0 for bad input.
- `format` helpers are NOT needed here (frontend owns display).
- Dates: parse `YYYY-MM-DD`, Israeli `DD/MM/YYYY` and `DD.MM.YYYY`, and real Excel date cells → `datetime.date`. Ambiguous formats are an error, not a guess. Accounting dates are naive dates in Asia/Jerusalem; timestamps are UTC.

### B2. Models (`services/domain/models.py`)
Frozen dataclasses (or `typing` + `dataclasses`; no pydantic in the domain), fully typed:
- `Source` (id, kind: `checking` | `card`, alias, currency).
- `ParsedRow` (row_number, external_id, source_id, txn_date, kind, merchant_alias, source_category, amount_agorot, currency, status, cycle) — fields named from the Transaction entity in 02-Engineering where they apply.
- `RowError` (row_number, field, code, message_en).
- `ImportPreview` (source_id, file_sha256, row_count, rows (all valid rows), errors, sample (first 10), total_debit_agorot, total_credit_agorot, coverage (min/max date)).
- Enums for `kind` (`income`, `expense`, `savings`, `settlement`, `refund`, `transfer`) and `status` (`posted`, `pending`). Unknown values are row errors.

### B3. Parsers (`services/imports/`)
- `csv_reader.py`: UTF-8, UTF-8-BOM, Windows-1255 (explicit param, default auto: BOM/UTF-8 then error — no silent guessing of cp1255); delimiter `,` `;` `\t` (sniff, override allowed); duplicate header → file error; empty file → file error.
- `xlsx_reader.py`: openpyxl `read_only=True, data_only=False`; explicit sheet selection when >1 sheet; **any formula cell in imported columns → row error** (never evaluate); date cells and text dates both supported.
- Limits: 10 MB and 25,000 rows → file error before parsing rows.
- `fixture_adapter.py`: maps the synthetic fixture columns (`id, source, date, kind, alias, category, amount_ils, currency, status, cycle`) to `ParsedRow`. This is NOT the Bank Hapoalim format; keep it isolated so the real adapter can be added later beside it (pending redacted samples).
- `preview.py`: `build_preview(source, file_bytes, filename) -> ImportPreview`. Bad rows go to `errors` with row number; they never become zero and never block valid rows from appearing in the preview.
- Treat all cell text as untrusted data (no eval, no format strings, no HTML).

### B4. Tests first (`tests/unit/`)
Write tests BEFORE implementation, from `fixtures/` and `docs/05-Acceptance.md`. Never hardcode fixture totals into production code.
- `test_money.py`: valid/invalid amount cases above; boundaries at ±(2^53−1); `-0`; 2 vs 3 decimals.
- `test_dates.py`: ISO, `DD/MM/YYYY`, `DD.MM.YYYY`, Excel cell, Feb 29 2028, invalid 31/02, ambiguous input.
- `test_csv_reader.py` / `test_xlsx_reader.py`: encodings, delimiters, BOM, duplicate header, empty file, formula cell, multi-sheet, oversize (generate in-test, do not commit large files).
- `test_preview_fixtures.py` (**T01 partial**): `bank.csv` → 14 valid rows; `card.xlsx` → 17 valid rows; 31 distinct external ids; `delta.csv` → 1 row; no reported balance; debit/credit totals equal the sums computed in the test from the raw fixture files (not literals).
- Docstrings reference T-ids where relevant.

---

## Acceptance criteria
- [ ] `.claude/agents/test-runner.md` and `code-explorer.md` exist, load, and `test-runner` was actually used to run the suite in this session.
- [ ] `docs/evidence/TEMPLATE-summary.md` and `docs/evidence/M1a-summary.md` exist.
- [ ] Tests were written before implementation (state this in the summary, list the first failing run's counts).
- [ ] `uv run pytest -q` green; hook tests still 86/86 (or more).
- [ ] T01 parse counts proven by test (14 / 17 / 31 / delta 1).
- [ ] No `float` anywhere in `services/` (show `grep -rn "float" services/` result).
- [ ] No new runtime dependency except `openpyxl` moved to runtime if needed (state it).
- [ ] No persistence, dedupe, categorization or analytics code (M1b/M1c).

## Definition of Done
All criteria evidenced in `docs/evidence/M1a-summary.md`; owner reviews proposed commits; owner tells the Team Lead "M1a ready" and the Team Lead reviews the summary and diff from the repo before M1b.
