'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { LineChart } from '@/components/chart';
import { PainReportBadge, PainReportSheet } from '@/components/pain-reports';
import { ProgressSeriesPanel } from '@/components/progress-series-panel';
import { useToast } from '@/components/toast';
import { Chip, ConfirmSheet, Empty, ErrorNote, Field, LoadingRows, PageHeader, Sheet } from '@/components/ui';
import { apiPage, del, errorText, get, post } from '@/lib/api';
import { PHOTO_ACCEPT, uploadClientPhoto } from '@/lib/exercise-files';
import { addDaysISO, fmtDay, fmtDayYear, titleCase, todayISO } from '@/lib/format';
import type { ClientSessionDetail, ClientWeightTrend, DailyLog, Measurement, MetricSeries, PainReport, Photo } from '@/lib/types';

const MEASURE_FIELDS: [keyof Measurement, string, string][] = [
  ['weightKg', 'Weight', 'kg'],
  ['bodyFatPct', 'Body fat', '%'],
  ['neckCm', 'Neck', 'cm'],
  ['shouldersCm', 'Shoulders', 'cm'],
  ['chestCm', 'Chest', 'cm'],
  ['waistCm', 'Waist', 'cm'],
  ['hipsCm', 'Hips', 'cm'],
  ['leftArmCm', 'Left arm', 'cm'],
  ['rightArmCm', 'Right arm', 'cm'],
  ['leftThighCm', 'Left thigh', 'cm'],
  ['rightThighCm', 'Right thigh', 'cm'],
  ['leftCalfCm', 'Left calf', 'cm'],
  ['rightCalfCm', 'Right calf', 'cm'],
];

const POSES = ['FRONT', 'SIDE', 'BACK', 'OTHER'] as const;

function MeasurementModal({ open, onClose, rows }: { open: boolean; onClose: () => void; rows: Measurement[] }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [date, setDate] = useState(todayISO());
  const [vals, setVals] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open) setDate(todayISO());
  }, [open]);

  const existing = rows.find((r) => r.measuredAt.slice(0, 10) === date);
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
      for (const [k, v] of Object.entries(vals)) if (v.trim() !== '') body[k] = Number(v);
      if (notes.trim()) body.notes = notes.trim();
      return post('me/measurements', body);
    },
    onSuccess: () => {
      toast.ok('Measurements saved');
      qc.invalidateQueries({ queryKey: ['me-measurements'] });
      qc.invalidateQueries({ queryKey: ['me-weight-trend'] });
      setVals({});
      setNotes('');
      onClose();
    },
    onError: toast.error,
  });

  const any = Object.values(vals).some((v) => v.trim() !== '');

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Log Body Measurements"
      footer={
        <>
          <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!any || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? 'Saving…' : 'Save Measurements'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Measured on">
          <input className="input max-w-[12rem]" type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <p className="faint text-xs">Fill in only what you measured. Saving again for the same date updates that entry.</p>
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

function UploadPhotoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [date, setDate] = useState(todayISO());
  const [pose, setPose] = useState<(typeof POSES)[number]>('FRONT');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDate(todayISO());
      setPose('FRONT');
      setNotes('');
      setFile(null);
      setErr(null);
    }
  }, [open]);

  async function save() {
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const up = await uploadClientPhoto(file, 'progress');
      await post('me/photos', {
        storagePath: up.storagePath,
        takenAt: date,
        pose,
        mimeType: up.mimeType,
        sizeBytes: up.sizeBytes,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      toast.ok('Progress photo uploaded');
      qc.invalidateQueries({ queryKey: ['me-photos'] });
      setFile(null);
      setNotes('');
      onClose();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Upload Progress Photo"
      footer={
        <>
          <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!file || busy} onClick={save}>
            {busy ? 'Uploading…' : 'Save Photo'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Taken on">
            <input className="input" type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Pose">
            <select className="input" value={pose} onChange={(e) => setPose(e.target.value as (typeof POSES)[number])}>
              {POSES.map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}
            </select>
          </Field>
        </div>

        <Field label="Photo file" hint="JPG, PNG, WebP or HEIC up to 5 MB">
          <input
            type="file"
            accept={PHOTO_ACCEPT}
            className="input pt-1.5 text-sm"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </Field>

        <Field label="Notes (optional)">
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Morning fasted lighting…" />
        </Field>

        {err ? <p role="alert" className="text-sm font-medium text-red">{err}</p> : null}
      </div>
    </Sheet>
  );
}

export default function ClientProgressPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const today = todayISO();

  const [days, setDays] = useState(90);
  const [addMeas, setAddMeas] = useState(false);
  const [addPhoto, setAddPhoto] = useState(false);
  const [addPain, setAddPain] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'meas' | 'photo'; id: string } | null>(null);

  const range = { from: addDaysISO(today, -days), to: today };

  const weight = useQuery({
    queryKey: ['me-weight-trend', days],
    queryFn: () => get<ClientWeightTrend>('me/progress/weight', range),
  });
  const metrics = useQuery({
    queryKey: ['me-metrics', days],
    queryFn: () => get<MetricSeries[]>('me/progress/metrics', range),
  });
  const logs = useQuery({
    queryKey: ['me-daily-logs', days],
    queryFn: () => get<DailyLog[]>('me/daily-logs', range),
  });
  const cutoff30 = addDaysISO(today, -30);
  const recentLogs30 = (logs.data ?? []).filter((l) => l.logDate.slice(0, 10) >= cutoff30);
  const meas = useQuery({
    queryKey: ['me-measurements'],
    queryFn: () => get<Measurement[]>('me/measurements'),
  });
  const photos = useQuery({
    queryKey: ['me-photos'],
    queryFn: () => get<Photo[]>('me/photos'),
    retry: false,
  });
  const painQ = useQuery({
    queryKey: ['me-pain-reports'],
    queryFn: () => apiPage<PainReport>('me/pain-reports', { pageSize: 20 }),
  });
  const sessionsQ = useQuery({
    queryKey: ['me-sessions-progress', days],
    queryFn: () => get<ClientSessionDetail[]>('me/sessions', range),
  });

  const resolvePainMut = useMutation({
    mutationFn: (id: string) => post(`me/pain-reports/${id}/resolve`),
    onSuccess: () => {
      toast.ok('Marked as resolved');
      qc.invalidateQueries({ queryKey: ['me-pain-reports'] });
    },
    onError: toast.error,
  });

  const delPhoto = useMutation({
    mutationFn: (id: string) => del(`me/photos/${id}`),
    onSuccess: () => {
      toast.ok('Photo deleted');
      qc.invalidateQueries({ queryKey: ['me-photos'] });
    },
    onError: toast.error,
  });

  const delMeas = useMutation({
    mutationFn: (id: string) => del(`me/measurements/${id}`),
    onSuccess: () => {
      toast.ok('Measurement deleted');
      qc.invalidateQueries({ queryKey: ['me-measurements'] });
      qc.invalidateQueries({ queryKey: ['me-weight-trend'] });
    },
    onError: toast.error,
  });

  return (
    <>
      <PageHeader
        title="Progress"
        note="Your weight trend, check-in metrics, daily logs, body measurements, and progress photos."
        actions={
          <>
            <button type="button" onClick={() => setAddPain(true)} className="btn btn-quiet">+ Report Discomfort</button>
            <button type="button" onClick={() => setAddMeas(true)} className="btn btn-quiet">+ Measurement</button>
            <button type="button" onClick={() => setAddPhoto(true)} className="btn btn-primary">+ Progress Photo</button>
          </>
        }
      />

      <div className="space-y-10">
        {/* Weight Trend */}
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="section-title">Body Weight</h2>
              {weight.data ? (
                <p className="text-xs font-semibold text-ink-2">
                  Start: {weight.data.startingWeightKg ?? '—'} kg · Current: {weight.data.currentWeightKg ?? '—'} kg · Goal: {weight.data.goalWeightKg ?? '—'} kg
                  {weight.data.totalChangeKg != null ? ` · Total: ${weight.data.totalChangeKg > 0 ? `+${weight.data.totalChangeKg}` : weight.data.totalChangeKg} kg` : ''}
                  {weight.data.remainingKg != null ? ` · ${weight.data.remainingKg} kg to go` : ''}
                  {weight.data.goalProgressPct != null ? ` (${weight.data.goalProgressPct}%)` : ''}
                  {weight.data.targetDate ? ` · Target: ${fmtDayYear(weight.data.targetDate)}` : ''}
                </p>
              ) : null}
            </div>
            <div className="flex gap-1.5">
              {[30, 90, 180].map((d) => (
                <button key={d} onClick={() => setDays(d)} className={`btn btn-sm ${days === d ? 'btn-primary' : 'btn-quiet'}`}>
                  {d} days
                </button>
              ))}
            </div>
          </div>
          <div className="panel p-5">
            {weight.isLoading ? (
              <LoadingRows rows={3} />
            ) : weight.isError ? (
              <ErrorNote error={weight.error} />
            ) : (
              <LineChart
                points={(weight.data?.points ?? []).map((p) => ({ date: p.date, value: p.weightKg }))}
                unit="kg"
                goal={weight.data?.goalWeightKg ?? undefined}
                emptyText="No weight entries logged in this period"
              />
            )}
          </div>
        </section>

        {/* Selectable Measurement, Wellbeing & Volume Trends */}
        <ProgressSeriesPanel
          measurements={meas.data ?? []}
          logs={logs.data ?? []}
          sessions={sessionsQ.data ?? []}
        />

        {/* Check-in Metrics */}
        {metrics.data && metrics.data.length > 0 ? (
          <section>
            <h2 className="section-title mb-3">Check-in Metrics</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {metrics.data.map((m) => (
                <div key={m.questionId} className="panel p-5">
                  <p className="mb-2 text-sm font-bold text-ink">
                    {m.label}{m.unit ? <span className="faint font-normal"> ({m.unit})</span> : null}
                  </p>
                  <LineChart height={150} points={m.points} unit={m.unit ?? undefined} />
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Daily Logs */}
        <section>
          <h2 className="section-title mb-3">Daily Logs (Last 30 Days)</h2>
          <div className="panel overflow-x-auto">
            {logs.isLoading ? (
              <LoadingRows />
            ) : logs.isError ? (
              <div className="p-4"><ErrorNote error={logs.error} /></div>
            ) : recentLogs30.length === 0 ? (
              <Empty title="No daily logs yet">Log your daily weight, steps, sleep, and water from the Home screen.</Empty>
            ) : (
              <table className="ledger">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="num">Weight</th>
                    <th className="num">Steps</th>
                    <th className="num">Sleep</th>
                    <th className="num">Water</th>
                    <th className="num">Active</th>
                    <th className="num">Energy</th>
                    <th className="num">Mood</th>
                    <th className="num">Soreness</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {[...recentLogs30].sort((a, b) => b.logDate.localeCompare(a.logDate)).map((l) => (
                    <tr key={l.id}>
                      <td className="whitespace-nowrap font-semibold">{fmtDay(l.logDate)}</td>
                      <td className="num">{l.weightKg != null ? `${l.weightKg} kg` : '—'}</td>
                      <td className="num">{l.steps?.toLocaleString('en-IN') ?? '—'}</td>
                      <td className="num">{l.sleepHours != null ? `${l.sleepHours}h` : '—'}</td>
                      <td className="num">{l.waterLiters != null ? `${l.waterLiters}L` : '—'}</td>
                      <td className="num">{l.activeMinutes != null ? `${l.activeMinutes}m` : '—'}</td>
                      <td className="num">{l.energyLevel ?? '—'}</td>
                      <td className="num">{l.moodLevel ?? '—'}</td>
                      <td className="num">{l.sorenessLevel ?? '—'}</td>
                      <td className="max-w-[14rem] truncate text-xs text-ink-2">{l.notes ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* Measurements */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="section-title">Body Measurements</h2>
            <button type="button" onClick={() => setAddMeas(true)} className="btn btn-quiet btn-sm">+ Log Measurements</button>
          </div>
          <div className="panel overflow-x-auto">
            {meas.isLoading ? (
              <LoadingRows rows={3} />
            ) : meas.isError ? (
              <div className="p-4"><ErrorNote error={meas.error} /></div>
            ) : (meas.data ?? []).length === 0 ? (
              <Empty title="No measurements logged yet">Track waist, chest, arms, thighs, and body fat percentage over time.</Empty>
            ) : (
              (() => {
                const rows = meas.data ?? [];
                const cols = MEASURE_FIELDS.filter(([k]) => rows.some((r) => r[k] !== null && r[k] !== undefined));
                const showNotes = rows.some((r) => !!r.notes);
                return (
                  <table className="ledger">
                    <thead>
                      <tr>
                        <th>Date</th>
                        {cols.map(([k, label, unit]) => (
                          <th key={k} className="num">{label} ({unit})</th>
                        ))}
                        {showNotes ? <th>Notes</th> : null}
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((m) => (
                        <tr key={m.id}>
                          <td className="whitespace-nowrap font-semibold">{fmtDayYear(m.measuredAt)}</td>
                          {cols.map(([k]) => (
                            <td key={k} className="num">{m[k] != null ? String(m[k]) : '—'}</td>
                          ))}
                          {showNotes ? <td className="max-w-[14rem] truncate text-xs text-ink-2">{m.notes ?? '—'}</td> : null}
                          <td className="num">
                            <button type="button" onClick={() => setConfirmDelete({ kind: 'meas', id: m.id })} className="btn btn-text text-xs text-red">Delete</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()
            )}
          </div>
        </section>

        {/* Pain & Discomfort Reports */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="section-title">Pain &amp; Discomfort Log</h2>
            <button type="button" onClick={() => setAddPain(true)} className="btn btn-quiet btn-sm">+ Report Discomfort</button>
          </div>
          {painQ.isLoading ? (
            <div className="panel"><LoadingRows rows={2} /></div>
          ) : painQ.isError ? (
            <ErrorNote error={painQ.error} />
          ) : (painQ.data?.items ?? []).length === 0 ? (
            <div className="panel"><Empty title="No discomfort reports">Report joint pain, unusual fatigue, or movement discomfort anytime for your coach.</Empty></div>
          ) : (
            <div className="space-y-3">
              {(painQ.data?.items ?? []).map((r) => (
                <div key={r.id} className="panel p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <PainReportBadge report={r} />
                    {r.status === 'ACTIVE' ? (
                      <button
                        type="button"
                        disabled={resolvePainMut.isPending}
                        onClick={() => resolvePainMut.mutate(r.id)}
                        className="btn btn-quiet btn-sm"
                      >
                        Mark Resolved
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
                    <div className="mt-2.5 rounded-[var(--radius-control)] border border-rule bg-blue-tint/40 px-3 py-2 text-xs text-ink">
                      <span className="font-bold">Coach response:</span> {r.coachResponse}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Progress Photos */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="section-title">Progress Photos</h2>
            <button type="button" onClick={() => setAddPhoto(true)} className="btn btn-quiet btn-sm">+ Upload Photo</button>
          </div>
          {photos.isLoading ? (
            <div className="panel"><LoadingRows rows={3} /></div>
          ) : photos.isError ? (
            <ErrorNote error={photos.error} />
          ) : (photos.data ?? []).length === 0 ? (
            <div className="panel"><Empty title="No progress photos yet">Upload private front, side, or back check-in photos for your coach.</Empty></div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {(photos.data ?? []).map((p) => (
                <div key={p.id} className="panel overflow-hidden">
                  {p.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.url} alt={`${p.pose} progress`} className="aspect-[3/4] w-full object-cover" />
                  ) : (
                    <div className="flex aspect-[3/4] items-center justify-center bg-paper text-xs text-ink-3">Unavailable</div>
                  )}
                  <div className="flex items-center justify-between gap-2 p-3">
                    <div>
                      <Chip tone="blue">{titleCase(p.pose)}</Chip>
                      <p className="mt-1 text-xs font-semibold text-ink-2">{fmtDayYear(p.takenAt)}</p>
                    </div>
                    <button type="button" onClick={() => setConfirmDelete({ kind: 'photo', id: p.id })} className="btn btn-text text-xs text-red">
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <MeasurementModal open={addMeas} onClose={() => setAddMeas(false)} rows={meas.data ?? []} />
      <UploadPhotoModal open={addPhoto} onClose={() => setAddPhoto(false)} />
      <PainReportSheet open={addPain} onClose={() => setAddPain(false)} />
      <ConfirmSheet
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title={confirmDelete?.kind === 'photo' ? 'Delete progress photo?' : 'Delete measurement entry?'}
        confirmLabel="Delete"
        danger
        busy={delMeas.isPending || delPhoto.isPending}
        onConfirm={() => {
          if (!confirmDelete) return;
          if (confirmDelete.kind === 'meas') {
            delMeas.mutate(confirmDelete.id, { onSettled: () => setConfirmDelete(null) });
          } else {
            delPhoto.mutate(confirmDelete.id, { onSettled: () => setConfirmDelete(null) });
          }
        }}
        body="This action permanently removes this record."
      />
    </>
  );
}
