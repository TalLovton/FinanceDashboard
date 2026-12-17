import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChevronLeft } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations, expectNoPhysicalClasses, renderUi } from "@/test/render";
import { Button } from "./button";
import { IconButton } from "./icon-button";

describe("Button", () => {
  it("renders every variant as a real button that defaults to type=button", async () => {
    const { container } = renderUi(
      <div>
        {(["primary", "secondary", "ghost", "danger"] as const).map((v) => (
          <Button key={v} variant={v}>{v}</Button>
        ))}
        <Button size="sm">small</Button>
      </div>,
    );
    expect(screen.getAllByRole("button")).toHaveLength(5);
    expect(screen.getByText("primary")).toHaveAttribute("type", "button");
    expect(screen.getByText("small")).toHaveClass("h-11"); // 44px touch target on touch screens
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });

  it("activates with Enter and Space, and not when disabled", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderUi(<><Button onClick={onClick}>go</Button><Button disabled onClick={onClick}>off</Button></>);
    await user.tab();
    expect(screen.getByText("go")).toHaveFocus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(2);
    await user.click(screen.getByText("off"));
    expect(onClick).toHaveBeenCalledTimes(2);
  });
});

describe("IconButton", () => {
  it("has an accessible name from `label`, hides the icon and mirrors only when asked", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { container } = renderUi(
      <><IconButton label="הבא" icon={<ChevronLeft />} mirror onClick={onClick} /><IconButton label="מגמה" icon={<ChevronLeft />} /></>,
    );
    const next = screen.getByRole("button", { name: "הבא" });
    expect(next).toHaveClass("rtl:[&_svg]:-scale-x-100");
    expect(screen.getByRole("button", { name: "מגמה" })).not.toHaveClass("rtl:[&_svg]:-scale-x-100");
    next.focus();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledOnce();
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });
});
