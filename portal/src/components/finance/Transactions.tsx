import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { categoryBgClass } from "@/design-system/charts/chartPalette";
import { CardState, Money, type AsyncProps } from "@/design-system/patterns";
import type { Transaction } from "@/models";
import { formatShortDate } from "@/utils/dates";
import { TransactionTags } from "./TransactionTags";
import { categoryLabel, maskId, txnDisplay } from "./txnDisplay";

type Txn = Pick<Transaction, "id" | "date" | "merchant" | "category" | "sourceId" | "kind" | "status" | "amountAgorot" | "duplicateCandidate">;

function CategoryDot({ category }: { category: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", categoryBgClass(category))} />
      {categoryLabel(category)}
    </span>
  );
}

function Amount({ txn }: { txn: Txn }) {
  const d = txnDisplay(txn);
  return <Money agorot={d.agorot} explicitPlus={d.explicitPlus} className={cn("font-medium", d.muted && "text-fg-muted")} />;
}

/** One table row (desktop). Merchant text is untrusted data: rendered as plain text, isolated for bidi. */
export function TransactionRow({ txn, categoryCell }: { txn: Txn; categoryCell?: CategoryCell }) {
  const d = txnDisplay(txn);
  const pending = txn.status === "pending";
  return (
    <tr className={cn("border-t border-line", pending && "italic text-fg-muted")}>
      <td className="py-3 pe-3"><bdi className="num">{formatShortDate(txn.date)}</bdi></td>
      <td className="py-3 pe-3"><bdi>{txn.merchant}</bdi> <TransactionTags tags={d.tags} duplicate={txn.duplicateCandidate} /></td>
      <td className="py-3 pe-3">{categoryCell ? categoryCell(txn) : <CategoryDot category={txn.category} />}</td>
      <td className="py-3 pe-3 text-fg-muted"><bdi className="num">{maskId(txn.sourceId)}</bdi></td>
      <td className="py-3"><Amount txn={txn} /></td>
    </tr>
  );
}

/** Lets a page replace the read-only category with an editor (inline category change). */
export type CategoryCell = (txn: Txn) => React.ReactNode;

export interface TransactionTableProps extends AsyncProps {
  items: readonly Txn[] | undefined;
  categoryCell?: CategoryCell;
}

export function TransactionTable({ items, loading, error, categoryCell }: TransactionTableProps) {
  return (
    <CardState loading={loading} error={error} empty={!items || items.length === 0} emptyTitle={he.transactions.empty}>
      <table className="w-full text-body-sm">
        <caption className="sr-only">{he.transactions.title}</caption>
        <thead>
          <tr className="text-fg-muted">
            {[he.transactions.date, he.transactions.merchant, he.transactions.category, he.transactions.source, he.transactions.amount].map((h) => (
              <th key={h} scope="col" className="pb-2 pe-3 text-start font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{items?.map((t) => <TransactionRow key={t.id} txn={t} categoryCell={categoryCell} />)}</tbody>
      </table>
    </CardState>
  );
}

/** One card (mobile): no horizontal scroll, same facts as the row. */
export function TransactionCard({ txn, categoryCell }: { txn: Txn; categoryCell?: CategoryCell }) {
  const d = txnDisplay(txn);
  const pending = txn.status === "pending";
  return (
    <li className={cn("flex flex-col gap-1 rounded-md border border-line bg-surface p-3", pending && "italic text-fg-muted")}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium"><bdi>{txn.merchant}</bdi></span>
        <Amount txn={txn} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-fg-muted">
        <bdi className="num">{formatShortDate(txn.date)}</bdi>
        {categoryCell ? categoryCell(txn) : <CategoryDot category={txn.category} />}
        <bdi className="num">{maskId(txn.sourceId)}</bdi>
      </div>
      <TransactionTags tags={d.tags} duplicate={txn.duplicateCandidate} />
    </li>
  );
}

export function TransactionCardList({ items, loading, error, categoryCell }: TransactionTableProps) {
  return (
    <CardState loading={loading} error={error} empty={!items || items.length === 0} emptyTitle={he.transactions.empty}>
      <ul className="flex flex-col gap-2">{items?.map((t) => <TransactionCard key={t.id} txn={t} categoryCell={categoryCell} />)}</ul>
    </CardState>
  );
}
