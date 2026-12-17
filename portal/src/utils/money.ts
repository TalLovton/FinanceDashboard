/**
 * Money helpers. Money is integer agorot end to end; `agorot / 100` appears only inside display formatting.
 * Parsing is string-based and rejects malformed input instead of coercing to 0.
 */

export const MASK = "•••• ₪";
const MAX_SAFE = Number.MAX_SAFE_INTEGER;

export interface FormatMoneyOptions {
  /** Show an explicit "+" for positive values (income, cash flow). Negative values always show "-". */
  explicitPlus?: boolean;
  /** Privacy mode: replace the amount with an equal-width mask. */
  masked?: boolean;
}

const wholeFmt = new Intl.NumberFormat("he-IL", {
  style: "currency",
  currency: "ILS",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
  signDisplay: "negative",
});
const fracFmt = new Intl.NumberFormat("he-IL", {
  style: "currency",
  currency: "ILS",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "negative",
});

export function formatAgorot(agorot: number, opts: FormatMoneyOptions = {}): string {
  if (!Number.isSafeInteger(agorot)) throw new RangeError("amount must be a safe integer of agorot");
  if (opts.masked) return MASK;
  const fmt = agorot % 100 === 0 ? wholeFmt : fracFmt;
  const text = fmt.format(agorot / 100); // display only
  return opts.explicitPlus && agorot > 0 ? `+${text}` : text;
}

const AMOUNT_RE = /^-?\d+(\.\d{1,2})?$/;

/** Parse user text such as "1,500", "₪ 12.5" or "-3.07" into integer agorot, or null when malformed. */
export function parseAgorot(text: string, opts: { allowNegative?: boolean } = {}): number | null {
  const cleaned = text.replace(/[\s,₪\u200e\u200f]/g, "");
  if (!AMOUNT_RE.test(cleaned)) return null;
  const negative = cleaned.startsWith("-");
  if (negative && !opts.allowNegative) return null;
  const [whole = "", frac = ""] = cleaned.replace("-", "").split(".");
  const wholeDigits = whole.replace(/^0+(?=\d)/, "");
  if (wholeDigits.length > 16) return null;
  const value = Number(wholeDigits) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(value) || value > MAX_SAFE) return null;
  return negative ? -value : value;
}

/** Integer tenths of a percent to text: 92 -> "9.2%". `explicitPlus` adds "+" for positive values. */
export function formatPctTenths(tenths: number, opts: { explicitPlus?: boolean } = {}): string {
  if (!Number.isInteger(tenths)) throw new RangeError("tenths must be an integer");
  const abs = Math.abs(tenths);
  const body = `${Math.trunc(abs / 10)}.${abs % 10}%`;
  if (tenths < 0) return `-${body}`;
  return opts.explicitPlus && tenths > 0 ? `+${body}` : body;
}

/** Plain editable text for inputs: 150050 -> "1,500.50", 150000 -> "1,500". No currency symbol. */
export function formatAgorotPlain(agorot: number): string {
  if (!Number.isSafeInteger(agorot)) throw new RangeError("amount must be a safe integer of agorot");
  const abs = Math.abs(agorot);
  const whole = Math.trunc(abs / 100).toLocaleString("en-US");
  const frac = abs % 100;
  const body = frac === 0 ? whole : `${whole}.${String(frac).padStart(2, "0")}`;
  return agorot < 0 ? `-${body}` : body;
}

const compactFmt = new Intl.NumberFormat("he-IL", { notation: "compact", maximumFractionDigits: 1 });

/** Short axis label such as "12K ₪". Display only; privacy mode masks it like every other amount. */
export function formatAgorotCompact(agorot: number, opts: { masked?: boolean } = {}): string {
  if (!Number.isSafeInteger(agorot)) throw new RangeError("amount must be a safe integer of agorot");
  return opts.masked ? "••••" : `${compactFmt.format(agorot / 100)} ₪`;
}

/** Server percentage in tenths (e.g. 452 = 45.2%) to a CSS width, clamped to 0-100. Display only. */
export function pctTenthsToCssWidth(tenths: number): string {
  return `${Math.min(100, Math.max(0, tenths / 10))}%`;
}
