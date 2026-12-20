import { mkdirSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EVIDENCE_QA, PAGES } from "./support";

const SCREENS = path.join(EVIDENCE_QA, "screens");
const WIDTHS = [360, 768, 1280] as const;
const THEMES = ["light", "dark"] as const;

async function settle(page: Page, name: string): Promise<void> {
  await expect(page.getByRole("main")).toBeVisible();
  if (name === "dashboard") {
    await expect(page.getByTestId("trend-chart")).toBeVisible();
    await expect(page.getByRole("region", { name: "הוצאה החודש" })).toContainText("₪");
  }
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
}

test.beforeAll(() => mkdirSync(SCREENS, { recursive: true }));

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test(`every page at ${width}px in ${theme}: no axe violations, no sideways scroll, no console problems, screenshot`, async ({ page }) => {
      const problems: string[] = [];
      page.on("console", (m) => {
        if (["error", "warning"].includes(m.type())) problems.push(`${m.type()}: ${m.text().slice(0, 160)}`);
      });
      page.on("pageerror", (e) => problems.push(`pageerror: ${e.message.slice(0, 160)}`));
      await page.addInitScript((t) => window.localStorage.setItem("fd.theme", t), theme);
      await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
      for (const p of PAGES) {
        await page.goto(p.path);
        await settle(page, p.name);
        expect(await page.evaluate(() => document.documentElement.getAttribute("dir")), "right to left").toBe("rtl");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${p.name} scrolls sideways`).toBe(true);
        const axe = await new AxeBuilder({ page }).analyze();
        expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes[0]?.target.join(" ")}`), `${p.name} axe`).toEqual([]);
        await page.screenshot({ path: path.join(SCREENS, `${p.name}-${width}-${theme}.png`), fullPage: true });
      }
      expect(problems).toEqual([]);
    });
  }
}
