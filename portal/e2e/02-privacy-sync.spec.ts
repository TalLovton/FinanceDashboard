import { expect, test } from "@playwright/test";
import { openDashboard, PAGES } from "./support";

const MONEY = /-?\d[\d,]*(\.\d+)?\s*₪/;

test("privacy mode masks every amount on every page", async ({ page }) => {
  await openDashboard(page);
  await page.goto("/settings");
  await page.getByRole("switch", { name: "מצב פרטיות" }).click();
  for (const p of PAGES) {
    await page.goto(p.path);
    await expect(page.getByRole("main")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const text = await page.getByRole("main").innerText();
    expect(text, `${p.name} shows an unmasked amount`).not.toMatch(MONEY);
    if (["dashboard", "transactions"].includes(p.name)) expect(text, p.name).toContain("••••");
    // numbers typed into fields are amounts too
    for (const input of await page.getByRole("main").locator("input[type=text], input:not([type])").all()) {
      expect(await input.inputValue(), `${p.name} field`).not.toMatch(/\d{1,3}(,\d{3})+|\d{4,}/);
    }
  }
});

test("sync is disabled: plain Hebrew, not an error", async ({ page }) => {
  await openDashboard(page);
  const sync = page.waitForResponse((r) => r.url().includes("/v1/sync"));
  await page.getByRole("button", { name: "רענון" }).click();
  expect((await sync).status()).toBe(409);
  await expect(page.getByText("סנכרון הבנק כבוי")).toBeVisible();
  await expect(page.getByText("הרענון נכשל")).toHaveCount(0);
});
