import { render } from "@testing-library/react";
import { axe } from "jest-axe";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { expect, vi } from "vitest";
import { ThemeProvider } from "@/design-system/theme/ThemeProvider";
import { ToastProvider } from "@/design-system/primitives/toast";
import { TooltipProvider } from "@/design-system/primitives/tooltip";

export function renderUi(ui: ReactElement, route = "/") {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <ThemeProvider>
        <TooltipProvider>
          <ToastProvider>{ui}</ToastProvider>
        </TooltipProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

/** Pretend the viewport is desktop (>= 768px) or mobile for `useMediaQuery`. */
export function mockViewport(desktop: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width: 768px") ? desktop : false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
}

const PHYSICAL = /(^|[\s:])-?(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br)-|(^|[\s:])text-(left|right)(\s|$)/;

/** Every element in the document (portals included) must use logical direction classes only. */
export function expectNoPhysicalClasses(): void {
  const bad: string[] = [];
  document.body.querySelectorAll("[class]").forEach((el) => {
    const cls = el.getAttribute("class") ?? "";
    if (PHYSICAL.test(cls)) bad.push(cls);
  });
  expect(bad).toEqual([]);
}

export async function expectNoAxeViolations(container: Element = document.body): Promise<void> {
  const results = await axe(container);
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}
