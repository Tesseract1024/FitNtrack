'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { LineChart } from '@/components/chart';
import { useToast } from '@/components/toast';
import { ApiError, get, post } from '@/lib/api';
import { Empty, ErrorNote, Field, LoadingRows, Sheet } from '@/components/ui';
import { addDaysISO, fmtDay, fmtDayYear, titleCase, todayISO } from '@/lib/format';
import type { ClientOverview, DailyLog, Measurement, MetricSeries, Photo, WeightTrend } from '@/lib/types';

const MEASURE_FIELDS: [keyof Measurement, string, string][] = [
  ['weightKg', 'Weight', 'kg'], ['bodyFatPct', 'Body fat', '%'], ['neckCm', 'Neck', 'cm'], ['shouldersCm', 'Shoulders', 'cm'], ['chestCm', 'Chest', 'cm'],
  ['waistCm', 'Waist', 'cm'], ['hipsCm', 'Hips', 'cm'], ['leftArmCm', 'Left arm', 'cm'], ['rightArmCm', 'Right arm', 'cm'],
  ['leftThighCm', 'Left thigh', 'cm'], ['rightThighCm', 'Right thigh', 'cm'], ['leftCalfCm', 'Left calf', 'cm'], ['rightCalfCm', 'Right calf', 'cm'],
];

function MeasurementSheet({ clientId, open, onClose }: { clientId: string; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [date, setDate] = useState(todayISO());
  const [vals, setVals] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { measuredAt: date };
      for (const [k, v] of Object.entries(vals)) if (v.trim() !== '') body[k] = Number(v);
      return post(`admin/clients/${clientId}/measurements`, body);
    },
    onSuccess: () => { toast.ok('Measurements saved'); qc.invalidateQueries({ queryKey: ['measurements', clientId] }); qc.invalidateQueries({ queryKey: ['client-overview', clientId] }); setVals({}); onClose(); },
    onError: toast.error,
  });
  const any = Object.values(vals).some((v) => v.trim() !== '');
  return (
    <Sheet open={open} onClose={onClose} title="Add measurements" footer={<><button className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!any || save.isPending} onClick={() => save.mutate()}>Save measurements</button></>}>
      <div className="space-y-4">
        <Field label="Measured on"><input className="input max-w-[12rem]" type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} /></Field>
        <p className="faint text-[0.82rem]">Fill in only what you measured. Saving again for the same date updates that day.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {MEASURE_FIELDS.map(([k, label, unit]) => (
            <Field key={k} label={`${label} (${unit})`}><input className="input" inputMode="decimal" value={vals[k] ?? ''} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} /></Field>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

export function ProgressTab({ clientId, o }: { clientId: string; o: ClientOverview }) {
  const [adding, setAdding] = useState(false);
  const [days, setDays] = useState(90);
  const range = { from: addDaysISO(todayISO(), -days), to: todayISO() };

  const weight = useQuery({ queryKey: ['weight', clientId, days], queryFn: () => get<WeightTrend>(`admin/clients/${clientId}/progress/weight`, range) });
  const metrics = useQuery({ queryKey: ['metrics', clientId, days], queryFn: () => get<MetricSeries[]>(`admin/clients/${clientId}/progress/metrics`, range) });
  const logs = useQuery({ queryKey: ['logs', clientId], queryFn: () => get<DailyLog[]>(`admin/clients/${clientId}/daily-logs`, { from: addDaysISO(todayISO(), -30), to: todayISO() }) });
  const meas = useQuery({ queryKey: ['measurements', clientId], queryFn: () => get<Measurement[]>(`admin/clients/${clientId}/measurements`) });
  const photos = useQuery({ queryKey: ['photos', clientId], queryFn: () => get<Photo[]>(`admin/clients/${clientId}/photos`), retry: false });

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
        <h2 className="section-title mb-3">Daily logs, last 30 days</h2>
        <div className="panel overflow-x-auto">
          {logs.isLoading ? <LoadingRows /> : logs.isError ? <div className="p-3"><ErrorNote error={logs.error} /></div> : logs.data && logs.data.length === 0 ? <Empty title="No daily logs">The client logs weight, steps, sleep and how they feel from the app.</Empty> : (
            <table className="ledger">
              <thead><tr><th>Date</th><th className="num">Weight</th><th className="num">Steps</th><th className="num">Sleep</th><th className="num">Water</th><th className="num">Energy</th><th className="num">Mood</th><th className="num">Soreness</th></tr></thead>
              <tbody>{[...(logs.data ?? [])].sort((a, b) => b.logDate.localeCompare(a.logDate)).map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap font-semibold">{fmtDay(l.logDate)}</td>
                  <td className="num">{l.weightKg ?? ''}</td><td className="num">{l.steps?.toLocaleString('en-IN') ?? ''}</td><td className="num">{l.sleepHours ?? ''}</td><td className="num">{l.waterLiters ?? ''}</td>
                  <td className="num">{l.energyLevel ?? ''}</td><td className="num">{l.moodLevel ?? ''}</td><td className="num">{l.sorenessLevel ?? ''}</td>
                </tr>))}</tbody>
            </table>
          )}
        </div>
        <p className="faint mt-2 text-[0.8rem]">Energy, mood and soreness are scored 1 to 5.</p>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="section-title">Body measurements</h2><button className="btn btn-quiet btn-sm" onClick={() => setAdding(true)}>Add measurements</button></div>
        <div className="panel overflow-x-auto">
          {meas.isLoading ? <LoadingRows rows={3} /> : meas.isError ? <div className="p-3"><ErrorNote error={meas.error} /></div> : meas.data && meas.data.length === 0 ? <Empty title="No measurements yet">Add them here, or the client can enter their own from the app.</Empty> : (
            <table className="ledger">
              <thead><tr><th>Date</th>{MEASURE_FIELDS.filter(([k]) => meas.data?.some((m) => m[k] !== null)).map(([k, l, u]) => <th key={k} className="num">{l} ({u})</th>)}</tr></thead>
              <tbody>{[...(meas.data ?? [])].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)).map((m) => (
                <tr key={m.id}><td className="whitespace-nowrap font-semibold">{fmtDayYear(m.measuredAt)}</td>{MEASURE_FIELDS.filter(([k]) => meas.data?.some((x) => x[k] !== null)).map(([k]) => <td key={k} className="num">{(m[k] as number | null) ?? ''}</td>)}</tr>))}</tbody>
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
      <MeasurementSheet clientId={clientId} open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}
