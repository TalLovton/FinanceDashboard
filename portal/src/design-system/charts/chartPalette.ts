/**
 * Fixed category colours (06 §3.3). A category keeps its colour whatever its rank.
 * Classes are listed in full so Tailwind can see them; CSS variables serve Recharts.
 */

export type CategoryCode =
  | "housing" | "groceries" | "dining" | "transport" | "subscriptions"
  | "shopping" | "external_card" | "other" | "unclassified";

type Slot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

const SLOT: Record<CategoryCode, Slot> = {
  housing: 1, groceries: 2, dining: 3, transport: 4, subscriptions: 5,
  shopping: 6, external_card: 7, other: 8, unclassified: 8,
};

const BG: Record<Slot, string> = {
  1: "bg-chart-1", 2: "bg-chart-2", 3: "bg-chart-3", 4: "bg-chart-4",
  5: "bg-chart-5", 6: "bg-chart-6", 7: "bg-chart-7", 8: "bg-chart-8",
};

export function isCategoryCode(code: string): code is CategoryCode {
  return code in SLOT;
}

/** Tailwind background class for a category (unknown codes fall back to "other"). */
export function categoryBgClass(code: string): string {
  return BG[isCategoryCode(code) ? SLOT[code] : 8];
}

export const CHART_VARS = {
  expense: "var(--color-fin-expense)",
  income: "var(--color-fin-income)",
  planned: "var(--color-fin-planned)",
  grid: "var(--color-border-default)",
  axis: "var(--color-text-secondary)",
  surface: "var(--color-bg-surface)",
  overrun: "var(--color-fin-overrun)",
} as const;
