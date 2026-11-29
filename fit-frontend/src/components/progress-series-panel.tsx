'use client';

import clsx from 'clsx';
import { useMemo, useState } from 'react';
import { LineChart, type Point } from '@/components/chart';
import type { DailyLog, Measurement } from '@/lib/types';

type SeriesKey =
  | 'waistCm'
  | 'bodyFatPct'
  | 'chestCm'
  | 'hipsCm'
  | 'armsCm'
  | 'sleepHours'
  | 'sorenessLevel'
  | 'energyLevel'
  | 'moodLevel'
  | 'steps'
  | 'activeMinutes'
  | 'weeklyVolume';

interface SeriesDef {
  key: SeriesKey;
  label: string;
  unit?: string;
  points: Point[];
}

function weekStartISO(isoDate: string): string {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diff = (day + 6) % 7;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

export interface VolumeSessionInput {
  scheduledDate: string;
  status: string;
  sets: {
    weightKg: number | null;
    reps: number | null;
    isWarmup: boolean;
    completed: boolean;
  }[];
}

export function computeWeeklyVolumePoints(sessions?: VolumeSessionInput[]): Point[] {
  const volByWeek = new Map<string, number>();
  for (const s of sessions ?? []) {
    if (s.status !== 'COMPLETED') continue;
    const wk = weekStartISO(s.scheduledDate);
    let vol = 0;
    for (const st of s.sets) {
      if (st.isWarmup || !st.completed) continue;
      if (st.weightKg == null || st.reps == null) continue;
      const w = Number(st.weightKg);
      const r = Number(st.reps);
      if (Number.isFinite(w) && Number.isFinite(r) && w > 0 && r > 0) {
        vol += w * r;
      }
    }
    if (vol > 0) {
      volByWeek.set(wk, (volByWeek.get(wk) ?? 0) + vol);
    }
  }
  return [...volByWeek.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value: Math.round(value) }))
    .filter((p) => p.value > 0);
}

export function ProgressSeriesPanel({
  measurements,
  logs,
  sessions,
}: {
  measurements: Measurement[];
  logs: DailyLog[];
  sessions?: VolumeSessionInput[];
}) {
  const series = useMemo<SeriesDef[]>(() => {
    const sortedMeas = [...measurements].sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
    const sortedLogs = [...logs].sort((a, b) => a.logDate.localeCompare(b.logDate));

    const measPts = (pick: (m: Measurement) => number | null): Point[] =>
      sortedMeas
        .map((m) => ({ date: m.measuredAt.slice(0, 10), value: pick(m) }))
        .filter((p): p is Point => p.value !== null && Number.isFinite(p.value));

    const logPts = (pick: (l: DailyLog) => number | null): Point[] =>
      sortedLogs
        .map((l) => ({ date: l.logDate.slice(0, 10), value: pick(l) }))
        .filter((p): p is Point => p.value !== null && Number.isFinite(p.value));

    const volumePts = computeWeeklyVolumePoints(sessions);

    const defs: SeriesDef[] = [
      { key: 'waistCm', label: 'Waist', unit: 'cm', points: measPts((m) => (m.waistCm != null ? Number(m.waistCm) : null)) },
      { key: 'bodyFatPct', label: 'Body fat', unit: '%', points: measPts((m) => (m.bodyFatPct != null ? Number(m.bodyFatPct) : null)) },
      { key: 'chestCm', label: 'Chest', unit: 'cm', points: measPts((m) => (m.chestCm != null ? Number(m.chestCm) : null)) },
      { key: 'hipsCm', label: 'Hips', unit: 'cm', points: measPts((m) => (m.hipsCm != null ? Number(m.hipsCm) : null)) },
      {
        key: 'armsCm',
        label: 'Arms',
        unit: 'cm',
        points: measPts((m) => {
          const vals = [m.leftArmCm, m.rightArmCm].filter((v): v is number => v != null).map(Number);
          return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
        }),
      },
      { key: 'sleepHours', label: 'Sleep', unit: 'h', points: logPts((l) => (l.sleepHours != null ? Number(l.sleepHours) : null)) },
      { key: 'sorenessLevel', label: 'Soreness', unit: '/5', points: logPts((l) => l.sorenessLevel) },
      { key: 'energyLevel', label: 'Energy', unit: '/5', points: logPts((l) => l.energyLevel) },
      { key: 'moodLevel', label: 'Mood', unit: '/5', points: logPts((l) => l.moodLevel) },
      { key: 'steps', label: 'Steps', points: logPts((l) => l.steps) },
      { key: 'activeMinutes', label: 'Active min', unit: 'min', points: logPts((l) => l.activeMinutes) },
      { key: 'weeklyVolume', label: 'Weekly volume', unit: 'kg', points: volumePts },
    ];

    return defs.filter((d) => d.points.length > 0);
  }, [measurements, logs, sessions]);

  const [selected, setSelected] = useState<SeriesKey>('waistCm');
  const active = series.find((s) => s.key === selected) ?? series[0] ?? null;

  if (series.length === 0) return null;

  const first = active.points[0]?.value;
  const last = active.points[active.points.length - 1]?.value;
  const delta = active.points.length >= 2 ? Math.round((last - first) * 10) / 10 : null;

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="section-title">Measurement, Wellbeing &amp; Volume Trends</h2>
          {active ? (
            <p className="text-xs font-semibold text-ink-2">
              Latest {active.label}: <strong className="text-ink">{last}{active.unit ? ` ${active.unit}` : ''}</strong>
              {delta !== null ? ` · Change: ${delta > 0 ? `+${delta}` : delta}${active.unit ? ` ${active.unit}` : ''}` : ''}
            </p>
          ) : null}
        </div>
      </div>

      <div className="panel p-5">
        <div className="mb-4 flex flex-wrap gap-1.5">
          {series.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSelected(s.key)}
              className={clsx(
                'btn btn-sm',
                active?.key === s.key ? 'btn-primary' : 'btn-quiet',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>

        <LineChart
          height={180}
          points={active.points}
          unit={active.unit}
          emptyText="No readings yet for this metric"
        />
      </div>
    </section>
  );
}
