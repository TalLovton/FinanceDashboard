import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { MASK } from "@/utils/money";
import { expectNoAxeViolations, expectNoPhysicalClasses, renderUi } from "@/test/render";
import { Checkbox } from "./checkbox";
import { CurrencyInput } from "./currency-input";
import { Input } from "./input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";
import { Switch } from "./switch";

describe("Input", () => {
  it("is labelled, typeable and axe-clean", async () => {
    const user = userEvent.setup();
    const { container } = renderUi(<><label htmlFor="n">שם</label><Input id="n" /></>);
    await user.type(screen.getByLabelText("שם"), "דירה");
    expect(screen.getByLabelText("שם")).toHaveValue("דירה");
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });
});

function Money({ onValue }: { onValue: (v: number | null) => void }) {
  const [v, setV] = useState<number | null>(null);
  return (
    <>
      <label htmlFor="amt">סכום</label>
      <CurrencyInput id="amt" value={v} onValueChange={(x) => { setV(x); onValue(x); }} />
    </>
  );
}

describe("CurrencyInput", () => {
  it("turns text into integer agorot and normalises on blur", async () => {
    const user = userEvent.setup();
    const onValue = vi.fn();
    const { container } = renderUi(<Money onValue={onValue} />);
    const input = screen.getByLabelText("סכום");
    await user.type(input, "1,500.5");
    expect(onValue).toHaveBeenLastCalledWith(150050);
    await user.tab();
    expect(input).toHaveValue("1,500.50");
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });

  it("privacy mode shows the mask instead of the amount until the field is focused for editing", async () => {
    window.localStorage.setItem("fd.privacy", "on");
    const user = userEvent.setup();
    function Filled() {
      const [v, setV] = useState<number | null>(1500000);
      return <><label htmlFor="amt">סכום</label><CurrencyInput id="amt" value={v} onValueChange={setV} /></>;
    }
    renderUi(<Filled />);
    const input = screen.getByLabelText("סכום");
    expect(input).toHaveValue(MASK);
    await user.click(input);
    expect(input).toHaveValue("15,000");
    await user.tab();
    expect(input).toHaveValue(MASK);
    window.localStorage.clear();
  });

  it("reports malformed text as null (never 0) and marks the field invalid", async () => {
    const user = userEvent.setup();
    const onValue = vi.fn();
    renderUi(<Money onValue={onValue} />);
    const input = screen.getByLabelText("סכום");
    await user.type(input, "12.345");
    expect(onValue).toHaveBeenLastCalledWith(null);
    expect(input).toHaveAttribute("aria-invalid", "true");
    await user.clear(input);
    expect(input).not.toHaveAttribute("aria-invalid");
  });
});

describe("Select", () => {
  it("opens and selects with the keyboard", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container } = renderUi(
      <>
        <label htmlFor="src">מקור</label>
        <Select onValueChange={onChange}>
          <SelectTrigger id="src"><SelectValue placeholder="בחירה" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="B1">עו״ש</SelectItem>
            <SelectItem value="C1">כרטיס</SelectItem>
          </SelectContent>
        </Select>
      </>,
    );
    await expectNoAxeViolations(container);
    await user.tab();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenCalledWith("C1");
    expectNoPhysicalClasses();
  });
});

describe("Switch and Checkbox", () => {
  it("toggle with Space and are axe-clean when labelled", async () => {
    const user = userEvent.setup();
    const onSwitch = vi.fn();
    const onCheck = vi.fn();
    const { container } = renderUi(
      <>
        <label htmlFor="sw">מצב פרטיות</label><Switch id="sw" onCheckedChange={onSwitch} />
        <label htmlFor="cb">אישור</label><Checkbox id="cb" onCheckedChange={onCheck} />
      </>,
    );
    await user.tab();
    expect(screen.getByRole("switch")).toHaveFocus();
    await user.keyboard(" ");
    expect(onSwitch).toHaveBeenCalledWith(true);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    await user.tab();
    await user.keyboard(" ");
    expect(onCheck).toHaveBeenCalledWith(true);
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });

  it("checkbox supports the indeterminate state", () => {
    renderUi(<><label htmlFor="cb2">הכל</label><Checkbox id="cb2" checked="indeterminate" /></>);
    expect(screen.getByRole("checkbox")).toHaveAttribute("aria-checked", "mixed");
  });
});
