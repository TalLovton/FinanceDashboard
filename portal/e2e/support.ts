import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
export const FIXTURES = path.join(ROOT, "fixtures");
export const EVIDENCE_QA = path.join(ROOT, "docs", "evidence", "qa");

export interface Expected {
  month: string;
  rows: number;
  expense: number;
  priorComparable: number;
  changePct: number;
  averageDaily: number;
  netCashflow: number;
  actualIncome: number;
  plannedBudget: number;
  remainingBudget: number;
  confirmedSavings: number;
  savingsGap: number;
  accountingSurplus: number;
  cardNet: number;
  afterDelta: { expense: number; remainingBudget: number; rows: number };
}

/** The fixed results of the synthetic fixtures. Specs compare the screen with these, never with constants of their own. */
export const expected: Expected = JSON.parse(readFileSync(path.join(FIXTURES, "expected.json"), "utf-8")) as Expected;

/** Agorot as the screen writes shekels: grouped thousands, decimals only when there are any. */
export function shekels(agorot: number): string {
  const whole = agorot % 100 === 0;
  return (agorot / 100).toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
}

/** Text of a region with invisible direction marks and non-breaking spaces turned into plain characters. */
export function plain(text: string | null): string {
  return (text ?? "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\u00a0/g, " ");
}

export async function openDashboard(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByRole("region", { name: "הוצאה החודש" })).toContainText(shekels(expected.expense));
}

export const PAGES = [
  { name: "dashboard", path: "/" },
  { name: "transactions", path: "/transactions" },
  { name: "plan", path: "/plan" },
  { name: "imports", path: "/imports" },
  { name: "settings", path: "/settings" },
] as const;

/** Every request the page makes must stay on the local origin: nothing is sent to a model, a CDN or any other host. */
export function watchOrigins(page: Page): { foreign: string[] } {
  const seen = { foreign: [] as string[] };
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) {
      seen.foreign.push(url.origin);
    }
  });
  return seen;
}
