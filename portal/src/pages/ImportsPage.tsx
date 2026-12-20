import { useEffect, useRef, useState } from "react";
import { he } from "@/copy/he";
import { Card, ErrorState, Money } from "@/design-system/patterns";
import { Button } from "@/design-system/primitives/button";
import { ConfirmDialog } from "@/design-system/primitives/dialog";
import { Progress } from "@/design-system/primitives/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/design-system/primitives/select";
import { useDashboardData } from "@/hooks/DashboardContext";
import { useImportFlow } from "@/hooks/useImportFlow";
import { useJob } from "@/hooks/useJob";
import type { Job, Preview } from "@/models";
import { formatShortDate } from "@/utils/dates";
import { maskId } from "@/components/finance";

const SAMPLE_ROWS = 10;

function PreviewView({ p }: { p: Preview }) {
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-2 text-body-sm sm:grid-cols-3">
        <div><dt className="text-fg-muted">{he.importsPage.rows}</dt><dd className="num">{p.rowCount}</dd></div>
        <div><dt className="text-fg-muted">{he.importsPage.validRows}</dt><dd className="num">{p.validRowCount}</dd></div>
        <div><dt className="text-fg-muted">{he.importsPage.coverage}</dt>
          <dd className="num">{p.coverage ? `${formatShortDate(p.coverage.start)}–${formatShortDate(p.coverage.end)}` : he.settingsPage.unknown}</dd></div>
        <div><dt className="text-fg-muted">{he.importsPage.debit}</dt><dd><Money agorot={p.totalDebitAgorot} /></dd></div>
        <div><dt className="text-fg-muted">{he.importsPage.credit}</dt><dd><Money agorot={p.totalCreditAgorot} /></dd></div>
      </dl>
      <section>
        <h3 className="text-h4 font-semibold">{he.importsPage.sample}</h3>
        <table aria-label={he.importsPage.sample} className="w-full text-body-sm">
          <thead><tr className="text-fg-muted">
            {[he.importsPage.rowNumber, he.transactions.date, he.transactions.merchant, he.transactions.amount].map((h) => <th key={h} scope="col" className="pe-3 text-start font-medium">{h}</th>)}
          </tr></thead>
          <tbody>
            {p.sample.slice(0, SAMPLE_ROWS).map((r) => (
              <tr key={r.rowNumber} className="border-t border-line">
                <td className="py-2 pe-3"><bdi className="num">{r.rowNumber}</bdi></td>
                <td className="py-2 pe-3"><bdi className="num">{formatShortDate(r.date)}</bdi></td>
                <td className="py-2 pe-3"><bdi>{r.merchant}</bdi></td>
                <td className="py-2"><Money agorot={Math.abs(r.amountAgorot)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h3 className="text-h4 font-semibold">{he.importsPage.errors}</h3>
        {p.errors.length === 0 ? <p className="text-body-sm text-fg-muted">{he.importsPage.noErrors}</p> : (
          <ul className="flex flex-col gap-1 text-body-sm">
            {p.errors.map((e, i) => <li key={`${e.rowNumber}-${i}`}>{he.importsPage.rowNumber} <bdi className="num">{e.rowNumber}</bdi>: <bdi>{e.field}</bdi></li>)}
          </ul>
        )}
      </section>
    </div>
  );
}

function JobView({ jobId, onDone }: { jobId: string; onDone: (job: Job) => void }) {
  const { phase, job, error } = useJob(jobId);
  const { data } = useDashboardData();
  const notified = useRef(false);
  useEffect(() => {
    if (phase === "done" && job && !notified.current) {
      notified.current = true;
      onDone(job);
    }
  }, [phase, job, onDone]);

  if (phase === "error" && error) return <ErrorState message={error.message} traceId={error.traceId} />;
  if (phase === "done" && job) {
    const failed = job.status === "failed";
    return (
      <div aria-live="polite" className="flex flex-col gap-2">
        <p className="text-h4 font-semibold">{failed ? he.importsPage.failed : job.status === "needs_review" ? he.importsPage.needsReview : he.importsPage.complete}</p>
        {!failed && job.counts ? (
          <ul className="flex flex-wrap gap-x-4 text-body-sm">
            {(Object.keys(he.importsPage.counts) as (keyof typeof he.importsPage.counts)[]).map((k) => (
              <li key={k}>{he.importsPage.counts[k]}: <bdi className="num">{job.counts?.[k]}</bdi></li>
            ))}
          </ul>
        ) : null}
        {!failed && job.dataVersion && data?.dataVersion === job.dataVersion ? (
          <p className="text-body-sm">{he.importsPage.newVersion}: <bdi className="num" dir="ltr">{data.dataVersion}</bdi></p>
        ) : null}
      </div>
    );
  }
  return (
    <div aria-live="polite" className="flex flex-col gap-2">
      <p>{phase === "timeout" ? he.importsPage.timeout : he.importsPage.progress}</p>
      {phase === "polling" ? <Progress value={1} max={3} aria-label={he.importsPage.progress} /> : null}
    </div>
  );
}

export default function ImportsPage() {
  const { data, reload } = useDashboardData();
  const flow = useImportFlow();
  const [sourceId, setSourceId] = useState<string | undefined>();
  const [file, setFile] = useState<File | null>(null);
  const [partialAsk, setPartialAsk] = useState(false);
  const { state } = flow;
  const preview = state.preview;
  const hasErrors = (preview?.errors.length ?? 0) > 0;

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {state.error && state.phase === "idle" ? <ErrorState message={state.error.message} traceId={state.error.traceId} /> : null}
      {state.phase === "idle" || state.phase === "uploading" ? (
        <Card title={he.importsPage.title}>
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (sourceId && file) void flow.start(sourceId, file); }}>
            <label className="flex flex-col gap-1 text-body-sm">
              {he.importsPage.source}
              <Select value={sourceId ?? ""} onValueChange={setSourceId}>
                <SelectTrigger aria-label={he.importsPage.source} className="w-64"><SelectValue placeholder={he.importsPage.sourcePlaceholder} /></SelectTrigger>
                <SelectContent>
                  {(data?.sources ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.kind === "card" ? he.settingsPage.card : he.settingsPage.checking} {maskId(s.id)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-body-sm">
              {he.importsPage.file}
              <input type="file" accept=".csv,.xlsx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <div><Button type="submit" disabled={!sourceId || !file || state.phase === "uploading"}>
              {state.phase === "uploading" ? he.importsPage.uploading : he.importsPage.upload}</Button></div>
          </form>
        </Card>
      ) : null}
      {preview && state.phase !== "committed" ? (
        <Card title={he.importsPage.previewTitle}>
          <PreviewView p={preview} />
          {state.error ? <p role="alert" className="text-body-sm text-danger">{state.error.message}{state.error.traceId ? ` (${he.common.traceId}: ${state.error.traceId})` : ""}</p> : null}
          <div className="flex gap-2">
            <Button disabled={state.phase === "committing"} onClick={() => (hasErrors ? setPartialAsk(true) : void flow.confirm(false))}>
              {hasErrors ? he.importsPage.confirmPartial : he.importsPage.confirm}
            </Button>
            <Button variant="ghost" disabled={state.phase === "committing"} onClick={flow.reset}>{he.importsPage.cancel}</Button>
          </div>
        </Card>
      ) : null}
      {state.phase === "committed" && state.jobId ? (
        <Card title={he.importsPage.title}>
          <JobView jobId={state.jobId} onDone={reload} />
          <div><Button variant="secondary" onClick={flow.reset}>{he.importsPage.upload}</Button></div>
        </Card>
      ) : null}
      <ConfirmDialog open={partialAsk} onOpenChange={setPartialAsk} title={he.importsPage.partialTitle}
        description={he.importsPage.partialBody} onConfirm={() => void flow.confirm(true)} />
    </div>
  );
}
