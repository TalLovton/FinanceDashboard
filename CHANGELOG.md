# Changelog

Entries are append-only. Newest at the end.

---

## [2026-12-16] — Add repo hygiene and project scaffold (M0, Phase: P0)

### Added
- `.gitignore` project section for secrets, private data, Node/CDK output, OS files and `.claude/settings.local.json`, so real records, credentials and local permissions cannot be committed by accident.
- `pyproject.toml` + `uv.lock` (Python ≥3.12, dev deps pytest/openpyxl only) and `.nvmrc` (22), so every session uses the same toolchain.
- Empty `services/{domain,imports,adapters,owner}` packages, `tests/{unit,integration}`, `docs/evidence/` and a smoke test, to prove the harness before any business logic.
- `tests/hooks/test_hooks.sh` (86 cases) to keep the guard hooks from regressing.
- Skills `senior-backend-dev` and `unit-testing`, so backend and test work follows the same rules as the frontend skill.
- `docs/06-Design-System.md` ("Sand & Forest", approved 2026-12-16) added to the repo, and referenced from `CLAUDE.md` and `senior-frontend-dev` so UI work follows one design source.
- `docs/evidence/M0-summary.md`, the M0 summary for the Development Team Lead.

### Changed
- Hooks detect git writes in compound commands, apply sensitive-file protection to Bash/Read/Grep/Glob, and use the documented PreToolUse deny format. The old allow output was rejected by Claude Code, and git writes could slip past a `cd x && git push` form.
- `CLAUDE.md` prefixes spec names with `docs/`, states the toolchain, and points to the design system.
- Precedence line in `senior-frontend-dev` now places `docs/06-Design-System.md` below `docs/00-Decisions.md` and `docs/01–05`, and above `CLAUDE.md`.

### Decisions
- D11 (15.12.2026) restored in `docs/00-Decisions.md`; it had been missing between D10 and D12. Code is written locally (P0–P3) and pushed to GitHub, including `cdk synth` only. No AWS account and no deploy until full documentation arrives from Bank Hapoalim.
- D12 (2026-12-16): Owner API on FastAPI + Mangum; Ingest and Bank Sync stay framework-free event handlers; frozen OpenAPI 3.1 snapshot test; uv and Node 22 + npm.

### Evidence
- `bash tests/hooks/test_hooks.sh` → passed=86 failed=0
- `uv run pytest -q` → 1 passed in 0.01s (smoke test only; no product tests exist yet)
- `uv run python fixtures/check_fixtures.py` → "Demo data verified: 31 rows + 1 delta, two settlements, 5960 -> 6000 ILS" (data check only, not a product test)
- `git check-ignore -v .claude/settings.local.json` → matched by `.gitignore:232`

### Owner actions
- [ ] Reset `.claude/settings.local.json` by hand (entries from another project, broad `Bash(git *)`).
- [ ] Review and commit the M0 changes; send `docs/evidence/M0-summary.md` to the Development Team Lead before M1.

### Notes
- `.claude/**` changed (hooks, settings, skills) and `docs/00-Decisions.md` changed (D11 and D12 only). `docs/06-Design-System.md` was added unmodified.
- The Grep hook cannot judge a Grep with no path or glob. The Bash scan can block commands that merely mention a sensitive pattern (accepted false positive).
- Hooks were tested by piping JSON to each script, not under live Grep/Glob calls.
