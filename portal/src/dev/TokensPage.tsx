/** Dev-only token preview (/__tokens). Imported lazily behind import.meta.env.DEV, so it is not in the production build. */
import { useEffect, useRef, useState } from "react";
import { he } from "@/copy/he";
import {
  Badge, Button, Checkbox, CurrencyInput, Input, Progress, Select, SelectContent, SelectItem, SelectTrigger,
  SelectValue, Skeleton, Switch, Tabs, TabsContent, TabsList, TabsTrigger,
} from "@/design-system/primitives";
import { useFormatMoney, useTheme, type ThemeChoice } from "@/design-system/theme/ThemeProvider";

const SEMANTIC = [
  ["bg.canvas", "bg-canvas"], ["bg.surface", "bg-surface"], ["bg.subtle", "bg-subtle"], ["border.default", "bg-line"],
  ["border.input", "bg-line-input"], ["text.primary", "bg-fg"], ["text.secondary", "bg-fg-muted"],
  ["text.disabled", "bg-fg-disabled"], ["brand.primary", "bg-brand"], ["brand.onPrimary", "bg-on-brand"],
  ["focus.ring", "bg-ring"], ["status.success", "bg-success"], ["status.warning", "bg-warning"],
  ["status.warningText", "bg-warning-fg"], ["status.warning.bg", "bg-warning-bg"], ["status.error", "bg-danger"],
  ["status.info", "bg-info"], ["fin.income", "bg-income"], ["fin.savings", "bg-savings"],
] as const;
const CHART = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5", "bg-chart-6", "bg-chart-7", "bg-chart-8"];
const TYPE = [
  ["display", "text-display font-bold"], ["h1", "text-h1 font-bold"], ["h2", "text-h2 font-bold"],
  ["h3", "text-h3 font-semibold"], ["h4", "text-h4 font-semibold"], ["body", "text-body"], ["body-sm", "text-body-sm"],
  ["label", "text-label font-medium"], ["caption", "text-caption"], ["micro", "text-micro font-medium"],
  ["kpi", "text-kpi font-bold"],
] as const;
const SPACING = ["w-1", "w-2", "w-3", "w-4", "w-5", "w-6", "w-8", "w-10", "w-12", "w-16"];

function Swatch({ name, bg }: { name: string; bg: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState("");
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (ref.current) setValue(getComputedStyle(ref.current).backgroundColor);
  }, [resolvedTheme]);
  return (
    <div className="flex items-center gap-3">
      <div ref={ref} className={`size-10 shrink-0 rounded-sm border border-line ${bg}`} />
      <div className="min-w-0 text-caption">
        <div className="font-medium text-fg">{name}</div>
        <div className="num text-fg-muted" dir="ltr">{value}</div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-h2 font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Specimen() {
  const format = useFormatMoney();
  const [amount, setAmount] = useState<number | null>(150050);
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-line bg-canvas p-5 text-fg">
      <Section title={he.tokensPage.colors}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {SEMANTIC.map(([n, c]) => <Swatch key={n} name={n} bg={c} />)}
        </div>
      </Section>
      <Section title={he.tokensPage.chart}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {CHART.map((c, i) => <Swatch key={c} name={`chart-${i + 1}`} bg={c} />)}
        </div>
      </Section>
      <Section title={he.tokensPage.type}>
        {TYPE.map(([n, c]) => <div key={n} className={c}>{n} · {he.tokensPage.sample} <bdi className="num">{format(654000)}</bdi></div>)}
      </Section>
      <Section title={he.tokensPage.spacing}>
        <div className="flex flex-col gap-1">{SPACING.map((w) => <div key={w} className={`h-2 rounded-full bg-brand ${w}`} />)}</div>
      </Section>
      <Section title={he.tokensPage.radius}>
        <div className="flex gap-3">
          {["rounded-sm shadow-1", "rounded-md shadow-2", "rounded-lg shadow-3", "rounded-full shadow-2"].map((c) => (
            <div key={c} className={`size-16 border border-line bg-surface ${c}`} />
          ))}
        </div>
      </Section>
      <Section title={he.tokensPage.primitives}>
        <div className="flex flex-wrap items-center gap-2">
          <Button>ראשי</Button><Button variant="secondary">משני</Button><Button variant="ghost">שקוף</Button>
          <Button variant="danger">מחיקה</Button><Button disabled>מושבת</Button>
          <Badge variant="success">נשמר</Badge><Badge variant="warning">דורש תשומת לב</Badge><Badge variant="info">ממתין</Badge>
        </div>
        <div className="flex max-w-md flex-col gap-3">
          <label htmlFor="tk-in" className="text-label">שם</label><Input id="tk-in" placeholder="טקסט" />
          <label htmlFor="tk-amt" className="text-label">סכום</label>
          <CurrencyInput id="tk-amt" value={amount} onValueChange={setAmount} />
          <Select><SelectTrigger aria-label="מקור"><SelectValue placeholder={he.select.placeholder} /></SelectTrigger>
            <SelectContent><SelectItem value="a">עו״ש</SelectItem><SelectItem value="b">כרטיס</SelectItem></SelectContent></Select>
          <div className="flex items-center gap-4"><Switch aria-label="מתג" /><Checkbox aria-label="סימון" /></div>
          <Progress value={2000} max={3000} tone="savings" aria-label="התקדמות" />
          <Skeleton className="h-6 w-40" />
          <Tabs defaultValue="a"><TabsList aria-label="לשוניות"><TabsTrigger value="a">א</TabsTrigger><TabsTrigger value="b">ב</TabsTrigger></TabsList>
            <TabsContent value="a">תוכן א</TabsContent><TabsContent value="b">תוכן ב</TabsContent></Tabs>
        </div>
      </Section>
    </div>
  );
}

export default function TokensPage() {
  const { theme, setTheme, privacy, setPrivacy } = useTheme();
  return (
    <main className="mx-auto flex max-w-300 flex-col gap-6 p-4 md:p-8">
      <h1 className="text-h1 font-bold">{he.tokensPage.title}</h1>
      <div className="flex flex-wrap items-center gap-4">
        <Tabs value={theme} onValueChange={(v) => setTheme(v as ThemeChoice)}>
          <TabsList aria-label={he.theme.toggleLabel}>
            <TabsTrigger value="light">{he.theme.light}</TabsTrigger>
            <TabsTrigger value="dark">{he.theme.dark}</TabsTrigger>
            <TabsTrigger value="system">{he.theme.system}</TabsTrigger>
          </TabsList>
        </Tabs>
        <label className="flex items-center gap-2 text-label">
          <Switch checked={privacy} onCheckedChange={setPrivacy} /> {he.privacy.toggleLabel}
        </label>
      </div>
      <h2 className="text-h3 font-semibold">{he.tokensPage.lightPreview}</h2>
      <Specimen />
      <h2 className="text-h3 font-semibold">{he.tokensPage.darkPreview}</h2>
      <div className="dark"><Specimen /></div>
    </main>
  );
}
