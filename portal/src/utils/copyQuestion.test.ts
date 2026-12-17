import { describe, expect, it } from "vitest";
import { snapshot } from "@/test/fixtures";
import { buildQuestion } from "./copyQuestion";
import { monthRange, nextMonth } from "./months";

describe("buildQuestion", () => {
  const text = buildQuestion({ dashboard: snapshot });

  it("contains month, coverage, data version and the category totals", () => {
    expect(text).toContain("דצמבר 2026");
    expect(text).toContain(snapshot.dataVersion);
    expect(text).toContain("מלא");
    expect(text).toContain("דיור וחשבונות");
    expect(text).toMatch(/4,800/);
  });

  it("contains no transaction ids, account or card ids, or merchant names", () => {
    const merchants = [...snapshot.topExpenses.map((t) => t.merchant), ...snapshot.warnings.duplicates.map((d) => d.merchant), ...snapshot.warnings.subscriptions.map((s) => s.merchant)];
    for (const m of merchants) expect(text).not.toContain(m);
    for (const t of snapshot.topExpenses) expect(text).not.toContain(t.id);
    for (const s of snapshot.sources) expect(text).not.toContain(s.id);
    expect(text).not.toMatch(/\d{4}[- ]?\d{4}/); // no long digit runs such as card numbers
  });

  it("names a filter by kind only, and narrows the totals to the chosen category", () => {
    const t = buildQuestion({ dashboard: { ...snapshot, filters: { sourceId: "C1" } }, category: "housing" });
    expect(t).toContain("כרטיס אשראי");
    expect(t).not.toContain("C1");
    expect(t).not.toContain("מזון וסופר");
  });
});

describe("months", () => {
  it("computes a month range and the next month", () => {
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2028-02").to).toBe("2028-02-29");
    expect(nextMonth("2026-12")).toBe("2027-01");
    expect(nextMonth("2026-03")).toBe("2026-04");
  });
});
