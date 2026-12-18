import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { he } from "@/copy/he";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import type { TrendPoint } from "@/models";
import { formatMonth } from "@/utils/dates";
import { formatAgorotCompact } from "@/utils/money";
import { Card, CardState, Money, type AsyncProps } from "../patterns";
import { Button } from "../primitives/button";
import { useTheme } from "../theme/ThemeProvider";
import { CHART_VARS } from "./chartPalette";

export interface TrendChartProps extends AsyncProps {
  points: readonly TrendPoint[] | undefined;
  /** Fixed size for tests (jsdom has no layout); production uses the container width. */
  size?: { width: number; height: number };
}

const HEIGHT = 260;
const MARKER = 4; // radius, so markers are 8px wide (dataviz: >= 8px)

type Series = "expenseAgorot" | "incomeAgorot";

/** Marker shapes differ per series so identity never rests on colour alone; partial months are hollow. */
function Marker(props: { cx?: number; cy?: number; payload?: Row; series: Series; only: "full" | "partial" }) {
  const { cx, cy, payload, series, only } = props;
  if (cx === undefined || cy === undefined || !payload || !payload.hasData) return null;
  if ((only === "partial") !== payload.partial) return null; // the dashed line owns the partial month's marker, the solid one the rest
  const colour = series === "expenseAgorot" ? CHART_VARS.expense : CHART_VARS.income;
  const fill = payload.partial ? CHART_VARS.surface : colour;
  const common = { fill, stroke: payload.partial ? colour : CHART_VARS.surface, strokeWidth: 2 };
  return series === "expenseAgorot" ? (
    <circle data-marker="expense" cx={cx} cy={cy} r={MARKER} {...common} />
  ) : (
    <rect data-marker="income" x={cx - MARKER} y={cy - MARKER} width={MARKER * 2} height={MARKER * 2} transform={`rotate(45 ${cx} ${cy})`} {...common} />
  );
}

/**
 * One chart row. A month without data (`hasData` false) has null values, so nothing is plotted and the line breaks: a
 * missing month is not a month of zero. A genuinely partial month (data, but incomplete coverage) keeps its value on the
 * dashed series, which also carries the segment from the previous full month; the solid series stops before it.
 */
interface Row extends TrendPoint {
  hasData: boolean;
  expenseSolid: number | null; incomeSolid: number | null;
  expenseDashed: number | null; incomeDashed: number | null;
}

export function toRows(points: readonly TrendPoint[]): Row[] {
  const has = (p: TrendPoint | undefined) => p !== undefined && (p as { hasData?: boolean }).hasData !== false; // older snapshots had no flag
  return points.map((p, i) => {
    const hasData = has(p);
    const next = points[i + 1];
    const dashed = hasData && (p.partial || (has(next) && next?.partial === true));
    const solid = hasData && !p.partial;
    return {
      ...p, hasData,
      expenseSolid: solid ? p.expenseAgorot : null, incomeSolid: solid ? p.incomeAgorot : null,
      expenseDashed: dashed ? p.expenseAgorot : null, incomeDashed: dashed ? p.incomeAgorot : null,
    };
  });
}

function TooltipBody({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  const point = payload?.[0]?.payload as Row | undefined;
  if (!active || !point) return null;
  if (!point.hasData) {
    return (
      <div className="rounded-sm border border-line bg-surface p-3 text-body-sm shadow-2">
        <p className="font-medium">{formatMonth(point.month)}</p>
        <p className="text-fg-muted">{he.trend.noData}</p>
      </div>
    );
  }
  return (
    <div className="rounded-sm border border-line bg-surface p-3 text-body-sm shadow-2">
      <p className="font-medium">{formatMonth(point.month)}{point.partial ? ` · ${he.trend.partial}` : ""}</p>
      <p>{he.trend.expense}: <Money agorot={point.expenseAgorot} /></p>
      <p>{he.trend.income}: <Money agorot={point.incomeAgorot} /></p>
      {point.targetAgorot === null ? null : <p className="text-fg-muted">{he.trend.target}: <Money agorot={point.targetAgorot} /></p>}
    </div>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-fg-muted">
      <li className="flex items-center gap-1"><span aria-hidden="true" className="size-2.5 rounded-full bg-expense" />{he.trend.expense}</li>
      <li className="flex items-center gap-1"><span aria-hidden="true" className="size-2.5 rotate-45 bg-income" />{he.trend.income}</li>
      <li className="flex items-center gap-1"><span aria-hidden="true" className="w-4 border-t-2 border-dashed border-planned" />{he.trend.target}</li>
      <li className="flex items-center gap-1"><span aria-hidden="true" className="size-2.5 rounded-full border-2 border-expense" />{he.trend.partial}</li>
    </ul>
  );
}

function DataTable({ points }: { points: readonly Row[] }) {
  return (
    <table className="w-full text-body-sm">
      <caption className="sr-only">{he.trend.title}</caption>
      <thead>
        <tr className="text-fg-muted">
          {[he.trend.month, he.trend.expense, he.trend.income, he.trend.target].map((h) => <th key={h} scope="col" className="py-2 text-start font-medium">{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {points.map((p) => (
          <tr key={p.month} className="border-t border-line">
            <th scope="row" className="py-2 text-start font-normal">{formatMonth(p.month)}{p.partial && p.hasData ? ` (${he.trend.partial})` : ""}</th>
            {p.hasData ? (
              <>
                <td className="py-2"><Money agorot={p.expenseAgorot} /></td>
                <td className="py-2"><Money agorot={p.incomeAgorot} /></td>
              </>
            ) : <td colSpan={2} className="py-2 text-fg-muted">{he.trend.noData}</td>}
            <td className="py-2">{p.targetAgorot === null ? "" : <Money agorot={p.targetAgorot} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Expense vs income over months, with the planned expense target dashed. RTL: time runs right to left
 * (`reversed` x-axis) and the amount axis sits on the right (`orientation="right"`). One shared scale, no second axis.
 */
export function TrendChart({ points, size, loading, error }: TrendChartProps) {
  const [asTable, setAsTable] = useState(false);
  const { privacy } = useTheme();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const data = useMemo(() => toRows(points ?? []), [points]);
  const tick = { fill: CHART_VARS.axis, fontSize: 12 };
  const chart = (
    <LineChart data={data} width={size?.width} height={size?.height ?? HEIGHT} margin={{ top: 8, right: 8, bottom: 8, left: 8 }} accessibilityLayer>
      <CartesianGrid stroke={CHART_VARS.grid} vertical={false} />
      <XAxis dataKey="month" reversed tickFormatter={(m: string) => formatMonth(m)} tick={tick} tickLine={false} axisLine={{ stroke: CHART_VARS.grid }} />
      <YAxis orientation="right" width={56} tick={tick} tickLine={false} axisLine={false}
        tickFormatter={(v: number) => formatAgorotCompact(v, { masked: privacy })} />
      <Tooltip content={TooltipBody} cursor={{ stroke: CHART_VARS.axis, strokeDasharray: "3 3" }} isAnimationActive={false} />
      <Line type="linear" dataKey="targetAgorot" stroke={CHART_VARS.planned} strokeWidth={2} strokeDasharray="6 4" dot={false}
        activeDot={false} isAnimationActive={false} connectNulls={false} name={he.trend.target} />
      {(["expense", "income"] as const).flatMap((kind) => {
        const series: Series = kind === "expense" ? "expenseAgorot" : "incomeAgorot";
        const colour = kind === "expense" ? CHART_VARS.expense : CHART_VARS.income;
        const name = kind === "expense" ? he.trend.expense : he.trend.income;
        return [
          <Line key={`${kind}-solid`} type="linear" dataKey={`${kind}Solid`} stroke={colour} strokeWidth={2} isAnimationActive={!reduced}
            connectNulls={false} dot={<Marker series={series} only="full" />} activeDot={<Marker series={series} only="full" />} name={name} />,
          <Line key={`${kind}-dashed`} type="linear" dataKey={`${kind}Dashed`} stroke={colour} strokeWidth={2} strokeDasharray="4 4"
            isAnimationActive={false} connectNulls={false} legendType="none" tooltipType="none"
            dot={<Marker series={series} only="partial" />} activeDot={<Marker series={series} only="partial" />} name={name} />,
        ];
      })}
    </LineChart>
  );
  return (
    <Card title={he.trend.title} action={data.length > 1 ? <Button variant="ghost" size="sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>{asTable ? he.trend.showChart : he.trend.showTable}</Button> : undefined}>
      <CardState loading={loading} error={error} empty={data.length < 2} emptyTitle={he.trend.empty}>
        {asTable ? <DataTable points={data} /> : (
          <>
            <Legend />
            <div dir="ltr" data-testid="trend-chart" aria-label={he.trend.title} role="img" className="w-full" style={size ? { width: size.width } : undefined}>
              {size ? chart : <ResponsiveContainer width="100%" height={HEIGHT}>{chart}</ResponsiveContainer>}
            </div>
          </>
        )}
      </CardState>
    </Card>
  );
}

