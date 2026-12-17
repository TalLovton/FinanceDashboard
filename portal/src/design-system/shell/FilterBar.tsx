import { he } from "@/copy/he";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../primitives/select";

export interface SourceOption {
  id: string;
  label: string;
}

export interface FilterBarProps {
  sources: readonly SourceOption[];
  sourceId: string | undefined;
  onSourceChange: (sourceId: string | undefined) => void;
}

const ALL = "__all__";

/** Account / card filter. Household-level figures stay household-level (labelled by the cards that show them). */
export function FilterBar({ sources, sourceId, onSourceChange }: FilterBarProps) {
  return (
    <Select value={sourceId ?? ALL} onValueChange={(v) => onSourceChange(v === ALL ? undefined : v)}>
      <SelectTrigger aria-label={he.topbar.source} className="w-48">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{he.topbar.allSources}</SelectItem>
        {sources.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
