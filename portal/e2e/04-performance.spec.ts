import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { EVIDENCE_QA, expected, shekels } from "./support";

const OPENS = 50;
const TARGET_P95_MS = 3000; // 05: a saved screen loads within 3 s at p95 (the cloud target; this run is local only)

test("50 dashboard opens: p95 load time on this machine (local, not cloud)", async ({ browser }) => {
  const times: number[] = [];
  for (let i = 0; i < OPENS; i++) {
    const context = await browser.newContext({ locale: "he-IL", timezoneId: "Asia/Jerusalem" }); // a cold browser each time
    const page = await context.newPage();
    const started = Date.now();
    await page.goto("/");
    await expect(page.getByRole("region", { name: "הוצאה החודש" })).toContainText(shekels(expected.expense));
    await expect(page.getByTestId("trend-chart")).toBeVisible();
    times.push(Date.now() - started);
    await context.close();
  }
  const sorted = [...times].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] as number;
  const report = {
    label: "local, not cloud: Vite dev server and in-memory API on one machine, cold browser context per open",
    opens: OPENS, p50Ms: at(0.5), p95Ms: at(0.95), maxMs: sorted[sorted.length - 1], minMs: sorted[0], targetP95Ms: TARGET_P95_MS,
    measured: "navigation start until the December expense and the trend chart are visible",
  };
  mkdirSync(EVIDENCE_QA, { recursive: true });
  writeFileSync(path.join(EVIDENCE_QA, "perf-local.json"), JSON.stringify(report, null, 2) + "\n");
  expect(report.p95Ms).toBeLessThan(TARGET_P95_MS);
});
