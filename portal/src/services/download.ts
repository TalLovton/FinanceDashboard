/** Saves a Blob through a temporary link. The data stays in the browser; nothing is uploaded or logged. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** `finance-export-YYYY-MM-DD[-SOURCE].csv` from the local date, with no financial content in the name. */
export function exportFilename(today: string, sourceId?: string): string {
  const safe = (sourceId ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 12);
  return `finance-export-${today}${safe ? `-${safe}` : ""}.csv`;
}
