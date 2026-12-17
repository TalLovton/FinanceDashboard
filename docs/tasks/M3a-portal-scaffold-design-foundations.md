# Task M3a · Portal scaffold + design-system foundations (DS-0, DS-1)

Status: **Ready to run** · Milestone: M3 (P2 app), part 1 · Team: Frontend (+ Unit Testing for component tests)
Skills: `senior-frontend-dev` (read in full), `unit-testing` · Model: **Sonnet** (Plan mode for the plan). `test-runner` for test runs.

## Pre-flight (owner, before starting this task)
1. M1 PR merged to `main`; M2 committed, pushed, PR opened and merged (or M2 rebased onto `main` first).
2. `git switch main && git pull`
3. `git switch -c feat/m3a-portal-foundations`
4. Claude Code: `/clear`. First action: `git status` + `git branch --show-current`; **stop and report** if not clean or not on `feat/m3a-portal-foundations`.

Read first: `docs/06-Design-System.md` (whole; it is the UI source of truth), `docs/01-Product.md` "מה רואים במסך" + "עיצוב וקריאות", `docs/contracts/README.md`, `.claude/skills/senior-frontend-dev/SKILL.md`.

## Scope

### 0. Record D13 (owner-approved 2026-12-16, missing from the repo)
Add row D13 to `docs/00-Decisions.md` between D12 and D14, written in Hebrew in the same style, date 16.12.2026. Content: "Frontend libraries approved: Tailwind CSS v4, shadcn/ui on Radix UI (components copied into the repo), lucide-react icons, Recharts for charts, self-hosted Rubik font via @fontsource-variable/rubik. Any other UI library needs owner approval. Visual direction 'Sand & Forest' per docs/06-Design-System.md."

### 1. Scaffold `portal/` (Node 22, npm)
- Vite + React 18 + TypeScript strict; ESLint (typescript-eslint) + Prettier; Vitest + Testing Library + `jest-axe`.
- Pin exact versions in `package-lock.json`. Check the **current official docs** for Tailwind v4 + Vite setup and for shadcn/ui init with Tailwind v4; cite URLs in the summary.
- `index.html`: `<html lang="he" dir="rtl">`. No analytics, no external fonts or CDNs at runtime.
- Typed API client: generate `portal/src/models/api.ts` from `docs/contracts/owner-api.openapi.json` with `openapi-typescript` (dev dep; npm script `gen:api`). Commit the generated file; a check script fails if it is stale.
- `services/` layer: a fetch wrapper per the skill (bearer token from an auth stub, `Idempotency-Key`, `If-Match`, `traceId` surfaced). Local mode points at the M2 uvicorn server via `VITE_API_BASE_URL` (non-secret).

### 2. DS-0 · Tokens and theme (06 §2–5, §11)
- `portal/src/design-system/tokens.css`: tier 1 primitives, tier 2 semantic tokens (light + `.dark`), tier 3 only where needed. Values exactly from 06 §3–5.
- Tailwind v4 `@theme inline` maps semantic tokens to utilities. No raw hex anywhere else.
- Rubik via `@fontsource-variable/rubik`, subset Hebrew + Latin if the package allows; `.num { font-variant-numeric: tabular-nums }`.
- `ThemeProvider`: light (default) / dark / system; **privacy mode** flag (off by default, remembered on device, masks amounts `•••• ₪` at equal width).
- Radix `DirectionProvider dir="rtl"`.
- `utils/money.ts`, `utils/dates.ts` per skill §3 (agorot in, `he-IL` / `Asia/Jerusalem`; `pctTenths` → "9.2%"). Unit tests incl. negative, zero, large, privacy mask.
- `scripts/check-design-tokens.sh` (06 §15.3): fails on hex/rgb literals outside `tokens.css`, physical direction classes (`ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left`, `text-right`), arbitrary Tailwind values like `[13px]`, inline `style` colors. Wire it as `npm run check:ds`.
- A dev-only `/__tokens` page showing swatches, type scale and spacing in both themes (excluded from production build).

### 3. DS-1 · Primitives (06 §8.1 first row)
Via shadcn CLI, then adapted to tokens + RTL: Button, IconButton, Input, CurrencyInput (string → agorot via utils, rejects bad input), Select, Switch, Checkbox, Badge/Tag, Tooltip, Tabs, Dialog (+ confirm), Drawer/BottomSheet, Toast, Skeleton, Progress.
- Each: variants and sizes from 06; 44px min touch target; visible `:focus-visible` ring; RTL verified (chevrons mirror, trend arrows do not).
- Tests per component: renders, keyboard interaction, `jest-axe` no violations, RTL snapshot of class names (no physical classes).
- Record in the summary any shadcn/Radix component that needed manual RTL fixes (06 risk R1).

## Out of scope
Shell, pages, finance components, charts (M3b/M3c). No Cognito, no deploy, no real data.

## Acceptance criteria
- [ ] Pre-flight checks passed and reported.
- [ ] D13 in `docs/00-Decisions.md`.
- [ ] `npm ci && npm run typecheck && npm run lint && npm run test && npm run build && npm run check:ds` all green (outputs shown, short).
- [ ] `gen:api` reproducible; generated types committed; stale check works.
- [ ] Tokens match 06 exactly (spot-check table in summary); light + dark + privacy mode visible on `/__tokens` (screenshot or description).
- [ ] 15 primitives with keyboard + axe tests; RTL issues listed.
- [ ] No secrets in `VITE_*`; no external runtime requests (state how verified).
- [ ] Python suite still green (unchanged) via `test-runner`.

## Definition of Done
Evidence in `docs/evidence/M3a-summary.md`; owner commits, pushes, opens PR; tells the Team Lead "M3a ready".
