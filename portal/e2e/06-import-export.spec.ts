import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { expected, FIXTURES, shekels } from "./support";

async function chooseSource(page: Page, name: RegExp): Promise<void> {
  await page.getByRole("combobox", { name: "מקור הקובץ" }).click();
  await page.getByRole("option", { name }).click();
}

test("T09: delta.csv on the card, a double click commits once, opening again adds nothing", async ({ page, request }) => {
  const commits: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/commit")) commits.push(r.url()); });
  await page.goto("/imports");
  await chooseSource(page, /כרטיס אשראי/);
  await page.getByLabel("קובץ CSV או XLSX").setInputFiles(path.join(FIXTURES, "delta.csv"));
  await page.getByRole("button", { name: "העלאה ותצוגה מקדימה" }).click();
  await expect(page.getByText("עשר השורות הראשונות")).toBeVisible();
  await page.getByRole("button", { name: "אישור ייבוא" }).dblclick();
  await expect(page.getByText("הייבוא הושלם")).toBeVisible();
  expect(commits).toHaveLength(1);

  await page.goto("/");
  await expect(page.getByRole("region", { name: "הוצאה החודש" })).toContainText(shekels(expected.afterDelta.expense));
  const dash = await (await request.get(`/v1/dashboard?month=${expected.month}`)).json();
  expect(dash.kpis.expense).toBe(expected.afterDelta.expense);
  expect(dash.plan.remainingBudget).toBe(expected.afterDelta.remainingBudget);
  const version = dash.dataVersion;

  // the same file once more: a new preview, a new commit, and still nothing is added
  await page.goto("/imports");
  await chooseSource(page, /כרטיס אשראי/);
  await page.getByLabel("קובץ CSV או XLSX").setInputFiles(path.join(FIXTURES, "delta.csv"));
  await page.getByRole("button", { name: "העלאה ותצוגה מקדימה" }).click();
  await page.getByRole("button", { name: "אישור ייבוא" }).click();
  await expect(page.getByText(/הייבוא הושלם/)).toBeVisible();
  const again = await (await request.get(`/v1/dashboard?month=${expected.month}`)).json();
  expect(again.kpis.expense).toBe(expected.afterDelta.expense);
  expect(again.dataVersion).toBe(version);
});

test("export: a UTF-8 BOM CSV with every row and no formula-starting cell", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByText("גרסת נתונים")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "ייצוא כל הנתונים (CSV)" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^finance-export-\d{4}-\d{2}-\d{2}\.csv$/);
  const bytes = readFileSync(await file.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = bytes.toString("utf-8").replace(/^\ufeff/, "").trim().split("\r\n");
  expect(lines[0]).toBe("id,source,date,kind,alias,category,amount_ils,currency,status,cycle");
  expect(lines.length - 1).toBe(expected.afterDelta.rows);
  expect(lines.slice(1).every((l) => !/^[^,]*,[^,]*,[^,]*,[^,]*,[=+@\t]/.test(l))).toBe(true);
});

test("keyboard only: choose the source, the file and confirm without a mouse", async ({ page, request }) => {
  const csv = "id,source,date,kind,alias,category,amount_ils,currency,status,cycle\nC1-KB1,C1,2026-12-14,expense,בדיקת מקלדת,,-7,ILS,posted,\n";
  const before = await (await request.get(`/v1/dashboard?month=${expected.month}`)).json();
  await page.goto("/imports");
  await expect(page.getByRole("combobox", { name: "מקור הקובץ" })).toBeVisible();
  const focusOrder: string[] = [];
  const press = async (key: string) => { await page.keyboard.press(key); };

  await page.getByRole("combobox", { name: "מקור הקובץ" }).focus();
  await press("Enter");                       // open the list
  await press("ArrowDown");                   // move to the card
  while (!(await page.getByRole("option", { name: /כרטיס אשראי/ }).evaluate((el) => el === document.activeElement || el.getAttribute("data-highlighted") !== null))) {
    await press("ArrowDown");
  }
  await press("Enter");                       // choose it
  await expect(page.getByRole("combobox", { name: "מקור הקובץ" })).toBeFocused(); // focus comes back to the selector
  await expect(page.getByRole("combobox", { name: "מקור הקובץ" })).toContainText("כרטיס אשראי");
  await press("Tab");                         // to the file field
  focusOrder.push(await page.evaluate(() => (document.activeElement as HTMLInputElement).type));
  // the operating-system file dialog cannot be driven by a browser test: the field has keyboard focus, so it gets the file
  await page.locator(":focus").setInputFiles({ name: "kb.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf-8") });
  await press("Tab");                         // to the upload button
  await press("Enter");
  await expect(page.getByText("עשר השורות הראשונות")).toBeVisible();
  const confirm = page.getByRole("button", { name: "אישור ייבוא" });
  await confirm.focus();
  await press("Enter");
  await expect(page.getByText("הייבוא הושלם")).toBeVisible();
  expect(focusOrder).toEqual(["file"]);
  const after = await (await request.get(`/v1/dashboard?month=${expected.month}`)).json();
  expect(after.kpis.expense).toBe(before.kpis.expense + 700);
});
