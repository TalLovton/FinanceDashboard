# QA Reports

Written by the **senior-qa** skill into `docs/evidence/qa/`.

## File naming

```
YYYY-MM-DD_pre-push-<branch>.md        # Mode A, only for WARN or BLOCK
YYYY-MM-DD_acceptance-<branch>.md      # Mode B, every run
```

## Verdicts (Mode A)

| Verdict | Meaning |
|---------|---------|
| ✅ PASS | No regressions found. The owner may push. |
| ⚠️ WARN | Risks found. The owner decides whether to push. |
| ❌ BLOCK | Regressions found. Do not push until fixed. |

## Rules

- Reports are **append-only**. Never edit a past report; add a new file.
- Only list a test as passed if it was implemented and actually run.
- `fixtures/check_fixtures.py` is a data check, not a product test.
- No credentials, account IDs or real financial records in reports.
