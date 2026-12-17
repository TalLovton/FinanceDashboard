import { he } from "@/copy/he";
import type { Dashboard } from "@/models";
import { categoryLabel } from "@/components/finance/txnDisplay";
import { formatShortDate, formatMonth } from "./dates";
import { formatAgorot } from "./money";

export interface QuestionInput {
  dashboard: Dashboard;
  /** Category filter currently applied in the URL, if any. */
  category?: string;
}

const SOURCE_KIND: Record<string, string> = { checking: "עו״ש", card: "כרטיס אשראי" };

/**
 * The prepared Hebrew question for "איפה אפשר לצמצם?". It contains only: month, filter kinds, coverage, data version
 * and the category totals. No transaction ids, no account or card identifiers, no merchant names (D1: no model call).
 */
export function buildQuestion({ dashboard: d, category }: QuestionInput): string {
  const sourceId = d.filters.sourceId;
  const kind = sourceId ? d.sources.find((s) => s.id === sourceId)?.kind : undefined;
  const filters = [
    kind ? `${he.ask.sourceFilter}: ${SOURCE_KIND[kind] ?? he.ask.otherSource}` : undefined,
    category ? `${he.ask.categoryFilter}: ${categoryLabel(category)}` : undefined,
  ].filter((x): x is string => x !== undefined);
  const rows = category ? d.categoryBreakdown.filter((r) => r.category === category) : d.categoryBreakdown;
  const lines = rows.map((r) => `- ${categoryLabel(r.category)}: ${formatAgorot(r.amountAgorot)}`);
  const coverage = d.coverage.partial
    ? `${he.ask.coveragePartial} (${formatShortDate(d.coverage.start ?? d.asOf)}–${formatShortDate(d.coverage.end ?? d.asOf)})`
    : he.ask.coverageFull;
  return [
    `${he.ask.intro} ${formatMonth(d.month)}.`,
    `${he.ask.asOf}: ${formatShortDate(d.asOf)}. ${he.ask.coverage}: ${coverage}.`,
    `${he.ask.filters}: ${filters.length ? filters.join(", ") : he.ask.noFilters}.`,
    `${he.ask.dataVersion}: ${d.dataVersion}.`,
    "",
    `${he.ask.totals}:`,
    ...lines,
    "",
    he.ask.request,
  ].join("\n");
}
