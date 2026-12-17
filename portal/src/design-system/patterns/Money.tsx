import { cn } from "@/lib/utils";
import { useFormatMoney } from "@/design-system/theme/ThemeProvider";
import { formatPctTenths } from "@/utils/money";

export interface MoneyProps extends React.HTMLAttributes<HTMLElement> {
  agorot: number;
  /** "+" for positive values (income, cash flow). Expenses stay unsigned. */
  explicitPlus?: boolean;
}

/** An amount, isolated from surrounding RTL text, with tabular digits, honouring privacy mode. */
export function Money({ agorot, explicitPlus, className, ...props }: MoneyProps) {
  const format = useFormatMoney();
  return (
    <bdi className={cn("num", className)} {...props}>
      {format(agorot, { explicitPlus })}
    </bdi>
  );
}

export function Pct({ tenths, explicitPlus, className }: { tenths: number; explicitPlus?: boolean; className?: string }) {
  return <bdi className={cn("num", className)}>{formatPctTenths(tenths, { explicitPlus })}</bdi>;
}
