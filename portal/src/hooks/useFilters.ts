import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";

export type ViewMonths = 1 | 3 | 6 | 12;
const VIEWS: readonly ViewMonths[] = [1, 3, 6, 12];
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface Filters {
  month?: string;
  view: ViewMonths;
  sourceId?: string;
  category?: string;
  q?: string;
  /** Comma-separated transaction ids behind a warning ("הצג עסקאות"). */
  ids?: string;
}

export type FilterPatch = Partial<Record<keyof Filters, string | number | undefined>>;

/** Month, view, source, category and search live in the URL, so back navigation keeps them. */
export function useFilters(): { filters: Filters; setFilters: (patch: FilterPatch) => void } {
  const [params, setParams] = useSearchParams();

  const filters = useMemo<Filters>(() => {
    const month = params.get("month");
    const view = Number(params.get("view"));
    return {
      month: month && MONTH_RE.test(month) ? month : undefined,
      view: VIEWS.includes(view as ViewMonths) ? (view as ViewMonths) : 1,
      sourceId: params.get("sourceId") ?? undefined,
      category: params.get("category") ?? undefined,
      q: params.get("q") ?? undefined,
      ids: params.get("ids") ?? undefined,
    };
  }, [params]);

  const setFilters = useCallback(
    (patch: FilterPatch) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === "" || (key === "view" && value === 1)) next.delete(key);
        else next.set(key, String(value));
      }
      setParams(next);
    },
    [params, setParams],
  );

  return { filters, setFilters };
}
