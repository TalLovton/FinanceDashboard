# Task M3b · App shell, patterns, finance components and chart wrappers (DS-2, DS-3)

Status: **Ready to run** · Milestone: M3 (P2 app), part 2 · Team: Frontend (+ Unit Testing)
Skills: `senior-frontend-dev`, `unit-testing`; load the `dataviz` skill before any chart work (skill §9) · Model: **Sonnet** (Plan mode for the plan). `test-runner` for Python runs.

## Pre-flight (owner, before starting this task)
1. M3a committed, pushed, PR merged to `main`.
2. `git switch main && git pull`
3. `git switch -c feat/m3b-components`
4. Claude Code: `/clear`. First action: `git status` + `git branch --show-current`; **stop and report** if not clean or not on `feat/m3b-components`.

Read first: `docs/06-Design-System.md` §6, §8, §9, §10, §11, §12; `docs/01-Product.md` "מה רואים במסך", "הגדרות חשבונאיות מחייבות", "מתי להדליק נורת אזהרה"; `portal/src/models/api.ts` (dashboard + transactions types); `docs/evidence/p1-snapshot-v1.json` (realistic synthetic data for tests and stories).

## Scope

### 0. Clean-ups from the M3a review (owner-approved)
- Remove the `shadcn` package from runtime dependencies: copy the few custom variants used from `shadcn/tailwind.css` into `src/index.css` (or a local `design-system/variants.css`), drop the import, `npm uninstall shadcn`. The CLI can still be used via `npx` when needed.
- Keep `tw-animate-css`, but move it, `tailwindcss` and `@tailwindcss/vite` to `devDependencies` (build-time only). Rebuild to confirm.
- `docs/06-Design-System.md` §3.1 and §17 R3: mark `border.input` dark (`#7A7062`: 3.38:1 on surface, 3.75:1 on canvas) and `status.warningText` dark (`#F0A07E` on `#3A2419`: 6.94:1) as **[V]**, with these ratios. Bump the doc to v1.1 and add a CHANGELOG line. This is the only edit to 06 allowed in this task.

### 1. DS-2 · Shell and patterns (06 §6, §8.1)
- `AppShell`: desktop collapsible sidebar on the inline-start edge (248 / 72 px, icon tooltips when collapsed, state remembered); mobile (<768) bottom navigation, 5 items, safe-area aware.
- `TopBar`: page title, MonthPicker (+ 3/6/12 view per coverage), FilterBar (account/card), DataStatus, refresh button, privacy toggle, theme toggle, profile menu stub. On mobile it collapses to title + month; filters open in a BottomSheet.
- Router (react-router, already allowed as "standard toolchain" by the skill; pin it) with the 5 v1 routes as placeholder pages: לוח בקרה, עסקאות, תכנון וחיסכון, ייבוא קבצים, הגדרות. Back navigation preserves filters (URL search params).
- Patterns: `EmptyState`, `ErrorState` (shows `traceId`, retry), `DataStatus` (as-of, stale, syncing, failed, **demo** badge, bank "read-only · off"), `CoverageNotice` (partial month; never compare partial vs full).

### 2. DS-3 · Finance components (06 §8.1, §9)
Pure presentational, props typed from `api.ts`, data never re-derived in the client:
- `KpiCard`: value (agorot → ₪ via utils), delta with **meaning-based** color + arrow + text (spend ↑ = overrun, savings ↑ = success), period, and a "how calculated" Drawer (formula in words, period, link to the contributing transactions).
- `SavingsCard`: P, S, B, R (overrun state), progress A/S, gap, caption "הקצאה מתוכננת, לא העברה בנקאית".
- `CategoryBreakdown`: horizontal bars sorted desc, amount + %, fixed category colors from 06 §3.3, click → filter callback, "הצג כטבלה" toggle with a real `<table>`.
- `WarningCard` (3 groups, count badge, reason, "הצג עסקאות"; clean state "לא נמצאו חריגות בנתונים הזמינים"; explicit `insufficient_history` state).
- `TransactionRow` / `TransactionTable` (desktop) / `TransactionCard` (mobile): tags for זיכוי, סילוק, ממתין, העברה; masked identifiers; bidi-isolated merchant and amount.
- `TopTenList`.
- Charts in `design-system/charts/` wrapping Recharts: `TrendChart` (expense vs income, planned target dashed, partial month marked), RTL time axis + y-axis on the right (verify 06 risk R2 and report), tooltips formatted via utils, table alternative, reduced motion.
- Every component: loading skeleton, empty, error, partial-data and privacy-mode rendering (amounts masked).

### 3. Preview without Storybook
Extend the dev-only `/__tokens` page into `/__components` (dev-only, excluded from build) rendering every component in all states with data from `p1-snapshot-v1.json`, in light, dark and privacy mode.

## Tests
- Per component: renders from snapshot data, all states, keyboard, `jest-axe`, privacy mask, no physical direction classes.
- Meaning-based color: tests for spend ↑ vs savings ↑ vs negative R.
- Number formatting from agorot: positive, negative, zero, `pctTenths`.
- `npm run check:ds` green.

## Out of scope
Real data fetching and page assembly (M3c), Cognito, deploy, AI components (D1).

## Acceptance criteria
- [ ] Pre-flight passed. Clean-ups in §0 done (`shadcn` removed from deps; build still green); 06 v1.1 with R3 verified.
- [ ] Shell works at 360, 768 and 1280 px (state how verified; if no browser, say so).
- [ ] All §2 components with all states and tests; R2 (Recharts RTL) findings reported.
- [ ] `npm run typecheck lint test build check:ds check:api` all green (short outputs).
- [ ] Python suite + hook tests unchanged and green via `test-runner`.
- [ ] No client-side financial math beyond formatting (state how checked).

## Definition of Done
Evidence in `docs/evidence/M3b-summary.md`; owner commits, pushes, PR; "M3b ready" to the Team Lead.
