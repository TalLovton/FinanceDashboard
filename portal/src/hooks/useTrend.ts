import type { TrendPoint } from "@/models";
import { api } from "@/services/endpoints";
import type { ViewMonths } from "./useFilters";
import { dataOf, useRemote } from "./remote";

/**
 * The trend points for the chosen view. View 1 keeps the full trend that came with the dashboard; 3, 6 and 12 ask the
 * server for just the latest months (`months`). It is a separate request on purpose: the month list of the whole app is
 * derived from the dashboard's trend and must not shrink when the view does. While the answer loads, the previous
 * points stay on screen.
 */
export function useTrend(
  base: readonly TrendPoint[] | undefined,
  month: string | undefined,
  sourceId: string | undefined,
  view: ViewMonths,
  dataVersion: string | undefined,
): readonly TrendPoint[] | undefined {
  const windowed = view !== 1;
  const { state } = useRemote(
    (signal) => api.dashboard({ month, sourceId, months: view as 3 | 6 | 12 }, { signal }),
    [month, sourceId, view, dataVersion],
    windowed && month !== undefined,
  );
  if (!windowed) return base;
  return dataOf(state)?.trend ?? base;
}
