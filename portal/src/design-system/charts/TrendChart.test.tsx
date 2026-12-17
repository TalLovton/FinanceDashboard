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
    expect(container.querySelectorAll("path.recharts-line-curve").length).toBe(3);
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

  it("marks partial months with hollow markers", () => {
    const { container } = renderUi(<TrendChart points={snap.trend} size={size} />);
    const partial = snap.trend.filter((p) => p.partial).length;
    const hollow = [...container.querySelectorAll("circle")].filter((c) => c.getAttribute("fill") === "var(--color-bg-surface)");
    expect(hollow.length).toBe(partial);
  });

  it("offers the same data as a real table", async () => {
    const user = userEvent.setup();
    renderUi(<TrendChart points={snap.trend} size={size} />);
    await user.click(screen.getByRole("button", { name: "הצג כטבלה" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(snap.trend.length + 1);
    expect(screen.getAllByText(/חודש חלקי/).length).toBeGreaterThan(0);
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
