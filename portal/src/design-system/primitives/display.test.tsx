import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { expectNoAxeViolations, expectNoPhysicalClasses, renderUi } from "@/test/render";
import { Badge, Tag } from "./badge";
import { Progress } from "./progress";
import { Skeleton } from "./skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

describe("Badge / Tag", () => {
  it("renders text for every variant (colour is never the only signal)", async () => {
    const { container } = renderUi(
      <>{(["neutral", "success", "warning", "info", "danger", "outline"] as const).map((v) => <Badge key={v} variant={v}>{`תג ${v}`}</Badge>)}<Tag>סילוק</Tag></>,
    );
    expect(screen.getAllByText(/תג|סילוק/)).toHaveLength(7);
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });
});

describe("Tabs", () => {
  it("moves between tabs with arrow keys in RTL (ArrowLeft goes to the next tab)", async () => {
    const user = userEvent.setup();
    const { container } = renderUi(
      <Tabs defaultValue="a">
        <TabsList aria-label="תצוגה">
          <TabsTrigger value="a">ראשון</TabsTrigger>
          <TabsTrigger value="b">שני</TabsTrigger>
        </TabsList>
        <TabsContent value="a">תוכן א</TabsContent>
        <TabsContent value="b">תוכן ב</TabsContent>
      </Tabs>,
    );
    await user.tab();
    expect(screen.getByRole("tab", { name: "ראשון" })).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "שני" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByText("תוכן ב")).toBeVisible();
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });
});

describe("Skeleton", () => {
  it("is hidden from assistive technology", async () => {
    const { container } = renderUi(<Skeleton data-testid="s" className="h-6 w-32" />);
    expect(screen.getByTestId("s")).toHaveAttribute("aria-hidden", "true");
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });
});

describe("Progress", () => {
  it("exposes progressbar semantics, fills from the inline start and clamps", async () => {
    const { container, rerender } = renderUi(<Progress value={50} max={200} aria-label="התקדמות לעבר יעד החיסכון" />);
    const bar = screen.getByRole("progressbar", { name: "התקדמות לעבר יעד החיסכון" });
    expect(bar).toHaveAttribute("aria-valuenow", "50");
    expect(bar.firstElementChild).toHaveStyle({ width: "25%" });
    rerender(<Progress value={999} max={200} aria-label="התקדמות לעבר יעד החיסכון" />);
    const clamped = screen.getByRole("progressbar");
    expect(clamped).toHaveAttribute("aria-valuenow", "200");
    expect(clamped.firstElementChild).toHaveStyle({ width: "100%" });
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });
});

describe("Tooltip", () => {
  it("shows on keyboard focus and is described by its content", async () => {
    const user = userEvent.setup();
    renderUi(
      <Tooltip>
        <TooltipTrigger asChild><button>מידע</button></TooltipTrigger>
        <TooltipContent>הסבר קצר</TooltipContent>
      </Tooltip>,
    );
    await user.tab();
    expect((await screen.findAllByText("הסבר קצר")).length).toBeGreaterThan(0);
    expectNoPhysicalClasses();
  });
});
