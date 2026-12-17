import { useCallback, useState } from "react";

const KEY = "fd.sidebar"; // non-sensitive layout flag, remembered per device

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "collapsed";
  } catch {
    return false;
  }
}

export function useSidebarState(): { collapsed: boolean; toggle: () => void } {
  const [collapsed, setCollapsed] = useState(read);
  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      try {
        window.localStorage.setItem(KEY, prev ? "expanded" : "collapsed");
      } catch {
        // Storage unavailable: the choice lasts for this session only.
      }
      return !prev;
    });
  }, []);
  return { collapsed, toggle };
}
