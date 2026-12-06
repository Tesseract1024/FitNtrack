'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { LineChart } from '@/components/chart';
import { PainReportBadge } from '@/components/pain-reports';
import { ProgressSeriesPanel } from '@/components/progress-series-panel';
import { useToast } from '@/components/toast';
import { ApiError, apiPage, get, post } from '@/lib/api';
import { Empty, ErrorNote, Field, LoadingRows, Sheet } from '@/components/ui';
import { addDaysISO, fmtDay, fmtDayYear, titleCase, todayISO } from '@/lib/format';
import type { ClientOverview, DailyLog, Measurement, MetricSeries, PainReport, Photo, SessionRow, WeightTrend } from '@/lib/types';

const MEASURE_FIELDS: [keyof Measurement, string, string][] = [
  ['weightKg', 'Weight', 'kg'], ['bodyFatPct', 'Body fat', '%'], ['neckCm', 'Neck', 'cm'], ['shouldersCm', 'Shoulders', 'cm'], ['chestCm', 'Chest', 'cm'],
  ['waistCm', 'Waist', 'cm'], ['hipsCm', 'Hips', 'cm'], ['leftArmCm', 'Left arm', 'cm'], ['rightArmCm', 'Right arm', 'cm'],
  ['leftThighCm', 'Left thigh', 'cm'], ['rightThighCm', 'Right thigh', 'cm'], ['leftCalfCm', 'Left calf', 'cm'], ['rightCalfCm', 'Right calf', 'cm'],
];

function MeasurementSheet({
  clientId,
  open,
  onClose,
  measurements,
  measurementsLoading,
  measurementsError,
  initialDate,
}: {
  clientId: string;
  open: boolean;
  onClose: () => void;
  measurements: Measurement[];
  measurementsLoading: boolean;
  measurementsError: unknown;
  initialDate: string | null;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [date, setDate] = useState(todayISO());
  const [vals, setVals] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open) setDate(initialDate || todayISO());
  }, [open, initialDate]);

  const existing = useMemo(
    () => measurements.find((m) => m.measuredAt.slice(0, 10) === date) ?? null,
    [measurements, date],
  );

  useEffect(() => {
    if (!open) return;
    if (existing) {
      const next: Record<string, string> = {};
      for (const [k] of MEASURE_FIELDS) {
        const v = existing[k];
        if (v !== null && v !== undefined) next[k] = String(v);
      }
      setVals(next);
      setNotes(existing.notes ?? '');
    } else {
      setVals({});
      setNotes('');
    }
  }, [open, date, existing]);

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { measuredAt: date };
      for (const [k, v] of Object.entries(vals)) {
        if (v.trim() !== '') body[k] = Number(v);
      }
      if (notes.trim() !== '') body.notes = notes.trim();
      return post(`admin/clients/${clientId}/measurements`, body);
    },
    onSuccess: () => {
      toast.ok('Measurements saved');
      qc.invalidateQueries({ queryKey: ['measurements', clientId] });
      qc.invalidateQueries({ queryKey: ['weight', clientId] });
      qc.invalidateQueries({ queryKey: ['client-overview', clientId] });
      qc.invalidateQueries({ queryKey: ['tracker', clientId] });
      onClose();
    },
    onError: toast.error,
  });

  const anyNumeric = Object.values(vals).some((v) => v.trim() !== '');
  const canSave = anyNumeric || (!!existing && notes.trim() !== '');

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={existing ? 'Edit measurements' : 'Add measurements'}
      footer={
        <>
          <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!canSave || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? 'Saving…' : 'Save measurements'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Measured on">
          <input className="input max-w-[12rem]" type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value || todayISO())} />
        </Field>
        {measurementsLoading ? <LoadingRows rows={2} /> : measurementsError ? <ErrorNote error={measurementsError} /> : null}
        <p className="faint text-[0.82rem]">
          {existing
            ? 'Loaded saved values for this date. Blank inputs are left unchanged.'
            : 'Fill in only what you measured. Saving again for the same date updates that day.'}
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {MEASURE_FIELDS.map(([k, label, unit]) => (
            <Field key={k} label={`${label} (${unit})`}>
              <input className="input" inputMode="decimal" value={vals[k] ?? ''} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} />
            </Field>
          ))}
        </div>
        <Field label="Notes (optional)">
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Morning fasted, relaxed..." />
        </Field>
      </div>
    </Sheet>
  );
}

export function ProgressTab({ clientId, o, readOnly = false }: { clientId: string; o: ClientOverview; readOnly?: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [editMeasDate, setEditMeasDate] = useState<string | null>(null);
  const [days, setDays] = useState(90);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const range = { from: addDaysISO(todayISO(), -days), to: todayISO() };

  const weight = useQuery({ queryKey: ['weight', clientId, days], queryFn: () => get<WeightTrend>(`admin/clients/${clientId}/progress/weight`, range) });
  const metrics = useQuery({ queryKey: ['metrics', clientId, days], queryFn: () => get<MetricSeries[]>(`admin/clients/${clientId}/progress/metrics`, range) });
  const logs = useQuery({ queryKey: ['logs', clientId, days], queryFn: () => get<DailyLog[]>(`admin/clients/${clientId}/daily-logs`, range) });
  const cutoff30 = addDaysISO(todayISO(), -30);
  const recentLogs30 = (logs.data ?? []).filter((l) => l.logDate.slice(0, 10) >= cutoff30);
  const meas = useQuery({ queryKey: ['measurements', clientId], queryFn: () => get<Measurement[]>(`admin/clients/${clientId}/measurements`) });
  const photos = useQuery({ queryKey: ['photos', clientId], queryFn: () => get<Photo[]>(`admin/clients/${clientId}/photos`), retry: false });
  const painQ = useQuery({ queryKey: ['pain-reports', clientId], queryFn: () => apiPage<PainReport>(`admin/clients/${clientId}/pain-reports`, { pageSize: 30 }) });
  const sessionsQ = useQuery({ queryKey: ['client-sessions-progress', clientId, days], queryFn: () => get<SessionRow[]>(`admin/clients/${clientId}/sessions`, range) });

  const respondPain = useMutation({
    mutationFn: ({ id, coachResponse, status }: { id: string; coachResponse?: string; status?: 'ACTIVE' | 'RESOLVED' }) =>
      post(`admin/clients/${clientId}/pain-reports/${id}/respond`, {
        ...(coachResponse?.trim() ? { coachResponse: coachResponse.trim() } : {}),
        ...(status ? { status } : {}),
      }),
    onSuccess: () => {
      toast.ok('Pain report updated');
      qc.invalidateQueries({ queryKey: ['pain-reports', clientId] });
      qc.invalidateQueries({ queryKey: ['client-overview', clientId] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    },
    onError: toast.error,
  });

  return (
    <div className="space-y-12">
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-title">Body weight</h2>
          <div className="flex gap-1" role="group" aria-label="Time range">
            {[30, 90, 180].map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)} className={`btn btn-sm ${days === d ? 'btn-primary' : 'btn-quiet'}`}>{d} days</button>)}
          </div>
        </div>
        <div className="panel p-4">
          {weight.isLoading ? <LoadingRows rows={3} /> : weight.isError ? <ErrorNote error={weight.error} /> : (
            <LineChart points={(weight.data?.points ?? []).map((p) => ({ date: p.date, value: p.weightKg }))} unit="kg" goal={o.weight.goalKg} emptyText="No weight entries in this period" />
          )}
        </div>
      </section>

      <ProgressSeriesPanel
        measurements={meas.data ?? []}
        logs={logs.data ?? []}
        sessions={sessionsQ.data ?? []}
      />

      {metrics.data && metrics.data.length > 0 ? (
        <section>
          <h2 className="section-title mb-3">Check-in metrics</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {metrics.data.map((m) => (
              <div key={m.questionId} className="panel p-4">
                <p className="mb-1 font-semibold">{m.label}{m.unit ? <span className="faint font-normal"> ({m.unit})</span> : null}</p>
                <LineChart height={150} points={m.points} unit={m.unit ?? undefined} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <h2 className="section-title mb-3">Pain &amp; discomfort reports</h2>
        {painQ.isLoading ? (
          <LoadingRows rows={2} />
        ) : painQ.isError ? (
          <ErrorNote error={painQ.error} />
        ) : (painQ.data?.items ?? []).length === 0 ? (
          <Empty title="No discomfort reports" />
        ) : (
          <div className="space-y-3">
            {(painQ.data?.items ?? []).map((r) => (
              <div key={r.id} className="panel p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <PainReportBadge report={r} />
                  {!readOnly ? (
                    <button
                      type="button"
                      disabled={respondPain.isPending}
                      onClick={() => respondPain.mutate({ id: r.id, status: r.status === 'ACTIVE' ? 'RESOLVED' : 'ACTIVE' })}
                      className="btn btn-quiet btn-sm"
                    >
                      {r.status === 'ACTIVE' ? 'Mark resolved' : 'Reopen'}
                    </button>
                  ) : null}
                </div>
                {r.exercise || r.session ? (
                  <p className="mt-1.5 text-xs font-medium text-ink-2">
                    {r.exercise ? `Exercise: ${r.exercise.name}` : ''}
                    {r.exercise && r.session ? ' · ' : ''}
                    {r.session ? `Session: ${r.session.title}` : ''}
                  </p>
                ) : null}
                {r.notes ? <p className="mt-2 text-sm text-ink-2">{r.notes}</p> : null}
                {r.coachResponse ? (
                  <p className="mt-2 rounded-[var(--radius-control)] bg-blue-tint/40 px-3 py-2 text-xs text-ink">
                    <strong>Your reply:</strong> {r.coachResponse}
                  </p>
                ) : null}
                {!readOnly ? (
                  <form
                    className="mt-3 flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const text = replyDrafts[r.id]?.trim();
                      if (!text) return;
                      respondPain.mutate({ id: r.id, coachResponse: text }, {
                        onSuccess: () => setReplyDrafts((d) => ({ ...d, [r.id]: '' })),
                      });
                    }}
                  >
                    <input
                      className="input flex-1 min-w-[14rem]"
                      placeholder={r.coachResponse ? 'Update coach response…' : 'Write follow-up guidance for the client…'}
                      value={replyDrafts[r.id] ?? ''}
                      onChange={(e) => setReplyDrafts((d) => ({ ...d, [r.id]: e.target.value }))}
                      maxLength={1500}
                    />
                    <button type="submit" disabled={respondPain.isPending || !(replyDrafts[r.id]?.trim())} className="btn btn-primary btn-sm">
                      Send reply
                    </button>
                  </form>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="section-title mb-3">Daily logs, last 30 days</h2>
        <div className="panel overflow-x-auto">
          {logs.isLoading ? <LoadingRows /> : logs.isError ? <div className="p-3"><ErrorNote error={logs.error} /></div> : recentLogs30.length === 0 ? <Empty title="No daily logs">The client logs weight, steps, sleep and how they feel from the app.</Empty> : (
            <table className="ledger">
              <thead><tr><th>Date</th><th className="num">Weight</th><th className="num">Steps</th><th className="num">Sleep</th><th className="num">Water</th><th className="num">Active</th><th className="num">Energy</th><th className="num">Mood</th><th className="num">Soreness</th><th>Notes</th></tr></thead>
              <tbody>{[...recentLogs30].sort((a, b) => b.logDate.localeCompare(a.logDate)).map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap font-semibold">{fmtDay(l.logDate)}</td>
                  <td className="num">{l.weightKg ?? ''}</td><td className="num">{l.steps?.toLocaleString('en-IN') ?? ''}</td><td className="num">{l.sleepHours ?? ''}</td><td className="num">{l.waterLiters ?? ''}</td><td className="num">{l.activeMinutes != null ? `${l.activeMinutes}m` : ''}</td>
                  <td className="num">{l.energyLevel ?? ''}</td><td className="num">{l.moodLevel ?? ''}</td><td className="num">{l.sorenessLevel ?? ''}</td>
                  <td className="max-w-[14rem] truncate text-xs text-ink-2">{l.notes ?? ''}</td>
                </tr>))}</tbody>
            </table>
          )}
        </div>
        <p className="faint mt-2 text-[0.8rem]">Energy, mood and soreness are scored 1 to 5.</p>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="section-title">Body measurements</h2>
          {!readOnly ? <button className="btn btn-quiet btn-sm" onClick={() => { setEditMeasDate(null); setAdding(true); }}>Add measurements</button> : null}
        </div>
        <div className="panel overflow-x-auto">
          {meas.isLoading ? <LoadingRows rows={3} /> : meas.isError ? <div className="p-3"><ErrorNote error={meas.error} /></div> : meas.data && meas.data.length === 0 ? <Empty title="No measurements yet">Add them here, or the client can enter their own from the app.</Empty> : (
            <table className="ledger">
              <thead><tr><th>Date</th>{MEASURE_FIELDS.filter(([k]) => meas.data?.some((m) => m[k] !== null)).map(([k, l, u]) => <th key={k} className="num">{l} ({u})</th>)}{meas.data?.some((m) => !!m.notes) ? <th>Notes</th> : null}{!readOnly ? <th /> : null}</tr></thead>
              <tbody>{[...(meas.data ?? [])].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)).map((m) => (
                <tr key={m.id}><td className="whitespace-nowrap font-semibold">{fmtDayYear(m.measuredAt)}</td>{MEASURE_FIELDS.filter(([k]) => meas.data?.some((x) => x[k] !== null)).map(([k]) => <td key={k} className="num">{(m[k] as number | null) ?? ''}</td>)}{meas.data?.some((x) => !!x.notes) ? <td className="max-w-[14rem] truncate text-xs text-ink-2">{m.notes ?? ''}</td> : null}{!readOnly ? <td className="num"><button type="button" className="btn btn-text btn-sm text-xs" onClick={() => { setEditMeasDate(m.measuredAt.slice(0, 10)); setAdding(true); }}>Edit</button></td> : null}</tr>))}</tbody>
            </table>
          )}
        </div>
      </section>

      <section>
        <h2 className="section-title mb-3">Progress photos</h2>
        {photos.isLoading ? <LoadingRows rows={2} /> : photos.isError ? (
          <p className="muted text-sm">{photos.error instanceof ApiError && photos.error.status === 503 ? 'Photo storage is not set up yet. Connect Supabase Storage on the backend to turn on progress photos.' : 'Photos could not be loaded.'}</p>
        ) : photos.data && photos.data.length === 0 ? <p className="muted text-sm">No photos yet.</p> : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {photos.data?.map((p) => (
              <li key={p.id}>
                {p.url ? <a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={`${titleCase(p.pose)} view, ${fmtDayYear(p.takenAt)}`} className="aspect-[3/4] w-full rounded-[var(--radius-control)] border border-rule object-cover" /></a> : <div className="aspect-[3/4] rounded-[var(--radius-control)] bg-rule" />}
                <p className="mt-1 text-sm font-semibold">{titleCase(p.pose)}</p><p className="faint text-[0.8rem]">{fmtDayYear(p.takenAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      {!readOnly ? (
        <MeasurementSheet
          clientId={clientId}
          open={adding}
          onClose={() => { setAdding(false); setEditMeasDate(null); }}
          measurements={meas.data ?? []}
          measurementsLoading={meas.isLoading}
          measurementsError={meas.error}
          initialDate={editMeasDate}
        />
      ) : null}
    </div>
  );
}
