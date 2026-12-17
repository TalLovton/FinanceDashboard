import { he } from "@/copy/he";
import { Card, CardState, Money, type AsyncProps } from "@/design-system/patterns";
import type { TopExpense } from "@/models";
import { formatShortDate } from "@/utils/dates";
import { TransactionTags } from "./TransactionTags";
import { categoryLabel, maskId, txnDisplay } from "./txnDisplay";

export interface TopTenListProps extends AsyncProps {
  items: readonly TopExpense[] | undefined;
}

/** The server decides which expenses qualify and in what order; this list only displays them. */
export function TopTenList({ items, loading, error }: TopTenListProps) {
  return (
    <Card title={he.transactions.topTen}>
      <CardState loading={loading} error={error} empty={!items || items.length === 0} emptyTitle={he.transactions.empty}>
        <ol className="flex flex-col">
          {items?.map((t, i) => {
            const d = txnDisplay({ ...t, status: "posted" });
            return (
              <li key={t.id} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
                <span aria-hidden="true" className="num w-5 text-caption text-fg-muted">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body-sm font-medium"><bdi>{t.merchant}</bdi> <TransactionTags tags={d.tags} duplicate={t.duplicateCandidate} /></p>
                  <p className="text-caption text-fg-muted">
                    <bdi className="num">{formatShortDate(t.date)}</bdi> · {categoryLabel(t.category)} · <bdi className="num">{maskId(t.sourceId)}</bdi>
                  </p>
                </div>
                <Money agorot={d.agorot} className="text-body-sm font-medium" />
              </li>
            );
          })}
        </ol>
      </CardState>
    </Card>
  );
}
