import { useCallback, useEffect, useState } from "react";
import type { Transaction } from "@/models";
import { api } from "@/services/endpoints";
import { isAbort, toFailure, type Failure } from "./remote";

export interface TransactionRange {
  from?: string;
  to?: string;
}

export interface TransactionFilters {
  category?: string;
  sourceId?: string;
}

export type PatchResult = "ok" | "conflict" | "failed";

export interface UseTransactions {
  items: readonly Transaction[];
  loading: boolean;
  loadingMore: boolean;
  error: Failure | undefined;
  hasMore: boolean;
  loadMore: () => void;
  reload: () => void;
  /** Category change with `If-Match`. A 409/412 reloads the list so the user sees the current revision. */
  patchCategory: (txn: Transaction, category: string) => Promise<PatchResult>;
}

interface Loaded {
  key: string;
  items: readonly Transaction[];
  cursor: string | undefined;
  error?: Failure;
}

/**
 * One page at a time, cursor-based. Changing the range or filters (or reloading) starts over and aborts the old
 * request. What is shown is derived from the key of the request that finished, so a stale page is never current.
 */
export function useTransactions(range: TransactionRange, filters: TransactionFilters): UseTransactions {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [more, setMore] = useState<{ key: string; busy: boolean; error?: Failure }>({ key: "", busy: false });
  const [tick, setTick] = useState(0);
  const query = { from: range.from, to: range.to, category: filters.category, sourceId: filters.sourceId };
  const key = JSON.stringify([query, tick]);

  useEffect(() => {
    const ctl = new AbortController();
    api.transactions(query, { signal: ctl.signal }).then(
      (page) => {
        if (!ctl.signal.aborted) setLoaded({ key, items: page.items, cursor: page.nextCursor ?? undefined });
      },
      (e: unknown) => {
        if (ctl.signal.aborted || isAbort(e)) return;
        setLoaded((prev) => ({ key, items: prev?.items ?? [], cursor: undefined, error: toFailure(e) }));
      },
    );
    return () => ctl.abort();
    // `query` is covered by `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = loaded?.key === key ? loaded : undefined;
  const cursor = current?.cursor;

  const loadMore = useCallback(() => {
    if (!cursor || more.busy) return;
    setMore({ key, busy: true });
    api.transactions({ ...query, cursor }).then(
      (page) => {
        setLoaded((prev) => (prev?.key === key ? { ...prev, items: [...prev.items, ...page.items], cursor: page.nextCursor ?? undefined } : prev));
        setMore({ key, busy: false });
      },
      (e: unknown) => {
        if (!isAbort(e)) setMore({ key, busy: false, error: toFailure(e) });
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, more.busy, key]);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  const patchCategory = useCallback(async (txn: Transaction, category: string): Promise<PatchResult> => {
    try {
      const updated = await api.patchCategory(txn.id, txn.revision, category);
      setLoaded((prev) => (prev ? { ...prev, items: prev.items.map((t) => (t.id === updated.id ? updated : t)) } : prev));
      return "ok";
    } catch (e) {
      const f = toFailure(e);
      if (f.status === 409 || f.status === 412) {
        reload();
        return "conflict";
      }
      setLoaded((prev) => (prev ? { ...prev, error: f } : prev));
      return "failed";
    }
  }, [reload]);

  return {
    // While a new request is in flight the previous list stays visible (last consistent version).
    items: current?.items ?? loaded?.items ?? [],
    loading: current === undefined,
    loadingMore: more.key === key && more.busy,
    error: current?.error ?? (more.key === key ? more.error : undefined),
    hasMore: cursor !== undefined,
    loadMore, reload, patchCategory,
  };
}
