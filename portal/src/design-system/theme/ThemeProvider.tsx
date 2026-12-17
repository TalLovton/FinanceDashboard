import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Direction } from "radix-ui";
import { formatAgorot, type FormatMoneyOptions } from "@/utils/money";

export type ThemeChoice = "light" | "dark" | "system";

const THEME_KEY = "fd.theme";
const PRIVACY_KEY = "fd.privacy"; // a non-sensitive on/off flag, remembered per device

interface ThemeContextValue {
  theme: ThemeChoice;
  resolvedTheme: "light" | "dark";
  setTheme: (t: ThemeChoice) => void;
  privacy: boolean;
  setPrivacy: (on: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = window.localStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode); the preference then lasts for this session only.
  }
}

function systemPrefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>(() =>
    readStored(THEME_KEY, ["light", "dark", "system"] as const, "light"),
  );
  const [privacy, setPrivacyState] = useState(() => readStored(PRIVACY_KEY, ["on", "off"] as const, "off") === "on");
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const resolvedTheme = theme === "system" ? (systemDark ? "dark" : "light") : theme;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolvedTheme === "dark");
  }, [resolvedTheme]);

  const setTheme = useCallback((t: ThemeChoice) => {
    setThemeState(t);
    writeStored(THEME_KEY, t);
  }, []);
  const setPrivacy = useCallback((on: boolean) => {
    setPrivacyState(on);
    writeStored(PRIVACY_KEY, on ? "on" : "off");
  }, []);

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme, privacy, setPrivacy }),
    [theme, resolvedTheme, setTheme, privacy, setPrivacy],
  );

  return (
    <ThemeContext.Provider value={value}>
      <Direction.Provider dir="rtl">{children}</Direction.Provider>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}

/** The only way components should turn agorot into text: honours privacy mode. */
export function useFormatMoney(): (agorot: number, opts?: Omit<FormatMoneyOptions, "masked">) => string {
  const { privacy } = useTheme();
  return useCallback((agorot, opts) => formatAgorot(agorot, { ...opts, masked: privacy }), [privacy]);
}
