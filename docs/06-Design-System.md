# 06 · Design System — "Sand & Forest"

Version: 1.2 · Date: 2026-12-17 · Owner: Development Team Lead · Status: **Approved by Tal 2026-12-16** (items marked [A] still to verify during DS-0..DS-4)
Target location in repo: `docs/06-Design-System.md` (Claude Code copies it in when the task is approved).
Precedence: `docs/00-Decisions.md` > numbered docs (01–05) > **this file** > `CLAUDE.md` > skills.

Labels: **[C]** confirmed by Tal · **[P]** proposal · **[A]** assumption to verify · **[V]** verified by the Team Lead

---

## 1. Design direction

**Sand & Forest** (direction C, chosen by Tal 2026-12-16) **[C]**. Calm, warm, airy, trustworthy. It reads as "home finances", not "trading app".
Visual references for structure only (hierarchy, spacing, states): Monarch, Copilot, Stripe Dashboard, Linear. No layouts, assets or branding copied.

Principles:
1. **Numbers first.** One dominant figure per card, tabular digits, context line under it.
2. **Color carries meaning, never alone.** Every semantic color comes with an icon, sign or word.
3. **Spend is neutral, not red.** Expenses are shown in text color. Orange/terracotta is reserved for "needs attention".
4. **Honest data.** Partial, stale, demo and planned values are always labelled.
5. **Quiet surfaces.** No gradients, no decoration. Soft shadow and the sand ground do the work.

Concepts canvas (A, B, C): https://claude.ai/artifact/Wuc2Wctubi2tJwYawFB3E4

## 2. Design tokens — architecture

Three tiers. Components may use **only tier 2 or 3**. Hex values exist only in `tokens.css`. **[P]**

| Tier | Example | Purpose |
|---|---|---|
| 1 · Primitive | `--sand-100`, `--forest-700` | Raw palette. Never used in components |
| 2 · Semantic | `--color-bg-canvas`, `--color-fin-savings` | Meaning. Switches between light and dark |
| 3 · Component | `--card-radius`, `--kpi-value-size` | Only when a component needs a named knob |

Implementation: CSS custom properties in `portal/src/design-system/tokens.css`, mapped into Tailwind v4 via `@theme inline`. Dark mode = `.dark` class on `<html>` overriding tier 2 only. **[P]**

## 3. Color

All text pairs below were computed against WCAG 2.x contrast formula **[V]** (ratios on the light surface `#FFFDF9` / dark surface `#221F1A`).

### 3.1 Semantic tokens

| Token | Light | Dark | Use | Contrast (L / D) |
|---|---|---|---|---|
| `bg.canvas` | `#F5F1EA` | `#171511` | Page background | — |
| `bg.surface` | `#FFFDF9` | `#221F1A` | Cards, panels, dialogs | — |
| `bg.subtle` | `#EDE6DA` | `#2C2822` | Progress tracks, hover rows, chips | — |
| `border.default` | `#E7DFD2` | `#35302A` | Card and divider lines (decorative) | — |
| `border.input` | `#8F8372` | `#7A7062` | Form controls (needs ≥3:1) | 3.65 / 3.38 on surface, 3.75 on canvas **[V]** |
| `text.primary` | `#2B2620` | `#F1ECE3` | Body, figures | 14.76 / 13.96 |
| `text.secondary` | `#6B6156` | `#ABA294` | Labels, captions, helper | 5.96 / 6.51 |
| `text.disabled` | `#A39A8D` | `#6E665B` | Disabled only (exempt from AA) | 2.73 |
| `brand.primary` | `#23574A` | `#7CC4AE` | Primary buttons, links, active nav | 8.16 / 8.10 |
| `brand.onPrimary` | `#FFFFFF` | `#171511` | Text on primary | 8.29 / 9.00 |
| `focus.ring` | `#2F5F8A` | `#8DB6DD` | 2px focus ring + 2px offset | 5.97 / 8.57 |
| `status.success` | `#23574A` | `#7CC4AE` | Saved, imported, on target | 8.16 / 8.10 |
| `status.warning` | `#A8431E` | `#E8875E` | Needs attention, overrun | 5.93 / 6.30 |
| `status.warningText` | `#8A3516` | `#F0A07E` | Warning titles on `warning.bg` | 7.16 (on warning.bg) / 6.94 **[V]** |
| `status.warning.bg` | `#FBEFE8` | `#3A2419` | Warning banner fill | — |
| `status.error` | `#B3261E` | `#F2877E` | Failures, validation | 6.43 / 6.68 |
| `status.info` | `#2F5F8A` | `#8DB6DD` | Neutral notices, stale data | 6.61 / 7.72 |

### 3.2 Financial semantics **[P]**

| Token | Light | Dark | Rule |
|---|---|---|---|
| `fin.expense` | = `text.primary` | = `text.primary` | Spending is neutral. Never red by default |
| `fin.income` | `#2F5F8A` | `#8DB6DD` | Income, positive cash flow, with explicit `+` |
| `fin.savings` | `#23574A` | `#7CC4AE` | Savings target, actual savings, progress |
| `fin.overrun` | = `status.warning` | = `status.warning` | Budget exceeded, spend increase, risk |
| `fin.planned` | `text.secondary` + dashed | same | Planned values, never solid like actuals |
| `fin.refund` | `fin.income` + "זיכוי" tag | same | Refunds/credits |
| `fin.transfer` | `text.secondary` + "העברה" tag | same | Internal transfers, card settlements (not spend) |

### 3.3 Chart palette (categorical, 8 categories) **[V contrast ≥4.6:1 on surface]**

| # | Category (01-Product) | Light | Dark |
|---|---|---|---|
| 1 | דיור וחשבונות | `#23574A` | `#7CC4AE` |
| 2 | מזון וסופר | `#2F5F8A` | `#8DB6DD` |
| 3 | מסעדות ומשלוחים | `#8A6D1F` | `#D9B65E` |
| 4 | רכב ותחבורה | `#3E7C8C` | `#7FC0CC` |
| 5 | מנויים ושירותים דיגיטליים | `#7A4E8C` | `#C39BD3` |
| 6 | קניות | `#8C5A3C` | `#D49A78` |
| 7 | כרטיס חוץ־בנקאי | `#5C6B2E` | `#AFC07A` |
| 8 | שונות / לא מסווג | `#6B6156` | `#ABA294` |

Category color is fixed per category (never re-assigned by rank). Category is always also shown by name; colors are an aid only.

## 4. Typography

- **Family:** Rubik (variable, SIL OFL), Hebrew + Latin in one family. **[C team decision]** Has `tnum` feature and Hebrew glyphs **[V, font file inspected]**. Heebo and Assistant were checked and have no `tnum` **[V]**.
- **Loading:** self-hosted via `@fontsource-variable/rubik`; no Google Fonts at runtime (privacy). `font-display: swap`. **[P]**
- **Numbers:** every amount, date and % uses `font-variant-numeric: tabular-nums` (class `.num`).

| Token | Size / line-height | Weight | Use |
|---|---|---|---|
| `display` | 32 / 40 | 700 | Page hero figure (one per page max) |
| `h1` | 28 / 36 | 700 | Page title |
| `h2` | 22 / 30 | 700 | Section title |
| `h3` | 18 / 26 | 600 | Card title |
| `h4` | 16 / 24 | 600 | Sub-section |
| `h5`,`h6` | 14 / 20 | 600 | Rare; group labels |
| `body` | 16 / 26 | 400 | Default text (Hebrew needs generous leading) |
| `body-sm` | 14 / 22 | 400 | Table cells, secondary text |
| `label` | 14 / 20 | 500 | Form labels, filters |
| `caption` | 13 / 18 | 400 | Meta, timestamps, helper |
| `micro` | 12 / 16 | 500 | Badges only. Never below 12px |
| `kpi` | 30 / 36 | 700 | KPI values (mobile 26) |
| `amount` | inherit | 500–600 | Inline amounts |

Letter-spacing: 0 for Hebrew (never track Hebrew). Latin all-caps labels are not used.

## 5. Spacing, sizing and visual properties

**Spacing scale (4px grid):** `0, 1=4, 2=8, 3=12, 4=16, 5=20, 6=24, 8=32, 10=40, 12=48, 16=64`.

| Context | Value |
|---|---|
| Card padding | 20 (mobile 16) |
| Gap between cards | 16 (mobile 12) |
| Section spacing | 32 (mobile 24) |
| Page gutter | 32 desktop · 24 tablet · 16 mobile |
| Form field gap | 16; label→input 6 |
| Table row height | 48 comfortable (default) · 40 compact |
| Touch target | min 44×44 |

| Property | Tokens |
|---|---|
| Radius | `sm 8` (inputs, chips) · `md 12` (buttons) · `lg 18` (cards) · `full` (pills, progress) |
| Border width | `1` default · `2` focus/selected |
| Elevation | `0` flat · `1` `0 1px 2px rgb(43 38 32 / .05)` · `2` `0 4px 16px rgb(43 38 32 / .06)` (cards) · `3` `0 12px 32px rgb(43 38 32 / .12)` (dialogs, drawers). Dark mode: no shadows, use `border.default` + lighter surface |
| Icon size | 16 · 20 (default) · 24 |
| Opacity | disabled 0.5 (with `text.disabled`), scrim 0.4 |
| Motion | `fast 120ms` · `base 200ms` · `slow 320ms`, easing `cubic-bezier(.2,0,0,1)`. `prefers-reduced-motion: reduce` → 0ms, no number count-ups |
| Z-index | `base 0` · `sticky 10` · `nav 20` · `dropdown 30` · `drawer 40` · `modal 50` · `toast 60` · `tooltip 70` |
| Focus | 2px `focus.ring` outline, 2px offset, on `:focus-visible` only; never removed |

## 6. Layout and navigation

**Breakpoints [P]:** `sm 360` (min supported) · `md 768` tablet · `lg 1024` laptop · `xl 1280` desktop. Content max-width 1200.

**Desktop shell [C sidebar]:** collapsible sidebar on the inline-start edge (right in RTL), 248px / 72px collapsed (icons + tooltips). Top bar: page title, month picker + 3/6/12 view, account/card filter, data status ("נתונים עד", last attempt), refresh button, privacy toggle, theme toggle, profile menu.
No breadcrumbs in v1 (flat IA, 5 pages). No AI entry point in v1 **[C]**.

**Pages v1:** לוח בקרה · עסקאות · תכנון וחיסכון · ייבוא קבצים · הגדרות.

**Mobile (<768):** bottom navigation with 5 items, 56px + safe-area. Top bar collapses to title + month picker; filters open in a bottom sheet. KPI cards 2-up at ≥400px, 1-up below. Transactions as cards, no horizontal scroll (01-Product). Charts full-width with table toggle.

Dashboard grid (desktop, per 01-Product): row 1 = 4 KPI cards; row 2 = savings card + category bars; row 3 = warnings + top-10; row 4 = trend.

## 7. RTL and localization

- `<html lang="he" dir="rtl">`, wrapped in Radix `DirectionProvider dir="rtl"` **[A: verify shadcn/Radix RTL behaviour per component]**.
- Logical properties only: Tailwind `ms-/me-/ps-/pe-/start-/end-/text-start`. Physical `ml-/mr-/pl-/pr-/left-/right-/text-left/text-right` are forbidden in `portal/src` (lint check, §13).
- Directional icons (chevrons, arrows meaning "next/back") mirror with `rtl:-scale-x-100`. Trend arrows (up/down) do NOT mirror.
- Every number, amount, date and Latin merchant name inside Hebrew text is wrapped in `<bdi>` (or `unicode-bidi: isolate`).
- Money: `Intl.NumberFormat('he-IL', {style:'currency', currency:'ILS'})` from integer agorot, via `utils/money.ts` only. Sign is explicit for income/cash-flow (`+6,540 ₪`), expenses unsigned.
- Dates: `Intl.DateTimeFormat('he-IL', {timeZone:'Asia/Jerusalem'})`; short form `8.12`, long `8 בדצמבר 2026`.
- All copy in `copy/he.ts`. Future English: add `copy/en.ts` + `dir` switch; because only logical properties are used, no redesign is required.
- Charts: x-axis (time) runs right→left in RTL; Recharts has no automatic RTL, so use `reversed` on the time axis and place the y-axis on the right **[A: verify]**.

## 8. Component hierarchy

`tokens` → `primitives` (shadcn/Radix wrappers) → `patterns` (composed) → `finance` (domain) → `pages`.
Every component spec covers: purpose, variants, sizes, states, a11y, do/don't. Full per-component specs are written when the component is built (in this file, §8.x), not all upfront.

### 8.1 v1 implementation set (≈24) **[P — pending Tal's answer on scope]**

| Layer | Components |
|---|---|
| Primitives | Button (primary/secondary/ghost/danger; sm/md), IconButton, Input, CurrencyInput, Select, Switch, Checkbox, Badge/Tag, Tooltip, Tabs, Dialog (incl. confirm), Drawer/BottomSheet, Toast, Skeleton, Progress |
| Shell | AppShell, Sidebar, TopBar, BottomNav, MonthPicker (+3/6/12), FilterBar (account/card) |
| Patterns | EmptyState, ErrorState (with `traceId`), DataStatus (as-of, stale, syncing, failed, demo), CoverageNotice (partial month) |
| Finance | KpiCard (value, delta, period, "how calculated" drawer), SavingsCard, CategoryBreakdown (bars + accessible table), WarningCard, TransactionRow / TransactionTable / TransactionCard, TopTenList, TrendChart |

### 8.2 Backlog (documented names only, built when a feature needs them)
Radio, Avatar, Breadcrumbs, Pagination, DateRangePicker, Divider, ComparisonCard, CreditCardSummary, RecurringSubscriptionCard, OfflineState, AccountBalanceCard (only when the source reports a balance; v1 shows "לא ידועה"), all **AI components** (panel, chat, suggested questions, insight cards, usage/limit states) — deferred per D1 **[C]**.

## 9. Financial UX rules

| Situation | Rule |
|---|---|
| Change % | Color by *meaning*, not sign: spend ↑ = `fin.overrun`; spend ↓ = `status.success`; savings ↑ = success. Always arrow + text ("עלייה בהוצאה") |
| Positive / negative balance | Negative shows `-` sign and `status.warning` text + label; never color only |
| Planned vs actual | Planned = dashed line / outlined bar / "מתוכנן" label; actual = solid |
| Savings | Target vs actual with progress bar and "חסרים X ₪". Caption: "הקצאה מתוכננת, לא העברה בנקאית" **[C, 01-Product]** |
| Remaining budget | `יתרה להוצאה` large; when < 0, overrun state with icon + text |
| Card settlement | Shown as transfer (not spend), "סילוק" tag; counted once in cash flow (T04) |
| Pending vs completed | Pending = italic secondary text + "ממתין" tag |
| Refund | "זיכוי" tag, `fin.income`, `+` sign |
| Duplicates | WarningCard "חיוב כפול חשוד"; never auto-hide |
| Missing / partial data | CoverageNotice; never compare partial vs full month **[C]** |
| Demo data | Persistent "נתוני דמה" badge in the top bar |
| Methodology | Every KPI opens a drawer: formula in words, period, the records that sum to it **[C, 01-Product]** |

## 10. States

Every data view implements: default, loading (skeleton matching layout), empty, error (retry + `traceId`), partial data, stale data (older than last attempt / failed refresh), success. Interactive: hover (bg.subtle), focus-visible (ring), active, selected (2px primary border or filled), disabled.
No AI calls on filter, navigation or chart interaction (there are no AI calls in v1 at all) **[C]**.

## 11. Privacy and security UX

- **Privacy mode** toggle in the top bar: replaces every amount with `•••• ₪` (same width, tabular). Off by default; the choice is remembered on the device (non-sensitive flag) **[C off by default]**.
- Account / card identifiers masked to last 4 (`•• 1234`). Full numbers are never rendered.
- Session expiry: modal "החיבור פג, יש להתחבר מחדש", data hidden behind it.
- Bank status chip: "בנק: קריאה בלבד · כבוי" in v1 (`BANK_DISABLED`), sync failures with time of last success.
- Never display credentials, certificates, tokens; no secrets in `VITE_*` **[C]**.

## 12. Accessibility (WCAG 2.2 AA)

Semantic HTML, real buttons/links, labels on every input, focus trap + return on dialogs, `aria-live="polite"` for job/sync status, 44px targets, contrast per §3 **[V for listed pairs]**, every chart has a "הצג כטבלה" toggle with a real `<table>`, reduced motion respected, tested at 360px.

## 13. Technology stack **[C libraries approved, D13]**

| Concern | Choice | Notes |
|---|---|---|
| Framework | React 18 + TS strict + Vite | existing skill |
| Styling | Tailwind CSS v4 + CSS variables | `@theme inline` maps semantic tokens |
| Primitives | shadcn/ui (copied into repo) on Radix | no runtime UI dependency lock-in |
| Icons | lucide-react | stroke 1.75, size tokens |
| Charts | Recharts | wrapped in `design-system/charts`; RTL handled in wrappers |
| Font | @fontsource-variable/rubik | self-hosted |
| Not added | CSS-in-JS, MUI/Chakra, chart libs besides Recharts, Storybook (deferred) | |

Claude Artifacts / Claude Data: not part of v1 (D1). Nothing in this system depends on them; tokens could be reused later for an Artifact view.

## 14. Repository structure **[P]**

```
docs/06-Design-System.md               this spec (source of truth)
portal/src/design-system/
  tokens.css                           tier 1–3 tokens, light + .dark
  theme/ThemeProvider.tsx              light/dark/system + privacy mode
  primitives/                          shadcn components (button.tsx, dialog.tsx …)
  patterns/                            EmptyState, ErrorState, DataStatus …
  charts/                              Recharts wrappers + chartPalette.ts
portal/src/components/finance/         KpiCard, SavingsCard, CategoryBreakdown …
portal/src/copy/he.ts                  all Hebrew strings
portal/src/utils/money.ts, dates.ts    formatting (existing rule)
scripts/check-design-tokens.sh         consistency check (below)
```

## 15. Governance

1. **Skill:** update `senior-frontend-dev` → "Read `docs/06-Design-System.md` before any UI work; use only tokens and components from `design-system/`; a new component needs a spec section here first."
2. **Reuse policy:** check §8 before creating a component; extend with a variant rather than duplicate.
3. **Automated checks (cheap, no new services):** `scripts/check-design-tokens.sh` run by `senior-qa` and before push: fails on hex/rgb literals outside `tokens.css`, physical direction classes (`ml-`, `pr-`, `left-`, `text-right` …), arbitrary Tailwind values (`[13px]`), inline `style=` colors.
4. **Accessibility tests:** `vitest` + `jest-axe` on components (M3); `@axe-core/playwright` on pages (M5).
5. **Visual regression & Storybook:** deferred to M5 **[P]**.
6. **Review checklist (added to senior-qa Mode A):** tokens only · logical properties · `<bdi>` on numbers · all states · a11y labels · dark mode checked · privacy mode masks new amounts · copy in `he.ts`.
7. **Versioning:** this file carries a version; breaking token changes bump minor and are listed in `CHANGELOG.md`.

## 16. Implementation roadmap **[P]** (inside M3, after M2 contract)

| Step | Content | DoD |
|---|---|---|
| DS-0 | tokens.css, Tailwind v4 theme, Rubik, ThemeProvider (light/dark/privacy), RTL provider, token check script | A token preview page renders both themes; check script passes |
| DS-1 | Primitives (15) via shadcn, RTL verified | Each has keyboard + axe test |
| DS-2 | Shell + patterns | 360px / 768 / 1280 manual check |
| DS-3 | Finance components + chart wrappers | Values from mock API JSON only; table alternative |
| DS-4 | Dashboard assembly | T03–T08 numbers visible and matching API |

## 17. Risks, limitations, open questions

| # | Item | Type |
|---|---|---|
| R1 | shadcn/Radix RTL: some components (Select, DropdownMenu, Slider) may need manual `dir` handling | [A] verify in DS-1 |
| R2 | Recharts has no native RTL; axis/legend/tooltip placement handled in wrappers | [A] verify in DS-3 |
| R3 | Dark-mode contrast for `border.input` (3.38:1 on surface, 3.75:1 on canvas) and `warningText` (6.94:1 on `warning.bg`) | **[V]** measured 2026-12-17, both pass |
| R4 | Rubik variable font weight ~ size cost; subset to Hebrew + Latin | [P] |
| R5 | Spend-neutral color may feel unusual to users used to red/green; mitigated by explicit labels | design choice |
| Q1 | Scope: implement ≈24 components now, others documented as backlog; Storybook + visual regression deferred to M5 | **awaiting Tal** (assumed yes) |
| Q2 | Theme default: light, with light/dark/system toggle | [P] |
| Q3 | Privacy mode remembered per device | [P] |
