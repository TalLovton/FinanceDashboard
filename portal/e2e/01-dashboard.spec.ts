import { expect, test } from "@playwright/test";
import { expected, openDashboard, plain, shekels, watchOrigins } from "./support";

test.describe("T03 and T05 on the demo data", () => {
  test("T03: December shows the fixed numbers, and they equal what the API serves", async ({ page, request }) => {
    const origins = watchOrigins(page);
    await openDashboard(page);
    const region = (name: string) => page.getByRole("region", { name });
    await expect(region("הוצאה החודש")).toContainText(shekels(expected.expense));
    await expect(region("הוצאה החודש")).toContainText(String(expected.changePct)); // +9.2%
    await expect(region("ממוצע יומי")).toContainText(shekels(expected.averageDaily));
    await expect(region("תזרים נטו")).toContainText(shekels(expected.netCashflow));
    await expect(region("הכנסה בפועל")).toContainText(shekels(expected.actualIncome));
    await expect(region("יתרת עו״ש")).toContainText("לא התקבלה יתרה"); // the balance is unknown, never 0

    // The same version, the same numbers: screen against API.
    const api = await (await request.get(`/v1/dashboard?month=${expected.month}`)).json();
    expect(api.kpis.expense).toBe(expected.expense);
    expect(api.kpis.netCashflow).toBe(expected.netCashflow);
    expect(api.kpis.bankBalance).toBeNull();
    await page.goto("/settings");
    await expect(page.getByText(api.dataVersion)).toBeVisible();

    expect(origins.foreign, "no request leaves the local origin").toEqual([]);
  });

  test("T08: the savings card shows the plan values", async ({ page }) => {
    await openDashboard(page);
    const text = plain(await page.getByRole("main").innerText());
    for (const agorot of [expected.plannedBudget, expected.remainingBudget, expected.confirmedSavings, expected.savingsGap, expected.accountingSurplus]) {
      expect(text, shekels(agorot)).toContain(shekels(agorot));
    }
  });

  test("T05: filtering to the card changes expense metrics only", async ({ page }) => {
    await openDashboard(page);
    await page.getByRole("combobox", { name: "חשבון או כרטיס" }).click();
    await page.getByRole("option", { name: /כרטיס אשראי/ }).click();
    const expense = page.getByRole("region", { name: "הוצאה החודש" });
    await expect(expense).toContainText(shekels(expected.cardNet));
    await expect(expense).toContainText("לפי המסנן שנבחר");
    await expect(page.getByRole("region", { name: "תזרים נטו" })).toContainText(shekels(expected.netCashflow)); // household level
    await expect(page.getByRole("region", { name: "תזרים נטו" })).toContainText("ברמת משק הבית");
  });

  test("T06 and T07: the lights and the top ten are on the page", async ({ page }) => {
    await openDashboard(page);
    await expect(page.getByText(/חשד לכפילות|כפילות/).first()).toBeVisible();
    const rows = page.getByRole("region", { name: /הגדולות|עשר/ }).getByRole("listitem");
    await expect(rows).toHaveCount(8); // eight expenses in December, rent first
    await expect(rows.first()).toContainText("שכירות");
  });

  test("trend: a month without data is a gap, never a point at 0", async ({ page, request }) => {
    const api = await (await request.get(`/v1/dashboard?month=${expected.month}`)).json();
    const withData = api.trend.filter((p: { hasData: boolean }) => p.hasData);
    const without = api.trend.filter((p: { hasData: boolean }) => !p.hasData);
    expect(without.length, "the demo has a covered month with no rows").toBeGreaterThan(0);
    await openDashboard(page);
    const chart = page.getByTestId("trend-chart");
    await expect(chart).toBeVisible();
    await expect(chart.locator('[data-marker="expense"]')).toHaveCount(withData.length);
    await expect(chart.locator('[data-marker="income"]')).toHaveCount(withData.length);
    // the same fact in the table: "no data", not "0 ₪"
    await page.getByRole("button", { name: "הצג כטבלה" }).last().click();
    for (const p of without) {
      const [y, m] = (p.month as string).split("-");
      const row = page.getByRole("row").filter({ hasText: new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("he-IL", { month: "long", year: "numeric" }) });
      await expect(row).toContainText("אין נתונים");
      await expect(row).not.toContainText(/(^|\s)0\s*₪/);
    }
  });

  test("the trend view asks the server for the chosen number of months", async ({ page }) => {
    await openDashboard(page);
    const asked = page.waitForRequest((r) => r.url().includes("/v1/dashboard") && r.url().includes("months=3"));
    await page.getByRole("combobox", { name: "תצוגה" }).click();
    await page.getByRole("option", { name: "3 חודשים" }).click();
    await asked;
    await expect(page.getByTestId("trend-chart")).toBeVisible();
  });
});
