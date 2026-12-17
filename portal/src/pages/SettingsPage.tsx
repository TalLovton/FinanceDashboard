import { maskId } from "@/components/finance";
import { he } from "@/copy/he";
import { Card } from "@/design-system/patterns";
import { Badge } from "@/design-system/primitives/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/design-system/primitives/select";
import { Switch } from "@/design-system/primitives/switch";
import { useTheme, type ThemeChoice } from "@/design-system/theme/ThemeProvider";
import { useDashboardData } from "@/hooks/DashboardContext";
import { formatShortDate } from "@/utils/dates";

const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? he.settingsPage.unknown;

export default function SettingsPage() {
  const { theme, setTheme, privacy, setPrivacy } = useTheme();
  const { data } = useDashboardData();
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <Card title={he.settingsPage.appearance}>
        <label className="flex items-center justify-between gap-3 text-body-sm">
          {he.theme.toggleLabel}
          <Select value={theme} onValueChange={(v) => setTheme(v as ThemeChoice)}>
            <SelectTrigger aria-label={he.theme.toggleLabel} className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="system">{he.theme.system}</SelectItem>
              <SelectItem value="light">{he.theme.light}</SelectItem>
              <SelectItem value="dark">{he.theme.dark}</SelectItem>
            </SelectContent>
          </Select>
        </label>
      </Card>
      <Card title={he.settingsPage.privacy}>
        <label className="flex items-center justify-between gap-3 text-body-sm">
          {he.privacy.toggleLabel}
          <Switch checked={privacy} onCheckedChange={setPrivacy} aria-label={he.privacy.toggleLabel} />
        </label>
      </Card>
      <Card title={he.settingsPage.sources}>
        <ul className="flex flex-col gap-2 text-body-sm">
          {(data?.sources ?? []).map((s) => (
            <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-2">
              <span>{s.kind === "card" ? he.settingsPage.card : he.settingsPage.checking} <bdi className="num">{maskId(s.id)}</bdi></span>
              <span className="text-fg-muted">
                {he.settingsPage.sourceCoverage}: <bdi className="num">{s.coverageStart ? formatShortDate(s.coverageStart) : "—"}–{s.coverageEnd ? formatShortDate(s.coverageEnd) : "—"}</bdi>
                {" · "}{he.settingsPage.sourceRows}: <bdi className="num">{s.rows}</bdi>
              </span>
            </li>
          ))}
        </ul>
        <p className="flex items-center gap-2 text-body-sm">{he.settingsPage.bank}: <Badge variant="outline">{he.settingsPage.bankStatus}</Badge></p>
      </Card>
      <Card title={he.settingsPage.versions}>
        <dl className="flex flex-col gap-1 text-body-sm">
          <div className="flex justify-between gap-2"><dt className="text-fg-muted">{he.settingsPage.appVersion}</dt><dd><bdi className="num" dir="ltr">{APP_VERSION}</bdi></dd></div>
          <div className="flex justify-between gap-2"><dt className="text-fg-muted">{he.settingsPage.dataVersion}</dt><dd><bdi className="num" dir="ltr">{data?.dataVersion ?? he.settingsPage.unknown}</bdi></dd></div>
          <div className="flex justify-between gap-2"><dt className="text-fg-muted">{he.settingsPage.algorithmVersion}</dt><dd><bdi className="num" dir="ltr">{data?.algorithmVersion ?? he.settingsPage.unknown}</bdi></dd></div>
        </dl>
      </Card>
    </div>
  );
}
