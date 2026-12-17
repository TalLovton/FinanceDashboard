/**
 * Date helpers. Accounting dates are "YYYY-MM-DD" strings and never go through `new Date("YYYY-MM-DD")` in local
 * time (off-by-one risk); they are built in UTC and formatted in UTC. Timestamps are shown in Asia/Jerusalem.
 */

export const TIME_ZONE = "Asia/Jerusalem";
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH = /^(\d{4})-(\d{2})$/;

function utcDate(y: number, m: number, d: number): Date | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  const ok = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return ok ? date : null;
}

function parseIsoDate(iso: string): Date {
  const m = ISO_DATE.exec(iso);
  const date = m ? utcDate(Number(m[1]), Number(m[2]), Number(m[3])) : null;
  if (!date) throw new RangeError("invalid accounting date");
  return date;
}

const longFmt = new Intl.DateTimeFormat("he-IL", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const monthFmt = new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric", timeZone: "UTC" });
const stampFmt = new Intl.DateTimeFormat("he-IL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: TIME_ZONE,
});

/** "2026-12-08" -> "8.12" */
export function formatShortDate(iso: string): string {
  const d = parseIsoDate(iso);
  return `${d.getUTCDate()}.${d.getUTCMonth() + 1}`;
}

/** "2026-12-08" -> "8 בדצמבר 2026" */
export function formatLongDate(iso: string): string {
  return longFmt.format(parseIsoDate(iso));
}

/** "2026-12" -> "דצמבר 2026" */
export function formatMonth(month: string): string {
  const m = ISO_MONTH.exec(month);
  const date = m ? utcDate(Number(m[1]), Number(m[2]), 1) : null;
  if (!date) throw new RangeError("invalid month");
  return monthFmt.format(date);
}

/** UTC ISO timestamp -> local Israel date and time. */
export function formatTimestamp(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) throw new RangeError("invalid timestamp");
  return stampFmt.format(date);
}
