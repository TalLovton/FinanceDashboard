import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations, expectNoPhysicalClasses, renderUi } from "@/test/render";
import { snapshot as snap } from "@/test/fixtures";
import type { Transaction } from "@/models";
import { CategoryBreakdown, KpiCard, SavingsCard, TopTenList, TransactionCard, TransactionCardList, TransactionTable, WarningCard } from ".";

const explanation = { formula: "נוסחה בדיקה", period: "1.12–15.12", onShowTransactions: vi.fn() };
const base = { period: "דצמבר", explanation };

beforeEach(() => window.localStorage.clear());

describe("KpiCard", () => {
  it("shows the server value, a meaning-based delta with words, and opens 'how calculated'", async () => {
    const user = userEvent.setup();
    const { container } = renderUi(<KpiCard {...base} label="הוצאה החודש" value={snap.kpis.expense} deltaTenths={snap.kpis.changePctTenths} deltaKind="spend" />);
    expect(screen.getByText(/5,960/)).toBeInTheDocument();
    expect(screen.getByText(/9\.2%/)).toBeInTheDocument();
    expect(screen.getByText("עלייה בהוצאה")).toBeInTheDocument();
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole("button", { name: /איך חושב/ }));
    const dlg = await screen.findByRole("dialog");
    expect(within(dlg).getByText("נוסחה בדיקה")).toBeInTheDocument();
    await user.click(within(dlg).getByRole("button", { name: "הצג עסקאות" }));
    expect(explanation.onShowTransactions).toHaveBeenCalledOnce();
  });

  it("savings up uses the success tone; spend up uses the overrun tone", () => {
    renderUi(<><KpiCard {...base} label="א" value={1} deltaTenths={50} deltaKind="savings" /><KpiCard {...base} label="ב" value={1} deltaTenths={50} deltaKind="spend" /></>);
    expect(screen.getByText("עלייה בחיסכון").closest("p")).toHaveClass("text-success");
    expect(screen.getByText("עלייה בהוצאה").closest("p")).toHaveClass("text-overrun");
  });

  it("never shows an unknown value or missing baseline as zero", () => {
    renderUi(<><KpiCard {...base} label="יתרה" value={null} unknownText="לא התקבלה יתרה" /><KpiCard {...base} label="השוואה" value={100} deltaTenths={null} /></>);
    expect(screen.getByText("לא התקבלה יתרה")).toBeInTheDocument();
    expect(screen.getByText("ללא בסיס השוואה")).toBeInTheDocument();
  });

  it("masks amounts in privacy mode and renders loading and error states", async () => {
    window.localStorage.setItem("fd.privacy", "on");
    const onRetry = vi.fn();
    renderUi(<><KpiCard {...base} label="א" value={596000} /><KpiCard {...base} label="ב" value={null} loading /><KpiCard {...base} label="ג" value={null} error={{ traceId: "tr-1", onRetry }} /></>);
    expect(screen.getByText(/••••/)).toBeInTheDocument();
    expect(screen.queryByText(/5,960/)).not.toBeInTheDocument();
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("tr-1");
    await userEvent.setup().click(screen.getByRole("button", { name: "ניסיון חוזר" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("flags a partial period", () => {
    renderUi(<KpiCard {...base} label="א" value={1} partial />);
    expect(screen.getByText("כיסוי חלקי")).toBeInTheDocument();
  });
});

describe("SavingsCard", () => {
  it("shows P, S, B, R, progress, gap and the planning caption", async () => {
    const { container } = renderUi(<SavingsCard plan={snap.plan} />);
    expect(screen.getByText("יתרה להוצאה")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "התקדמות לעבר יעד החיסכון" })).toHaveAttribute("aria-valuenow", String(snap.plan.confirmedSavings));
    expect(screen.getByText("הקצאה מתוכננת, לא העברה בנקאית")).toBeInTheDocument();
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });
  it("shows actual income against the plan and the accounting surplus, with the server values and an explanation (T08)", () => {
    renderUi(<SavingsCard plan={{ ...snap.plan, actualIncome: 1400000, incomeVsPlan: -100000, accountingSurplus: 804000 }} />);
    const surplus = screen.getByText("עודף חשבונאי").closest("div");
    expect(surplus).toHaveTextContent("8,040");
    expect(screen.getByText("הכנסה בפועל").closest("div")).toHaveTextContent("14,000");
    expect(screen.getByText("הפרש מול ההכנסה המתוכננת").closest("div")).toHaveTextContent(/-1,000|1,000-/);
    expect(screen.getByText(/שונה מתזרים הבנק/)).toBeInTheDocument();
  });
  it("switches to the overrun state with a negative remaining amount", () => {
    renderUi(<SavingsCard plan={{ ...snap.plan, overspend: true, remainingBudget: -45000 }} />);
    expect(screen.getByText("חריגה")).toBeInTheDocument();
    expect(document.querySelector("[data-state='overrun']")).toHaveClass("text-overrun");
    expect(document.body.textContent).toContain("-");
  });
  it("shows unknown (not 0) when savings are not tracked and hides progress", () => {
    renderUi(<SavingsCard plan={{ ...snap.plan, confirmedSavings: null, savingsGap: null }} />);
    expect(screen.getAllByText("לא ידוע").length).toBe(2);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
  it("explains an unconfigured plan", () => {
    renderUi(<SavingsCard plan={{ ...snap.plan, configured: false }} />);
    expect(screen.getByText("עוד לא הוגדרו הכנסה מתוכננת ויעד חיסכון")).toBeInTheDocument();
  });
});

describe("CategoryBreakdown", () => {
  it("lists categories largest first, filters on click and offers a real table", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const { container } = renderUi(<CategoryBreakdown rows={[...snap.categoryBreakdown].reverse()} onSelect={onSelect} />);
    const first = within(screen.getByRole("region", { name: "פילוח הוצאות" })).getAllByRole("listitem")[0]!;
    expect(first).toHaveTextContent("דיור וחשבונות");
    await user.click(within(first).getByRole("button"));
    expect(onSelect).toHaveBeenCalledWith("housing");
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole("button", { name: "הצג כטבלה" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(snap.categoryBreakdown.length + 1);
    expectNoPhysicalClasses();
  });
  it("renders empty and error states", () => {
    renderUi(<><CategoryBreakdown rows={[]} /><CategoryBreakdown rows={undefined} error={{ traceId: "tr-2" }} /></>);
    expect(screen.getByText("אין הוצאות בתקופה")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("tr-2");
  });
});

describe("WarningCard", () => {
  it("shows the three groups with counts and reasons, and reports 'show transactions'", async () => {
    const user = userEvent.setup();
    const onShow = vi.fn();
    const { container } = renderUi(<WarningCard warnings={snap.warnings} onShowTransactions={onShow} />);
    expect(screen.getByText("חיוב כפול חשוד")).toBeInTheDocument();
    expect(screen.getByText("מנויים חוזרים")).toBeInTheDocument();
    expect(screen.getByText("עליות בקטגוריות")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "הצג עסקאות" })[0]!);
    expect(onShow).toHaveBeenCalledWith("duplicates", snap.warnings.duplicates[0]!.transactionIds);
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });
  it("has an explicit clean state and an explicit insufficient-history state", () => {
    const clean = { ...snap.warnings, duplicatePairs: 0, duplicates: [], subscriptionCount: 0, subscriptions: [], topIncreases: [] };
    renderUi(<><WarningCard warnings={clean} /><WarningCard warnings={{ ...clean, state: "insufficient_history", duplicatePairs: 1 }} /></>);
    expect(screen.getByText("לא נמצאו חריגות בנתונים הזמינים")).toBeInTheDocument();
    expect(screen.getAllByText("אין מספיק היסטוריה לזיהוי מנויים ועליות").length).toBe(2);
  });
});

const TXN: Transaction = {
  id: "t1", sourceId: "C1234567", date: "2026-12-08", merchant: "<b>Cafe</b> 😀", category: "dining", categoryOrigin: "source",
  amountAgorot: -20000, currency: "ILS", status: "pending", kind: "expense", cycle: null, revision: 1, duplicateCandidate: true,
};

describe("Transactions", () => {
  it("renders untrusted merchant text as plain text, with tags and a masked source", async () => {
    const { container } = renderUi(<TransactionTable items={[TXN, { ...TXN, id: "t2", kind: "refund", amountAgorot: 5000, status: "posted", duplicateCandidate: false }]} />);
    expect(screen.getAllByText("<b>Cafe</b> 😀").length).toBe(2);
    expect(container.querySelector("b")).toBeNull();
    expect(screen.getByText("ממתין")).toBeInTheDocument();
    expect(screen.getByText("זיכוי")).toBeInTheDocument();
    expect(screen.getByText("חשד לכפילות")).toBeInTheDocument();
    expect(screen.getAllByText("•• 4567").length).toBe(2);
    expect(screen.queryByText(/C1234567/)).not.toBeInTheDocument();
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });
  it("shows the same facts as cards on mobile, with masked amounts in privacy mode", () => {
    window.localStorage.setItem("fd.privacy", "on");
    renderUi(<TransactionCardList items={[TXN]} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText(/••••/)).toBeInTheDocument();
    expect(screen.queryByText(/200/)).not.toBeInTheDocument();
  });
  it("has empty, loading and error states", () => {
    renderUi(<><TransactionTable items={[]} /><TransactionTable items={undefined} loading /><TransactionTable items={undefined} error={{ traceId: "tr-3" }} /></>);
    expect(screen.getByText("לא נמצאו עסקאות")).toBeInTheDocument();
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("tr-3");
  });
  it("TransactionCard on its own is an item", () => {
    renderUi(<ul><TransactionCard txn={TXN} /></ul>);
    expect(screen.getByRole("listitem")).toBeInTheDocument();
  });
});

describe("TopTenList", () => {
  it("lists the server's items in the server's order, with rent first", async () => {
    const { container } = renderUi(<TopTenList items={snap.topExpenses} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(snap.topExpenses.length);
    expect(items[0]).toHaveTextContent(snap.topExpenses[0]!.merchant);
    expect(items[0]).toHaveTextContent("4,500");
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });
});
