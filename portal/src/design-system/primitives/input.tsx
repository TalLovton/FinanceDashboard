import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const inputClasses =
  "h-11 w-full rounded-sm border border-line-input bg-surface px-3 text-body text-fg placeholder:text-fg-muted transition-colors duration-(--motion-fast) disabled:cursor-not-allowed disabled:border-line disabled:bg-subtle disabled:text-fg-disabled aria-invalid:border-danger";

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

/** Always pair with a <label htmlFor> (or aria-label). */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, type = "text", ...props },
  ref,
) {
  return <input ref={ref} type={type} className={cn(inputClasses, className)} {...props} />;
});
