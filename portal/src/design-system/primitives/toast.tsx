import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Toast as ToastPrimitive } from "radix-ui";
import { AlertTriangle, CheckCircle2, Info, OctagonAlert, X } from "lucide-react";
import { cva } from "class-variance-authority";
import { he } from "@/copy/he";
import { IconButton } from "./icon-button";

export type ToastVariant = "success" | "info" | "warning" | "error";

export interface ToastInput {
  title: string;
  description?: string;
  variant?: ToastVariant;
}

interface ToastItem extends ToastInput {
  id: number;
}

const ICONS: Record<ToastVariant, ReactNode> = {
  success: <CheckCircle2 className="text-success" aria-hidden="true" />,
  info: <Info className="text-info" aria-hidden="true" />,
  warning: <AlertTriangle className="text-warning" aria-hidden="true" />,
  error: <OctagonAlert className="text-danger" aria-hidden="true" />,
};

const toastClasses = cva(
  "flex w-full items-start gap-3 rounded-md border border-line bg-surface p-4 text-fg shadow-3 data-open:animate-in data-open:slide-in-from-bottom data-closed:animate-out data-closed:fade-out-0 [&_svg]:size-5 [&_svg]:shrink-0",
);

const ToastContext = createContext<((t: ToastInput) => void) | null>(null);

/** Mount once near the root. Messages are announced politely by Radix (role=status). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((t: ToastInput) => {
    setItems((prev) => [...prev, { ...t, id: Date.now() + prev.length }]);
  }, []);
  const remove = useCallback((id: number) => setItems((prev) => prev.filter((i) => i.id !== id)), []);
  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      <ToastPrimitive.Provider swipeDirection="down" duration={5000} label={he.toast.region}>
        {children}
        {items.map((t) => (
          <ToastPrimitive.Root
            key={t.id}
            className={toastClasses()}
            onOpenChange={(open) => {
              if (!open) remove(t.id);
            }}
          >
            {ICONS[t.variant ?? "info"]}
            <div className="flex-1">
              <ToastPrimitive.Title className="text-label font-medium">{t.title}</ToastPrimitive.Title>
              {t.description ? (
                <ToastPrimitive.Description className="text-body-sm text-fg-muted">{t.description}</ToastPrimitive.Description>
              ) : null}
            </div>
            <ToastPrimitive.Close asChild>
              <IconButton label={he.common.close} icon={<X />} size="sm" />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        ))}
        <ToastPrimitive.Viewport className="fixed inset-x-4 bottom-4 z-60 mx-auto flex max-w-md flex-col gap-2 outline-none" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}

export function useToast(): (t: ToastInput) => void {
  const push = useContext(ToastContext);
  if (!push) throw new Error("useToast must be used inside ToastProvider");
  return push;
}
