import { he } from "@/copy/he";
import type { Transaction } from "@/models";

export interface TxnDisplay {
  /** Magnitude to format; the sign is shown only where the rules ask for it. */
  agorot: number;
  explicitPlus: boolean;
  /** Tag labels (Hebrew) for refund, settlement, transfer, pending. */
  tags: string[];
  muted: boolean;
}

type TxnLike = Pick<Transaction, "kind" | "amountAgorot" | "status">;

/**
 * Presentation of a canonical signed amount (06 §9): expenses are shown unsigned, income and refunds with "+",
 * settlements and transfers muted with their tag. Only the sign is adjusted; no totals are computed.
 */
export function txnDisplay(t: TxnLike): TxnDisplay {
  const tags: string[] = [];
  if (t.status === "pending") tags.push(he.kinds.pending);
  if (t.kind === "refund") tags.push(he.kinds.refund);
  if (t.kind === "settlement") tags.push(he.kinds.settlement);
  if (t.kind === "transfer") tags.push(he.kinds.transfer);
  const inflow = t.kind === "income" || t.kind === "refund";
  return {
    agorot: inflow ? Math.abs(t.amountAgorot) : t.kind === "expense" ? Math.abs(t.amountAgorot) : t.amountAgorot,
    explicitPlus: inflow,
    tags,
    muted: t.kind === "settlement" || t.kind === "transfer",
  };
}

/** Identifiers are never shown in full: last four characters only (06 §11). */
export function maskId(id: string): string {
  return `•• ${id.slice(-4)}`;
}

export function categoryLabel(code: string): string {
  return (he.categories as Record<string, string>)[code] ?? code;
}
