import { useState } from "react";
import { he } from "@/copy/he";
import { Button } from "@/design-system/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/design-system/primitives/dialog";
import { useToast } from "@/design-system/primitives/toast";
import type { Dashboard } from "@/models";
import { buildQuestion } from "@/utils/copyQuestion";

export interface AskButtonProps {
  dashboard: Dashboard | undefined;
  category?: string;
}

/** Copies a prepared question (totals only). No model is called (D1); a dialog shows the text if copying fails. */
export function AskButton({ dashboard, category }: AskButtonProps) {
  const toast = useToast();
  const [fallback, setFallback] = useState<string | null>(null);

  async function onClick(): Promise<void> {
    if (!dashboard) return;
    const text = buildQuestion({ dashboard, category });
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(text);
      toast({ title: he.ask.copied, variant: "success" });
    } catch {
      setFallback(text); // clipboard unavailable or denied: let the owner copy by hand
    }
  }

  return (
    <>
      <Button variant="secondary" disabled={!dashboard} onClick={() => void onClick()}>{he.ask.button}</Button>
      <Dialog open={fallback !== null} onOpenChange={(o) => !o && setFallback(null)}>
        <DialogContent>
          <DialogTitle className="text-h3 font-semibold">{he.ask.fallbackTitle}</DialogTitle>
          <DialogDescription className="text-body-sm text-fg-muted">{he.ask.fallbackBody}</DialogDescription>
          <textarea readOnly aria-label={he.ask.fallbackTitle} value={fallback ?? ""} rows={10}
            className="w-full rounded-md border border-input bg-surface p-3 text-body-sm" onFocus={(e) => e.currentTarget.select()} />
        </DialogContent>
      </Dialog>
    </>
  );
}
