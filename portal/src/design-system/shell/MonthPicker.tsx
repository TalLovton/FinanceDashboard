import { ChevronLeft, ChevronRight } from "lucide-react";
import { he } from "@/copy/he";
import { formatMonth } from "@/utils/dates";
import type { ViewMonths } from "@/hooks/useFilters";
import { IconButton } from "../primitives/icon-button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../primitives/select";

export interface MonthPickerProps {
  /** Months with data, ascending (YYYY-MM). */
  months: readonly string[];
  value: string | undefined;
  onChange: (month: string) => void;
  view: ViewMonths;
  onViewChange: (view: ViewMonths) => void;
  /** Views the coverage supports (3/6/12 only when that many months exist). */
  availableViews: readonly ViewMonths[];
  /** Mobile: month only; the 1/3/6/12 view moves into the filters sheet. */
  compact?: boolean;
}

const VIEW_LABEL: Record<ViewMonths, string> = {
  1: he.topbar.view1, 3: he.topbar.view3, 6: he.topbar.view6, 12: he.topbar.view12,
};

export function MonthPicker({ months, value, onChange, view, onViewChange, availableViews, compact }: MonthPickerProps) {
  const index = value ? months.indexOf(value) : -1;
  const prev = index > 0 ? months[index - 1] : undefined;
  const next = index >= 0 && index < months.length - 1 ? months[index + 1] : undefined;
  return (
    <div className="flex items-center gap-1">
      <IconButton label={he.topbar.prevMonth} icon={<ChevronLeft />} mirror size="sm" disabled={!prev} onClick={() => prev && onChange(prev)} />
      <Select value={value ?? ""} onValueChange={onChange} disabled={months.length === 0}>
        <SelectTrigger aria-label={he.topbar.month} className="w-40">
          <SelectValue placeholder={he.select.placeholder} />
        </SelectTrigger>
        <SelectContent>
          {[...months].reverse().map((m) => <SelectItem key={m} value={m}>{formatMonth(m)}</SelectItem>)}
        </SelectContent>
      </Select>
      <IconButton label={he.topbar.nextMonth} icon={<ChevronRight />} mirror size="sm" disabled={!next} onClick={() => next && onChange(next)} />
      {compact ? null : <ViewSelect view={view} onViewChange={onViewChange} availableViews={availableViews} />}
    </div>
  );
}

export function ViewSelect({ view, onViewChange, availableViews }: Pick<MonthPickerProps, "view" | "onViewChange" | "availableViews">) {
  return (
    <Select value={String(view)} onValueChange={(v) => onViewChange(Number(v) as ViewMonths)}>
      <SelectTrigger aria-label={he.topbar.view} className="w-32">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {availableViews.map((v) => <SelectItem key={v} value={String(v)}>{VIEW_LABEL[v]}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
