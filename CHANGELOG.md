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

---

## [2026-12-17] — Portal scaffold and design-system foundations (M3a, Phase: P2)

### Added
- `docs/00-Decisions.md` D13: approved frontend libraries and the Sand & Forest direction.
- `portal/`: React 18 + TypeScript strict + Vite app with Tailwind v4, Radix primitives, Vitest and jest-axe; typed API client generated from the frozen OpenAPI file (`gen:api`, `check:api`).
- Design tokens (light/dark), self-hosted Rubik, theme and privacy-mode provider, money/date helpers, and 15 accessible RTL primitives.
- `npm run check:ds` to block raw colours, physical direction classes, arbitrary Tailwind values and inline colours.
- Evidence: `docs/evidence/M3a-summary.md`.

---

## [2026-12-17] — Design system 1.1 and M3a clean-ups (M3b, Phase: P2)

### Changed
- `docs/06-Design-System.md` v1.1: dark `border.input` (3.38:1 on surface, 3.75:1 on canvas) and dark `status.warningText` (6.94:1 on `warning.bg`) are now verified **[V]**; risk R3 closed.
- `portal/`: `shadcn` removed from runtime dependencies (the two custom variants it provided now live in `src/design-system/variants.css`); `tw-animate-css`, `tailwindcss` and `@tailwindcss/vite` moved to `devDependencies`.

---

## [2026-12-17] — M3b: app shell, patterns, finance components, trend chart (DS-2, DS-3)

### Added
- `portal/`: AppShell (sidebar / bottom nav, top bar, filters in URL params), 5 placeholder pages, state patterns (empty, error, data status, coverage), finance components (KPI, savings, category breakdown, warnings, transactions, top ten), Recharts `TrendChart` with RTL axes and a table alternative, dev-only `/__components` gallery, 91 tests.
- `docs/evidence/M3b-summary.md`.

### Changed
- Removed the `shadcn` dependency (variants copied locally); build-only packages moved to devDependencies; added `react-router` 7.18.8 and `recharts` 3.11.3.

### Not verified
- Layout at 360/768/1280 by eye (browser extension not connected).

---

## [2026-12-17] — M3c: pages wired to the Owner API (DS-4)

### Changed
- `docs/06-Design-System.md` v1.2: `status.warningText` light contrast written as 7.16 (on `warning.bg`).
- `portal/vite.config.ts`: `import.meta.dirname`; dev proxy `/v1` to the local Owner API with the owner's `OWNER_DEV_TOKEN` added server-side.

### Added
- `portal/`: typed endpoint layer, data hooks (`useDashboard`, `useTransactions`, `usePlan`, `useImportFlow`, `useJob`, `useSync`), the five real pages, the "איפה אפשר לצמצם?" copy-question button (no model call), 40 new tests (131 total).
- `docs/evidence/M3c-summary.md`, `docs/evidence/M3c-smoke.md` (owner smoke checklist).

### Not verified
- Widths/themes/keyboard pass by eye, and a live run against the local API (all tests use a mocked `fetch`).


---

## [2026-12-17] — DynamoDB adapter and Lambda handlers (M4a, Phase: P2)

### Added
- `DynamoRepository`, versioned `ProjectionStore`, `DynamoOwnerStore`, S3/local `ObjectStore` and `docs/contracts/dynamodb-keys.md`, so the ledger can run on one DynamoDB table with the same behaviour as SQLite (shared parity tests on moto).
- Owner, Ingest and Bank Sync Lambda handlers, env-only config, and `scripts/package_lambdas.sh`, so M4b can deploy them without code changes. Bank Sync stays disabled by default.
- Cognito claims policy with an owner allowlist (401 for invalid claims, 403 for a valid token not on the list), closing the M2 gap.

### Changed
- `OwnerStore` is now behind `OwnerStorePort` and returns dataclasses; `create_app` accepts a backend. `boto3` (runtime) and `moto` (dev) are the only new dependencies.
