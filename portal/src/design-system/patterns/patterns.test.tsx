import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations, expectNoPhysicalClasses, renderUi } from "@/test/render";
import { CoverageNotice, DataStatus, EmptyState, ErrorState } from ".";

describe("EmptyState", () => {
  it("explains what to do", async () => {
    const { container } = renderUi(<EmptyState title="אין נתונים" description="ייבאו קובץ" />);
    expect(screen.getByRole("heading", { name: "אין נתונים" })).toBeInTheDocument();
    expectNoPhysicalClasses();
    await expectNoAxeViolations(container);
  });
});

describe("ErrorState", () => {
  it("is an alert, quotes the traceId and retries", async () => {
    const onRetry = vi.fn();
    const { container } = renderUi(<ErrorState traceId="abc123" onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("abc123");
    await userEvent.setup().click(screen.getByRole("button", { name: "ניסיון חוזר" }));
    expect(onRetry).toHaveBeenCalledOnce();
    await expectNoAxeViolations(container);
  });
});

describe("DataStatus", () => {
  it.each([["ok", "הנתונים עדכניים"], ["stale", "הנתונים אינם עדכניים"], ["syncing", "מתעדכן…"], ["failed", "הרענון נכשל"]] as const)(
    "%s shows its words (colour is never the only signal)", async (state, text) => {
      const { container } = renderUi(<DataStatus state={state} asOf="2026-12-15" lastAttemptUtc="2026-12-15T09:30:00Z" demo bankOff />);
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.getByText("נתוני דמה")).toBeInTheDocument();
      expect(screen.getByText("בנק: קריאה בלבד · כבוי")).toBeInTheDocument();
      expect(container.textContent).toMatch(/נתונים עד\s*15\.12/);
      expectNoPhysicalClasses();
      await expectNoAxeViolations(container);
    });
  it("announces changes politely", () => {
    renderUi(<DataStatus state="syncing" />);
    expect(screen.getByText("מתעדכן…").closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
  });
});

describe("CoverageNotice", () => {
  it("renders only for partial coverage, with the covered range", async () => {
    const { container, rerender } = renderUi(<CoverageNotice partial start="2026-09-15" end="2026-12-15" />);
    expect(screen.getByRole("status")).toHaveTextContent("כיסוי חלקי");
    expect(screen.getByRole("status")).toHaveTextContent("15.9");
    await expectNoAxeViolations(container);
    rerender(<CoverageNotice partial={false} start={null} end={null} />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
