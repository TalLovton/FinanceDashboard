import { forwardRef, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { useTheme } from "@/design-system/theme/ThemeProvider";
import { formatAgorotPlain, MASK, parseAgorot } from "@/utils/money";
import { inputClasses } from "./input";

export interface CurrencyInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "type"> {
  /** Integer agorot, or null when empty/invalid. */
  value: number | null;
  onValueChange: (agorot: number | null) => void;
  allowNegative?: boolean;
}

/** Text in, integer agorot out. Malformed text yields null and aria-invalid; it never becomes 0. */
export const CurrencyInput = forwardRef<HTMLInputElement, CurrencyInputProps>(function CurrencyInput(
  { value, onValueChange, allowNegative = false, className, onBlur, onFocus, ...props },
  ref,
) {
  const [text, setText] = useState(value === null ? "" : formatAgorotPlain(value));
  const parsed = parseAgorot(text, { allowNegative });
  const { privacy } = useTheme();
  const [focused, setFocused] = useState(false);
  const invalid = text.trim() !== "" && parsed === null;

  useEffect(() => {
    // Follow external changes only; keep what the user is typing otherwise.
    if (value !== parseAgorot(text, { allowNegative })) setText(value === null ? "" : formatAgorotPlain(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <span className="flex items-center gap-2">
      <input
        ref={ref}
        type="text"
        inputMode="decimal"
        dir="ltr"
        autoComplete="off"
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? undefined : undefined}
        title={invalid ? he.money.invalid : undefined}
        className={cn(inputClasses, "num text-end", className)}
        value={privacy && !focused && text.trim() !== "" ? MASK : text}
        onChange={(e) => {
          setText(e.target.value);
          onValueChange(parseAgorot(e.target.value, { allowNegative }));
        }}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          if (parsed !== null) setText(formatAgorotPlain(parsed));
          onBlur?.(e);
        }}
        {...props}
      />
      <span aria-hidden="true" className="text-body text-fg-muted">
        ₪
      </span>
    </span>
  );
});
