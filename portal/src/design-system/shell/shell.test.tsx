import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFilters } from "@/hooks/useFilters";
import { expectNoAxeViolations, expectNoPhysicalClasses, mockViewport, renderUi } from "@/test/render";
import { AppShell, type ChromeData } from ".";
import { MonthPicker } from "./MonthPicker";

const chrome: ChromeData = {
  months: ["2026-10", "2026-11", "2026-12"],
  availableViews: [1, 3],
  sources: [{ id: "B1", label: "עו״ש" }, { id: "C1", label: "כרטיס" }],
  status: { state: "ok", asOf: "2026-12-15", demo: true, bankOff: true },
  onRefresh: vi.fn(),
};

function Shell() {
  return (
    <Routes>
      <Route element={<AppShell chrome={chrome} />}>
        <Route index element={<p>עמוד הבית</p>} />
        <Route path="plan" element={<p>עמוד התכנון</p>} />
      </Route>
    </Routes>
  );
}

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("AppShell, desktop", () => {
  it("renders the sidebar with the five pages, the top bar controls and the page", async () => {
    mockViewport(true);
    const { container } = renderUi(<Shell />, "/plan");
    const nav = screen.getByRole("navigation", { name: "ניווט ראשי" });
    expect(within(nav).getAllByRole("link")).toHaveLength(5);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("תכנון וחיסכון");
    expect(within(nav).getByRole("link", { name: "תכנון וחיסכון" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("עמוד התכנון")).toBeInTheDocument();
    for (const name of ["ערכת נושא", "מצב פרטיות", "רענון", "פרופיל", "חודש", "חשבון או כרטיס"]) {
      expect(screen.getByRole(name === "חודש" || name === "חשבון או כרטיס" ? "combobox" : "button", { name })).toBeInTheDocument();
    }
    expect(screen.getByText("נתוני דמה")).toBeInTheDocument();
    expect(screen.getByText("בנק: קריאה בלבד · כבוי")).toBeInTheDocument();
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });

  it("collapses the sidebar and remembers it across a remount", async () => {
    mockViewport(true);
    const user = userEvent.setup();
    const first = renderUi(<Shell />);
    await user.click(screen.getByRole("button", { name: "כיווץ תפריט" }));
    expect(screen.getByRole("button", { name: "הרחבת תפריט" })).toHaveAttribute("aria-expanded", "false");
    expect(window.localStorage.getItem("fd.sidebar")).toBe("collapsed");
    expect(screen.getByRole("link", { name: "לוח בקרה" })).toBeInTheDocument(); // icon-only links keep their name
    first.unmount();
    renderUi(<Shell />);
    expect(screen.getByRole("button", { name: "הרחבת תפריט" })).toBeInTheDocument();
  });

  it("privacy toggle in the top bar flips aria-pressed and is remembered", async () => {
    mockViewport(true);
    const user = userEvent.setup();
    renderUi(<Shell />);
    const btn = screen.getByRole("button", { name: "מצב פרטיות" });
    expect(btn).toHaveAttribute("aria-pressed", "false");
    await user.click(btn);
    expect(btn).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem("fd.privacy")).toBe("on");
  });
});

describe("AppShell, mobile", () => {
  it("uses a five-item bottom nav and no sidebar, and moves filters into a sheet", async () => {
    mockViewport(false);
    const user = userEvent.setup();
    const { container } = renderUi(<Shell />);
    const nav = screen.getByRole("navigation", { name: "ניווט ראשי" });
    expect(within(nav).getAllByRole("link")).toHaveLength(5);
    expect(nav).toHaveClass("fixed", "bottom-0");
    expect(screen.queryByRole("button", { name: "כיווץ תפריט" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "חשבון או כרטיס" })).not.toBeInTheDocument();
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole("button", { name: "מסננים" }));
    const sheet = await screen.findByRole("dialog", { name: "מסננים" });
    expect(within(sheet).getByRole("combobox", { name: "חשבון או כרטיס" })).toBeInTheDocument();
    expect(within(sheet).getByRole("combobox", { name: "תצוגה" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
  });
});

function Probe() {
  const { filters, setFilters } = useFilters();
  const loc = useLocation();
  return (
    <div>
      <output data-testid="url">{loc.search}</output>
      <output data-testid="f">{JSON.stringify(filters)}</output>
      <button onClick={() => setFilters({ month: "2026-11", view: 3, sourceId: "C1", category: "dining" })}>set</button>
      <button onClick={() => setFilters({ sourceId: undefined, view: 1 })}>clear</button>
    </div>
  );
}

describe("useFilters", () => {
  it("round-trips month, view, source and category through the URL, and clears them", async () => {
    const user = userEvent.setup();
    renderUi(<Probe />);
    await user.click(screen.getByText("set"));
    expect(screen.getByTestId("url")).toHaveTextContent("month=2026-11");
    expect(JSON.parse(screen.getByTestId("f").textContent ?? "")).toMatchObject({ month: "2026-11", view: 3, sourceId: "C1", category: "dining" });
    await user.click(screen.getByText("clear"));
    expect(screen.getByTestId("url")).not.toHaveTextContent("sourceId");
    expect(screen.getByTestId("url")).not.toHaveTextContent("view=");
  });
  it("starts from the URL and ignores invalid values", () => {
    renderUi(<Probe />, "/?month=2026-13&view=7&sourceId=B1");
    expect(JSON.parse(screen.getByTestId("f").textContent ?? "")).toMatchObject({ view: 1, sourceId: "B1" });
    expect(JSON.parse(screen.getByTestId("f").textContent ?? "").month).toBeUndefined();
  });
});

describe("MonthPicker", () => {
  it("steps between months, disables at the ends and mirrors the chevrons in RTL", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const props = { months: chrome.months, onChange, view: 1 as const, onViewChange: vi.fn(), availableViews: [1, 3] as const };
    const { rerender } = renderUi(<MonthPicker {...props} value="2026-11" />);
    await user.click(screen.getByRole("button", { name: "החודש הקודם" }));
    expect(onChange).toHaveBeenCalledWith("2026-10");
    await user.click(screen.getByRole("button", { name: "החודש הבא" }));
    expect(onChange).toHaveBeenCalledWith("2026-12");
    expect(screen.getByRole("button", { name: "החודש הקודם" })).toHaveClass("rtl:[&_svg]:-scale-x-100");
    rerender(<MonthPicker {...props} value="2026-12" />);
    expect(screen.getByRole("button", { name: "החודש הבא" })).toBeDisabled();
  });
});
