---
name: unit-testing
description: >-
  Test-first discipline for the private household finance project: pytest unit
  tests in tests/unit/, expectations taken from fixtures/expected.json and
  docs/05-Acceptance.md (T01–T10 and the edge-case list), synthetic fixtures
  only, no hardcoded fixture totals in production code. Use when writing,
  running or reviewing tests, or before any commit.
---

# Unit Testing — Finance Services

> Read this skill in full before writing or changing tests.
> Precedence: `docs/00-Decisions.md` > numbered docs > `CLAUDE.md` > this skill.

Related: `senior-backend-dev` (what to build), `senior-qa` (pre-push review and
acceptance reporting).

---

## 1. Stack

| Concern | Use | Do NOT add |
|---|---|---|
| Runner | `uv run pytest -q` | unittest runners, tox, nox |
| Single test | `uv run pytest tests/unit/test_<module>.py::test_name -q` | |
| Fixtures data | `fixtures/` (synthetic): `bank.csv`, `card.xlsx`, `delta.csv`, `expected.json`, `manifest.json` | real exports, copied bank data, private/ or real-data/ files |
| Reading xlsx in tests | `openpyxl` | pandas |
| Time | clock injected by argument; fixed to **2026-12-15 Asia/Jerusalem** | `datetime.now()` in code under test, freezegun without approval |
| Local DB | in-memory `sqlite3` via the repository interface | mocks of the domain itself |

New test dependencies need owner approval. If unsure, **stop and ask**.

---

## 2. Rules

1. **Tests first.** Write the failing test from the spec, then the code.
2. **Expected values come from `fixtures/expected.json` and
   `docs/05-Acceptance.md`**, loaded by the test. Never copy a total into
   production code to make a test pass, and never edit `expected.json` to match
   output; if the data and the code disagree, tell the owner.
3. **`fixtures/check_fixtures.py` is a data check, not a product test.** Report
   it as such. Never claim product tests passed until they exist and ran.
4. **`uv run pytest -q` must be green before any commit** is proposed. Quote the
   real result line in the summary.
5. Fixtures are synthetic only. Never add real transactions, names, emails,
   account IDs or credentials, even "temporarily".
6. One behavior per test; arrange–act–assert; descriptive names
   (`test_reimport_in_reverse_order_creates_no_duplicates`). No sleeps, no
   network, no order-dependent tests, no shared mutable state.
7. Money assertions use integer agorot. Compare exact values, not approximate
   floats. Derived display values (e.g. 397.33 ₪/day) assert the agorot value
   (39,733) plus the documented rounding rule.
8. Imported text is untrusted: include tests where a cell looks like a formula
   or an instruction, and assert it is stored/displayed as plain text.

---

## 3. Naming and placement

- Unit tests: `tests/unit/test_<module>.py`, mirroring `services/<pkg>/<module>.py`.
- Cross-module or SQLite-backed flows: `tests/integration/`.
- Hook tests live in `tests/hooks/test_hooks.sh` (`bash tests/hooks/test_hooks.sh`).
- **Map to acceptance ids in the docstring**, e.g. `"""T04: settlement of 660 ILS on 10.12 matches C1-11; counted once in cashflow, zero as expense."""`
  A test that covers an edge case names the group instead (`edge: time ranges`).

---

## 4. What to cover

**T01–T10** from `docs/05-Acceptance.md` (counts, idempotent re-import also in
reverse order, December totals and comparison, settlement matching, card
filter, flags, top-10, savings, delta refresh, January target change).

**Boundary cases** from the same file:
- *Time:* 31 March vs short February, leap year, year rollover, non-Israel
  travel timezone, DST change, first day of month, partial coverage on one card.
  Never compare a partial month with a full one.
- *Files:* text date vs Excel date, different delimiters, empty file,
  duplicate header, missing currency, card without id, negative amount, debit
  and credit in one row, file over the size limit. Errors by row number; no
  unapproved partial publish.
- *Identity:* overlapping week import, two legitimate identical charges, full
  cancel, partial refund next month, foreign currency without final amount,
  installments, pending→final, category change after import.
- *Savings:* zero actual income mid-month, zero target, over budget, manual
  transfer matched to bank, withdrawal from savings, target above income,
  two concurrent edits, connection loss before confirm.
- *Classification:* "מקס איט פיננסי" as direct expense, manual correction saved
  as a rule, source category beats a rule, manual beats both.
- *Privacy:* logs contain no financial content; ownership checks use synthetic
  owners.

---

## 5. Before proposing a commit

```
□ uv run pytest -q  → green, result line quoted
□ uv run python fixtures/check_fixtures.py → reported as data check only
□ Every new behavior has a test, each mapped to a T-id or edge group
□ No hardcoded fixture totals in services/
□ No real data, secrets or account IDs added
□ Tests I did not write or run are listed as "not implemented", not "passed"
```
