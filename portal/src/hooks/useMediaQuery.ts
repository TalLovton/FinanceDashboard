import { useEffect, useState } from "react";

/** Subscribes to a CSS media query. Used so that exactly one of sidebar / bottom nav is in the DOM. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

/** Tailwind `md` breakpoint (768px): desktop shell from here up. */
export const useIsDesktop = () => useMediaQuery("(min-width: 768px)");
