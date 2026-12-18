import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/App";
import { saveBlob } from "@/services/download";
import { MASK } from "@/utils/money";
import { snapshot } from "@/test/fixtures";
import { apiError, dashboardFor, demoPreview, mockApi, NEW_VERSION, txn, type Handler } from "@/test/mockApi";
import { expectNoAxeViolations, expectNoPhysicalClasses, mockViewport, renderUi } from "@/test/render";

vi.mock("@/services/download", () => ({ saveBlob: vi.fn(), exportFilename: (d: string, s?: string) => `f-${d}-${s ?? "all"}.csv` }));

const ok = (body: unknown) => ({ body });
const dash: Handler = (c) => ok(dashboardFor(c.query.get("month")));

beforeEach(() => {
  window.localStorage.clear();
  mockViewport(true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(saveBlob).mockClear();
});

function app(route = "/") {
  return renderUi(<AppRoutes />, route);
}

async function region(name: string | RegExp) {
  return within(await screen.findByRole("region", { name }));
}

describe("Dashboard page", () => {
  it("T03: shows the server numbers for the month, and refreshes nothing it computes itself", async () => {
    const api = mockApi({ "GET /v1/dashboard": dash });
    app();
    const expense = await region("הוצאה החודש");
    expect(expense.getByText(/5,960/)).toBeInTheDocument();
    expect((await region("ממוצע יומי")).getByText(/397\.33/)).toBeInTheDocument();
    expect((await region("הכנסה בפועל")).getByText(/14,000/)).toBeInTheDocument();
    expect(api.of("GET /v1/dashboard")[0]?.headers.get("Idempotency-Key")).toBeNull();
  });

  it("T05: a source filter is sent to the API and only the expense metrics carry the 'filtered' label", async () => {
    const filtered = dashboardFor(null, {
      filters: { sourceId: "C1" },
      scope: { ...snapshot.scope, "kpis.expense": "filtered", "kpis.averageDaily": "filtered", "kpis.cardNet": "filtered" },
    });
    const api = mockApi({ "GET /v1/dashboard": () => ok(filtered) });
    app("/?sourceId=C1");
    const expense = await region("הוצאה החודש");
    expect(expense.getByText(/לפי המסנן שנבחר/)).toBeInTheDocument();
    expect((await region("תזרים נטו")).getByText(/ברמת משק הבית/)).toBeInTheDocument();
    expect(api.of("GET /v1/dashboard")[0]?.query.get("sourceId")).toBe("C1");
  });

  it("T06: the three warning groups are visible", async () => {
    mockApi({ "GET /v1/dashboard": dash });
    app();
    const w = await region("נורות אזהרה");
    expect(w.getByText("חיוב כפול חשוד")).toBeInTheDocument();
    expect(w.getByText("מנויים חוזרים")).toBeInTheDocument();
    expect(w.getByText("עליות בקטגוריות")).toBeInTheDocument();
  });

  it("T07: the top-ten list keeps the server order", async () => {
    mockApi({ "GET /v1/dashboard": dash });
    app();
    const list = await region("עשר ההוצאות הגדולות");
    const merchants = list.getAllByRole("listitem").map((li) => li.textContent ?? "");
    const expected = snapshot.topExpenses.map((t) => t.merchant);
    expected.forEach((m, i) => expect(merchants[i]).toContain(m));
  });

  it("T08: the savings card shows the plan values from the API", async () => {
    mockApi({ "GET /v1/dashboard": dash });
    app();
    const s = await region("חיסכון קודם להוצאות");
    expect(s.getByText(/15,000/)).toBeInTheDocument();
    expect(s.getByText(/3,000/)).toBeInTheDocument();
    expect(s.getByText(/12,000/)).toBeInTheDocument();
    expect(s.getByText(/6,040/)).toBeInTheDocument();
  });

  it("clicking a category opens the transactions page filtered by it", async () => {
    const user = userEvent.setup();
    mockApi({ "GET /v1/dashboard": dash, "GET /v1/transactions": () => ok({ items: [txn()], nextCursor: null }) });
    app();
    const breakdown = await region("פילוח הוצאות");
    await user.click(breakdown.getAllByRole("button", { name: /דיור/ })[0]!);
    expect(await screen.findByRole("heading", { name: "עסקאות", level: 1 })).toBeInTheDocument();
  });

  it("copies a prepared question and shows a fallback dialog when the clipboard is unavailable", async () => {
    const user = userEvent.setup();
    mockApi({ "GET /v1/dashboard": dash });
    app();
    Object.defineProperty(window.navigator, "clipboard", { value: undefined, configurable: true });
    await user.click(await screen.findByRole("button", { name: "איפה אפשר לצמצם?" }));
    const dialog = await screen.findByRole("dialog");
    const text = (within(dialog).getByRole("textbox") as HTMLTextAreaElement).value;
    expect(text).toContain(snapshot.dataVersion);
    expect(text).toContain("דיור וחשבונות");
  });

  it("shows an error with the trace id and a retry when the API fails, and keeps going after retry", async () => {
    const user = userEvent.setup();
    let fail = true;
    mockApi({ "GET /v1/dashboard": (c) => (fail ? apiError(500, "INTERNAL_ERROR") : ok(dashboardFor(c.query.get("month")))) });
    app();
    expect(await screen.findByText("trace-test-1")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "ניסיון חוזר" }));
    expect(await region("הוצאה החודש")).toBeTruthy();
  });
});

describe("Sync button", () => {
  it("409 BANK_DISABLED is an expected state in plain Hebrew, not an error", async () => {
    const user = userEvent.setup();
    mockApi({ "GET /v1/dashboard": dash, "POST /v1/sync": () => apiError(409, "BANK_DISABLED") });
    app();
    await region("הוצאה החודש");
    await user.click(screen.getByRole("button", { name: "רענון" }));
    expect(await screen.findByText("סנכרון הבנק כבוי")).toBeInTheDocument();
    expect(screen.queryByText("הרענון נכשל")).not.toBeInTheDocument();
  });
});

describe("Transactions page", () => {
  const rows = [txn(), txn({ id: "t-0002-bbbb", merchant: "מסעדת הדגמה", category: "dining", date: "2026-12-08", duplicateCandidate: true, revision: 3 })];

  it("loads the month range and pages with the cursor", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      "GET /v1/dashboard": dash,
      "GET /v1/transactions": (c) => (c.query.get("cursor") ? ok({ items: [txn({ id: "t-0003-cccc", merchant: "עמוד שני" })], nextCursor: null }) : ok({ items: rows, nextCursor: "c1" })),
    });
    app("/transactions?month=2026-12");
    expect(await screen.findByText("סופר הדגמה")).toBeInTheDocument();
    const first = api.of("GET /v1/transactions")[0]!;
    expect(first.query.get("from")).toBe("2026-12-01");
    expect(first.query.get("to")).toBe("2026-12-31");
    await user.click(screen.getByRole("button", { name: "טעינת עסקאות נוספות" }));
    expect(await screen.findByText("עמוד שני")).toBeInTheDocument();
  });

  it("changes a category with If-Match, and on 409 reloads and says so", async () => {
    const user = userEvent.setup();
    let conflict = true;
    const api = mockApi({
      "GET /v1/dashboard": dash,
      "GET /v1/transactions": () => ok({ items: [txn()], nextCursor: null }),
      "PATCH /v1/transactions/:id": () => (conflict ? apiError(409, "REVISION_MISMATCH") : ok(txn({ category: "dining", revision: 2 }))),
    });
    app("/transactions?month=2026-12");
    await screen.findByText("סופר הדגמה");
    await user.click(screen.getByRole("combobox", { name: /שינוי קטגוריה/ }));
    await user.click(await screen.findByRole("option", { name: "מסעדות ומשלוחים" }));
    expect(await screen.findByText(/העסקה השתנתה בינתיים/)).toBeInTheDocument();
    expect(api.of("PATCH /v1/transactions/:id")[0]?.headers.get("If-Match")).toBe("1");
    expect(api.of("PATCH /v1/transactions/:id")[0]?.body).toEqual({ categoryOverride: "dining" });
    await waitFor(() => expect(api.of("GET /v1/transactions").length).toBeGreaterThan(1));
    conflict = false;
  });

  it("duplicate review shows the pair and a 501 becomes 'not available yet'", async () => {
    const user = userEvent.setup();
    const pair = [rows[1]!, txn({ id: "t-0004-dddd", merchant: "מסעדת הדגמה", category: "dining", date: "2026-12-08", duplicateCandidate: true })];
    mockApi({
      "GET /v1/dashboard": dash,
      "GET /v1/transactions": () => ok({ items: pair, nextCursor: null }),
      "PATCH /v1/transactions/:id": () => apiError(501, "NOT_IMPLEMENTED"),
    });
    app("/transactions?month=2026-12");
    await user.click((await screen.findAllByRole("button", { name: "בדיקת כפילות" }))[0]!);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByText("מסעדת הדגמה")).toHaveLength(2);
    await user.click(within(dialog).getByRole("button", { name: "זו כפילות" }));
    expect(await within(dialog).findByText("עדיין לא זמין")).toBeInTheDocument();
  });

  it("a warning link shows only the transactions behind it", async () => {
    mockApi({ "GET /v1/dashboard": dash, "GET /v1/transactions": () => ok({ items: rows, nextCursor: null }) });
    app("/transactions?month=2026-12&ids=t-0002-bbbb");
    expect(await screen.findByText("מסעדת הדגמה")).toBeInTheDocument();
    expect(screen.queryByText("סופר הדגמה")).not.toBeInTheDocument();
  });
});

describe("Plan page", () => {
  function planServer(opts: { staleOnPut?: boolean } = {}) {
    const plans = new Map<string, { income: number; target: number; version: string }>([["2026-12", { income: 1500000, target: 300000, version: "v-dec-0000000001" }]]);
    let counter = 1;
    return mockApi({
      "GET /v1/dashboard": (c) => {
        const m = c.query.get("month") ?? "2026-12";
        if (m > "2026-12") return apiError(422, "FUTURE_MONTH"); // like the API: a month that has not begun has no dashboard
        const p = plans.get(m);
        return p ? ok(dashboardFor(m, { plan: { ...snapshot.plan, plannedIncome: p.income, savingsTarget: p.target } })) : ok(dashboardFor(m));
      },
      "GET /v1/plan/:month": (c) => {
        const month = c.path.split("/").pop()!;
        const p = plans.get(month) ?? plans.get("2026-12")!;
        return ok({ effectiveMonth: month, plannedIncomeAgorot: p.income, savingsTargetAgorot: p.target, allowDeficit: false, planVersion: p.version });
      },
      "PUT /v1/plan/:month": (c) => {
        const b = c.body as { plannedIncomeAgorot: number; savingsTargetAgorot: number };
        const month = c.path.split("/").pop()!;
        const held = (plans.get(month) ?? plans.get("2026-12")!).version;
        if (opts.staleOnPut || (c.headers.get("If-Match") ?? held) !== held) return apiError(409, "PLAN_VERSION_MISMATCH");
        counter += 1;
        const version = `v-new-${String(counter).padStart(10, "0")}`;
        plans.set(month, { income: b.plannedIncomeAgorot, target: b.savingsTargetAgorot, version });
        return ok({ effectiveMonth: month, plannedIncomeAgorot: b.plannedIncomeAgorot, savingsTargetAgorot: b.savingsTargetAgorot, allowDeficit: false, planVersion: version });
      },
    });
  }

  it("a month without its own plan starts from the plan in force, so only the target has to change (T10)", async () => {
    const user = userEvent.setup();
    const api = planServer();
    app("/plan");
    await user.click(await screen.findByRole("combobox", { name: "חודש התכנון" }));
    await user.click(await screen.findByRole("option", { name: /ינואר 2027/ }));
    await waitFor(() => expect(screen.getByLabelText(/הכנסה חודשית/)).toHaveValue("15,000"));
    expect(screen.getByLabelText(/יעד חיסכון/)).toHaveValue("3,000");
    const target = screen.getByLabelText(/יעד חיסכון/);
    await user.clear(target);
    await user.type(target, "3500");
    await user.click(screen.getByRole("button", { name: "שמירה" }));
    expect(await screen.findByText(/התכנון נשמר/)).toBeInTheDocument();
    expect(api.of("PUT /v1/plan/:month")[0]?.body).toEqual({ plannedIncomeAgorot: 1500000, savingsTargetAgorot: 350000, allowDeficit: false });
  });

  it("sends the plan version it read as If-Match, and shows a conflict when someone else saved first", async () => {
    const user = userEvent.setup();
    const api = planServer({ staleOnPut: true });
    app("/plan");
    const target = await screen.findByLabelText(/יעד חיסכון/);
    await user.clear(target);
    await user.type(target, "2500");
    await user.click(screen.getByRole("button", { name: "שמירה" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("הנתונים השתנו בינתיים");
    const put = api.of("PUT /v1/plan/:month")[0];
    expect(put?.headers.get("If-Match")).toBe("v-dec-0000000001");
    await waitFor(() => expect(api.of("GET /v1/plan/:month").length).toBeGreaterThanOrEqual(2)); // reloaded after the 409
  });

  it("T10: saving January sends only January and leaves December as it was", async () => {
    const user = userEvent.setup();
    const api = planServer();
    app("/plan");
    await user.click(await screen.findByRole("combobox", { name: "חודש התכנון" }));
    await user.click(await screen.findByRole("option", { name: /ינואר 2027/ }));
    const income = await screen.findByLabelText(/הכנסה חודשית/); // the form is rebuilt for the new month
    await user.clear(income);
    await user.type(income, "16000");
    const target = screen.getByLabelText(/יעד חיסכון/);
    await user.clear(target);
    await user.type(target, "2000");
    await user.click(screen.getByRole("button", { name: "שמירה" }));
    expect(await screen.findByText(/התכנון נשמר/)).toBeInTheDocument();
    const puts = api.of("PUT /v1/plan/:month");
    expect(puts).toHaveLength(1);
    expect(puts[0]?.path).toBe("/v1/plan/2027-01");
    expect(puts[0]?.headers.get("Idempotency-Key")).toBeTruthy();
    expect(puts[0]?.body).toEqual({ plannedIncomeAgorot: 1600000, savingsTargetAgorot: 200000, allowDeficit: false });
    // December still reads the old plan.
    await user.click(screen.getByRole("combobox", { name: "חודש התכנון" }));
    await user.click(await screen.findByRole("option", { name: /דצמבר 2026/ }));
    await waitFor(() => expect(screen.getByLabelText(/הכנסה חודשית/)).toHaveValue("15,000"));
  });

  it("asks for explicit confirmation before saving a target above the income", async () => {
    const user = userEvent.setup();
    const api = planServer();
    app("/plan");
    const target = await screen.findByLabelText(/יעד חיסכון/);
    await user.clear(target);
    await user.type(target, "20000");
    await user.click(screen.getByRole("button", { name: "שמירה" }));
    const dlg = await screen.findByRole("alertdialog");
    expect(api.of("PUT /v1/plan/:month")).toHaveLength(0);
    await user.click(within(dlg).getByRole("button", { name: "שמירה בכל זאת" }));
    await waitFor(() => expect(api.of("PUT /v1/plan/:month")).toHaveLength(1));
    expect(api.of("PUT /v1/plan/:month")[0]?.body).toMatchObject({ allowDeficit: true });
  });
});

describe("Imports page", () => {
  function importServer(opts: { errors?: boolean } = {}) {
    let version = snapshot.dataVersion;
    const preview = opts.errors
      ? demoPreview({ validRowCount: 10, errors: [{ rowNumber: 7, field: "amount", code: "bad_amount", message: "x" }] })
      : demoPreview();
    return mockApi({
      "GET /v1/dashboard": (c) => ok(dashboardFor(c.query.get("month"), { dataVersion: version })),
      "POST /v1/imports": () => ({ status: 201, body: { importId: "imp-1", sourceId: "B1", sizeBytes: 10 } }),
      "POST /v1/imports/:id/preview": () => ok(preview),
      "POST /v1/imports/:id/commit": () => {
        version = NEW_VERSION;
        return { status: 202, body: { jobId: "job-1", status: "complete" } };
      },
      "GET /v1/jobs/:id": () => ok({ jobId: "job-1", status: "complete", stage: "done", dataVersion: NEW_VERSION, errorCode: null, counts: { new: 12, updated: 0, unchanged: 0, rejected: 0, pendingReview: 0 } }),
    });
  }

  async function upload(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("combobox", { name: "מקור הקובץ" }));
    await user.click(await screen.findByRole("option", { name: /עו״ש/ }));
    await user.upload(screen.getByLabelText("קובץ CSV או XLSX"), new File(["a,b\n1,2"], "x.csv", { type: "text/csv" }));
    await user.click(screen.getByRole("button", { name: "העלאה ותצוגה מקדימה" }));
  }

  it("T09: preview, one explicit confirm (double click sends one commit), then the new data version is shown", async () => {
    const user = userEvent.setup();
    const api = importServer();
    app("/imports");
    await upload(user);
    expect(await screen.findByText("עשר השורות הראשונות")).toBeInTheDocument();
    expect(screen.getByText("בית קפה דמה")).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "אישור ייבוא" });
    await user.dblClick(confirm);
    expect(await screen.findByText("הייבוא הושלם")).toBeInTheDocument();
    expect(await screen.findByText(NEW_VERSION)).toBeInTheDocument();
    const commits = api.of("POST /v1/imports/:id/commit");
    expect(commits).toHaveLength(1);
    expect(commits[0]?.headers.get("Idempotency-Key")).toBeTruthy();
    expect(commits[0]?.body).toEqual({ previewVersion: "pv1", allowPartial: false });
    expect(screen.queryByText(snapshot.dataVersion)).not.toBeInTheDocument();
  });

  it("row errors are listed by row number and a partial import needs an extra confirmation", async () => {
    const user = userEvent.setup();
    const api = importServer({ errors: true });
    app("/imports");
    await upload(user);
    expect(await screen.findByText((_, el) => el?.tagName === "LI" && /שורה\s*7/.test(el.textContent ?? ""))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "ייבוא השורות התקינות בלבד" }));
    const dlg = await screen.findByRole("alertdialog");
    expect(api.of("POST /v1/imports/:id/commit")).toHaveLength(0);
    await user.click(within(dlg).getByRole("button", { name: "אישור" }));
    await waitFor(() => expect(api.of("POST /v1/imports/:id/commit")).toHaveLength(1));
    expect(api.of("POST /v1/imports/:id/commit")[0]?.body).toMatchObject({ allowPartial: true });
  });
});

describe("Trend view", () => {
  it("asks the server for the latest 3 months and leaves the month list alone", async () => {
    const api = mockApi({
      "GET /v1/dashboard": (c) => {
        const d = dashboardFor(c.query.get("month"));
        const m = Number(c.query.get("months"));
        return ok(m ? { ...d, trend: d.trend.slice(-m) } : d);
      },
    });
    const user = userEvent.setup();
    app("/?view=3");
    await waitFor(() => expect(api.calls.some((c) => c.query.get("months") === "3")).toBe(true));
    expect(api.of("GET /v1/dashboard").some((c) => !c.query.has("months"))).toBe(true); // the main snapshot keeps the full trend
    await user.click(await screen.findByRole("combobox", { name: "חודש" }));
    expect((await screen.findAllByRole("option")).length).toBe(snapshot.trend.length); // not shrunk to 3
  });
});

describe("Settings page", () => {
  it("exports every source or one source as CSV through the API", async () => {
    const api = mockApi({ "GET /v1/dashboard": dash, "GET /v1/export": () => ok("id,source\r\n") });
    const user = userEvent.setup();
    app("/settings");
    await user.click(await screen.findByRole("button", { name: "ייצוא כל הנתונים (CSV)" }));
    await waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(1));
    await user.click(screen.getAllByRole("button", { name: /ייצוא מקור/ })[0]!);
    await waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(2));
    const calls = api.of("GET /v1/export");
    expect(calls[0]?.query.get("format")).toBe("csv");
    expect(calls[0]?.query.has("sourceId")).toBe(false);
    expect(calls[1]?.query.get("sourceId")).toBe(snapshot.sources[0]?.id);
  });

  it("shows an alert when the export fails", async () => {
    mockApi({ "GET /v1/dashboard": dash, "GET /v1/export": () => apiError(500, "INTERNAL") });
    const user = userEvent.setup();
    app("/settings");
    await user.click(await screen.findByRole("button", { name: "ייצוא כל הנתונים (CSV)" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("הייצוא נכשל");
  });

  it("shows read-only sources, the bank state and the versions", async () => {
    mockApi({ "GET /v1/dashboard": dash });
    app("/settings");
    expect(await screen.findByText(snapshot.dataVersion)).toBeInTheDocument();
    expect(screen.getByText(snapshot.algorithmVersion)).toBeInTheDocument();
    expect(screen.getAllByText(/קריאה בלבד · כבוי/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("listitem").length).toBeGreaterThanOrEqual(snapshot.sources.length);
  });
});

describe.each([
  ["/", "לוח בקרה"],
  ["/transactions?month=2026-12", "עסקאות"],
  ["/plan", "תכנון וחיסכון"],
  ["/imports", "ייבוא קבצים"],
  ["/settings", "הגדרות"],
])("every page %s", (route, title) => {
  beforeEach(() => {
    mockApi({ "GET /v1/dashboard": dash, "GET /v1/transactions": () => ok({ items: [txn({ amountAgorot: 123456 })], nextCursor: null }) });
  });

  it("has no axe violations and no physical direction classes", async () => {
    const { container } = app(route);
    await screen.findByRole("heading", { name: title, level: 1 });
    await waitFor(() => expect(screen.queryByText("טוען…")).not.toBeInTheDocument());
    await expectNoAxeViolations(container);
    expectNoPhysicalClasses();
  });

  it("privacy mode masks every amount", async () => {
    const user = userEvent.setup();
    app(route);
    await screen.findByRole("heading", { name: title, level: 1 });
    await waitFor(() => expect(screen.queryByText("טוען…")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "מצב פרטיות" }));
    const amounts = Array.from(document.body.querySelectorAll("bdi.num")).filter((el) => /₪/.test(el.textContent ?? ""));
    amounts.forEach((el) => expect(el.textContent).toBe(MASK));
    if (route === "/" || route.startsWith("/transactions")) expect(amounts.length).toBeGreaterThan(0);
  });
});
