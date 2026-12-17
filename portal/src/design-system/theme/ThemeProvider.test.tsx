import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { ThemeProvider, useFormatMoney, useTheme } from "./ThemeProvider";

function Probe() {
  const { theme, resolvedTheme, setTheme, privacy, setPrivacy } = useTheme();
  const fmt = useFormatMoney();
  return (
    <div>
      <output data-testid="state">{`${theme}/${resolvedTheme}/${privacy}`}</output>
      <output data-testid="money">{fmt(654000)}</output>
      <button onClick={() => setTheme("dark")}>dark</button>
      <button onClick={() => setPrivacy(!privacy)}>privacy</button>
    </div>
  );
}

describe("ThemeProvider", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("defaults to light with privacy off", () => {
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByTestId("state")).toHaveTextContent("light/light/false");
    expect(document.documentElement).not.toHaveClass("dark");
    expect(screen.getByTestId("money")).toHaveTextContent("6,540");
  });

  it("switches to dark, toggles the html class and remembers the choice", async () => {
    const user = userEvent.setup();
    render(<ThemeProvider><Probe /></ThemeProvider>);
    await user.click(screen.getByText("dark"));
    expect(document.documentElement).toHaveClass("dark");
    expect(window.localStorage.getItem("fd.theme")).toBe("dark");
  });

  it("privacy mode masks every amount and is remembered", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ThemeProvider><Probe /></ThemeProvider>);
    await user.click(screen.getByText("privacy"));
    expect(screen.getByTestId("money")).toHaveTextContent("•••• ₪");
    expect(window.localStorage.getItem("fd.privacy")).toBe("on");
    unmount();
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByTestId("money")).toHaveTextContent("•••• ₪");
  });
});
