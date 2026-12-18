import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { snapshot as snap } from "@/test/fixtures";
import { expectNoAxeViolations, expectNoPhysicalClasses, renderUi } from "@/test/render";
import { TrendChart } from "./TrendChart";

const size = { width: 640, height: 260 };

describe("TrendChart", () => {
  it("renders an SVG with two series and a dashed target, plus a legend and an accessible name", async () => {
    const { container } = renderUi(<TrendChart points={snap.trend} size={size} />);
    expect(screen.getByRole("img", { name: "מגמה" })).toBeInTheDocument();
    expect(container.querySelector("svg.recharts-surface")).not.toBeNull();
    expect(container.querySelectorAll("path.recharts-line-curve").length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector("path[stroke-dasharray='6 4']")).not.toBeNull();
    expect(screen.getByText("יעד הוצאה")).toBeInTheDocument(); // legend
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });

  it("runs time right to left (reversed x axis) and puts the amount axis on the right", () => {
    const { container } = renderUi(<TrendChart points={snap.trend} size={size} />);
    const x = [...container.querySelectorAll(".recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value")].map((t) => Number(t.getAttribute("x")));
    expect(x.length).toBe(snap.trend.length);
    expect(x[0]!).toBeGreaterThan(x[x.length - 1]!); // earliest month is the right-most tick
    const y = container.querySelector(".recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value");
    expect(y?.getAttribute("orientation")).toBe("right");
    expect(Number(y?.getAttribute("x"))).toBeGreaterThan(Math.max(...x)); // amounts sit to the right of the plot
  });

  const pt = (month: string, over: Partial<(typeof snap.trend)[number]> = {}) =>
    ({ month, expenseAgorot: 100000, incomeAgorot: 200000, partial: false, hasData: true, targetAgorot: 90000, ...over });
  /** Dashed paths that actually draw a line (an empty series may still leave a path element behind). */
  const dashedSegments = (c: HTMLElement) =>
    [...c.querySelectorAll("path[stroke-dasharray='4 4']")].filter((p) => /L/.test(p.getAttribute("d") ?? ""));
  const markers = (c: HTMLElement, series: string) => [...c.querySelectorAll(`[data-marker="${series}"]`)];

  it("does not plot a month without data as zero: no marker, and the line is not drawn down to it", () => {
    const points = [pt("2026-09", { expenseAgorot: 0, incomeAgorot: 0, partial: true, hasData: false }), pt("2026-10"), pt("2026-11"), pt("2026-12")];
    const { container } = renderUi(<TrendChart points={points} size={size} />);
    expect(markers(container, "expense")).toHaveLength(3);
    expect(markers(container, "income")).toHaveLength(3);
    const y = (el: Element) => Number(el.getAttribute("cx") ?? el.getAttribute("x"));
    const xs = new Set(markers(container, "expense").map(y));
    expect(xs.size).toBe(3);
    // the zero baseline is never touched by a data point: the lowest marker is above the axis line
    const axisBottom = Math.max(...[...container.querySelectorAll(".recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value")].map((t) => Number(t.getAttribute("y"))));
    for (const m of markers(container, "expense")) expect(Number(m.getAttribute("cy"))).toBeLessThan(axisBottom);
  });

  it("a genuinely partial month with data gets a hollow marker and a dashed segment; full months stay solid", () => {
    const points = [pt("2026-10"), pt("2026-11"), pt("2026-12", { partial: true })];
    const { container } = renderUi(<TrendChart points={points} size={size} />);
    const expense = markers(container, "expense");
    expect(expense).toHaveLength(3);
    expect(expense.filter((m) => m.getAttribute("fill") === "var(--color-bg-surface)")).toHaveLength(1); // only December is hollow
    expect(dashedSegments(container)).toHaveLength(2); // one per series: previous full month to the partial month
  });

  it("draws no dashed segment when no month is partial", () => {
    const { container } = renderUi(<TrendChart points={[pt("2026-10"), pt("2026-11"), pt("2026-12")]} size={size} />);
    expect(dashedSegments(container)).toHaveLength(0);
  });

  it("a gap in the middle breaks the line instead of bridging or dropping to zero", () => {
    const points = [pt("2026-10"), pt("2026-11", { expenseAgorot: 0, incomeAgorot: 0, hasData: false }), pt("2026-12")];
    const { container } = renderUi(<TrendChart points={points} size={size} />);
    expect(markers(container, "expense")).toHaveLength(2);
    const solid = [...container.querySelectorAll("path.recharts-line-curve")].filter((p) => p.getAttribute("stroke-dasharray") === null);
    // October and December are never joined: every solid path that has a segment stays on one side of the gap
    const mid = Number(markers(container, "expense")[0]?.getAttribute("cx"));
    const xsOf = (d: string) => [...d.matchAll(/[ML]\s*([\d.]+)/g)].map((m) => Number(m[1]));
    for (const c of solid) {
      const xs = xsOf(c.getAttribute("d") ?? "");
      if (xs.length > 1) expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(Math.abs(mid - Number(markers(container, "expense")[1]?.getAttribute("cx"))) * 0.99);
    }
  });

  it("older snapshots without hasData are treated as having data", () => {
    const legacy = [pt("2026-11"), pt("2026-12")].map((p) => { const { hasData, ...rest } = p; void hasData; return rest; }) as unknown as typeof snap.trend;
    const { container } = renderUi(<TrendChart points={legacy} size={size} />);
    expect(markers(container, "expense")).toHaveLength(2);
  });

  it("offers the same data as a real table", async () => {
    const user = userEvent.setup();
    const points = [...snap.trend.slice(1), pt("2027-01", { partial: true })];
    renderUi(<TrendChart points={points} size={size} />);
    await user.click(screen.getByRole("button", { name: "הצג כטבלה" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(points.length + 1);
    expect(screen.getAllByText(/חודש חלקי/).length).toBeGreaterThan(0);
  });

  it("the table says there is no data for a month without data, not 0 ₪", async () => {
    const user = userEvent.setup();
    const points = [pt("2026-09", { expenseAgorot: 0, incomeAgorot: 0, partial: true, hasData: false }), pt("2026-10")];
    renderUi(<TrendChart points={points} size={size} />);
    await user.click(screen.getByRole("button", { name: "הצג כטבלה" }));
    const row = screen.getByRole("row", { name: /ספטמבר 2026/ });
    expect(row).toHaveTextContent("אין נתונים");
    expect(row.textContent).not.toMatch(/0\s*₪/);
  });

  it("masks axis labels and table amounts in privacy mode", async () => {
    window.localStorage.setItem("fd.privacy", "on");
    const user = userEvent.setup();
    const { container } = renderUi(<TrendChart points={snap.trend} size={size} />);
    expect(container.querySelector(".recharts-yAxis-tick-labels")?.textContent).toContain("••••");
    await user.click(screen.getByRole("button", { name: "הצג כטבלה" }));
    expect(screen.getByRole("table").textContent).not.toMatch(/\d,\d{3}/);
    window.localStorage.clear();
  });

  it("has empty, loading and error states", () => {
    renderUi(<><TrendChart points={[]} /><TrendChart points={undefined} loading /><TrendChart points={undefined} error={{ traceId: "tr-9" }} /></>);
    expect(screen.getByText("אין מספיק חודשים להצגת מגמה")).toBeInTheDocument();
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("tr-9");
  });
});
