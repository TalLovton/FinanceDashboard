import { expect, test } from "@playwright/test";
import { expected } from "./support";

test("T10: January target 3,500 changes January only, December is untouched, no bank call", async ({ page, request }) => {
  const calls: string[] = [];
  page.on("request", (r) => calls.push(`${r.method()} ${new URL(r.url()).pathname}`));
  const decemberBefore = await (await request.get("/v1/plan/2026-12")).json();
  await page.goto("/plan");
  await page.getByRole("combobox", { name: "חודש התכנון" }).click();
  await page.getByRole("option", { name: /ינואר 2027/ }).click();
  const target = page.getByLabel(/יעד חיסכון/);
  await target.fill("3500");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByText(/התכנון נשמר/)).toBeVisible();

  const january = await (await request.get("/v1/plan/2027-01")).json();
  expect(january.savingsTargetAgorot).toBe(350000);
  expect(january.plannedIncomeAgorot - january.savingsTargetAgorot).toBe(1150000); // 11,500 if income stays fixed
  const decemberAfter = await (await request.get("/v1/plan/2026-12")).json();
  expect(decemberAfter).toEqual(decemberBefore);
  const dash = await (await request.get(`/v1/dashboard?month=${expected.month}`)).json();
  expect(dash.plan.plannedBudget).toBe(expected.plannedBudget);
  expect(calls.filter((c) => c.includes("/v1/sync"))).toEqual([]);
});

test("two parallel edits: the second, older one is refused with 409 and writes nothing", async ({ request }) => {
  const read = await (await request.get("/v1/plan/2027-02")).json();
  const body = { plannedIncomeAgorot: 1500000, savingsTargetAgorot: 300000, allowDeficit: false };
  const first = await request.put("/v1/plan/2027-02", { data: body, headers: { "Idempotency-Key": "e2e-a", "If-Match": read.planVersion } });
  expect(first.status()).toBe(200);
  const second = await request.put("/v1/plan/2027-02", {
    data: { ...body, savingsTargetAgorot: 100 }, headers: { "Idempotency-Key": "e2e-b", "If-Match": read.planVersion },
  });
  expect(second.status()).toBe(409);
  expect((await second.json()).error.code).toBe("PLAN_VERSION_MISMATCH");
  expect((await (await request.get("/v1/plan/2027-02")).json()).savingsTargetAgorot).toBe(300000);
});
