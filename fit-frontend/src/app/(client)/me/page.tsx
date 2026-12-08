'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useToast } from '@/components/toast';
import { Chip, ErrorNote, LoadingRows, PageHeader, Plate, type Tone } from '@/components/ui';
import { get, put } from '@/lib/api';
import { addDaysISO, fmtDay, fmtLongDay, ordinal, todayISO } from '@/lib/format';
import { useMe } from '@/lib/hooks';
import type { ClientWeightTrend, DailyLog, DueCheckin, ScheduleEntry, TodayWorkout } from '@/lib/types';

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function computeStreak(entries: ScheduleEntry[], today: string): number {
  const sorted = [...entries].filter((e) => e.date <= today).sort((a, b) => b.date.localeCompare(a.date));
  let streak = 0;
  for (const e of sorted) {
    if (!e.isTrainingDay) {
      if (e.session?.status === 'COMPLETED') streak++;
      continue;
    }
    if (e.session?.status === 'COMPLETED') {
      streak++;
      continue;
    }
    // Today hasn't been done yet — don't break streak from yesterday.
    if (e.date === today && !e.session) continue;
    break;
  }
  return streak;
}

function dayBadge(e: ScheduleEntry, today: string): { label: string; tone: Tone } {
  if (e.session?.status === 'COMPLETED') return { label: 'Done', tone: 'green' };
  if (e.session?.status === 'SKIPPED') return { label: 'Skipped', tone: 'yellow' };
  if (e.date === today && e.isTrainingDay) return { label: 'Today', tone: 'blue' };
  if (!e.isTrainingDay) return { label: 'Rest', tone: 'none' };
  if (e.date < today) return { label: 'Missed', tone: 'red' };
  return { label: 'Planned', tone: 'none' };
}

export default function ClientHomePage() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const today = todayISO();
  const firstName = me.data?.fullName?.split(' ')[0] ?? 'Athlete';

  const schedFrom = addDaysISO(today, -20);
  const schedTo = addDaysISO(today, 6);

  const workout = useQuery({ queryKey: ['me-today'], queryFn: () => get<TodayWorkout>('me/workouts/today') });
  const schedule = useQuery({
    queryKey: ['me-schedule', schedFrom, schedTo],
    queryFn: () => get<ScheduleEntry[]>('me/schedule', { from: schedFrom, to: schedTo }),
  });
  const logs = useQuery({
    queryKey: ['me-daily-logs', today],
    queryFn: () => get<DailyLog[]>('me/daily-logs', { from: addDaysISO(today, -6), to: today }),
  });
  const weeklyLogQ = useQuery({
    queryKey: ['me-weekly-log'],
    queryFn: () => get<{ weekStart: string; weekEnd: string; log: DailyLog | null }>('me/weekly-log'),
  });
  const due = useQuery({ queryKey: ['me-checkins-due'], queryFn: () => get<DueCheckin[]>('me/checkins/due') });
  const weight = useQuery({
    queryKey: ['me-weight-trend', 90],
    queryFn: () => get<ClientWeightTrend>('me/progress/weight', { from: addDaysISO(today, -90), to: today }),
  });

  const { weekStart, weekEnd } = useMemo(() => {
    if (weeklyLogQ.data?.weekStart && weeklyLogQ.data?.weekEnd) {
      return { weekStart: weeklyLogQ.data.weekStart, weekEnd: weeklyLogQ.data.weekEnd };
    }
    const d = new Date(`${today}T00:00:00`);
    const day = d.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const start = addDaysISO(today, diffToMon);
    return { weekStart: start, weekEnd: addDaysISO(start, 6) };
  }, [today, weeklyLogQ.data]);

  const weeklyLog = weeklyLogQ.data?.log ?? null;
  const todayLog = useMemo(() => (logs.data ?? []).find((l) => l.logDate.slice(0, 10) === today) ?? null, [logs.data, today]);
  const [waterGoal] = useState(3.0);

  // Weekly log quick form state
  const [weightKg, setWeightKg] = useState('');
  const [steps, setSteps] = useState('');
  const [sleepHours, setSleepHours] = useState('');
  const [activeMinutes, setActiveMinutes] = useState('');
  const [energy, setEnergy] = useState<number | null>(null);
  const [mood, setMood] = useState<number | null>(null);
  const [soreness, setSoreness] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const src = weeklyLog;
    setWeightKg(src?.weightKg != null ? String(src.weightKg) : '');
    setSteps(src?.steps != null ? String(src.steps) : '');
    setSleepHours(src?.sleepHours != null ? String(src.sleepHours) : '');
    setActiveMinutes(src?.activeMinutes != null ? String(src.activeMinutes) : '');
    setEnergy(src?.energyLevel ?? null);
    setMood(src?.moodLevel ?? null);
    setSoreness(src?.sorenessLevel ?? null);
    setNotes(src?.notes ?? '');
  }, [weeklyLog]);

  const waterMut = useMutation({
    mutationFn: (nextLiters: number) => put<DailyLog>('me/daily-logs', { logDate: today, waterLiters: nextLiters }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['me-daily-logs'] });
    },
    onError: toast.error,
  });

  const saveLogMut = useMutation({
    mutationFn: () =>
      put<{ weekStart: string; weekEnd: string; log: DailyLog }>('me/weekly-log', {
        weightKg: weightKg.trim() !== '' ? Number(weightKg) : null,
        steps: steps.trim() !== '' ? Number(steps) : null,
        sleepHours: sleepHours.trim() !== '' ? Number(sleepHours) : null,
        activeMinutes: activeMinutes.trim() !== '' ? Math.round(Number(activeMinutes)) : null,
        energyLevel: energy,
        moodLevel: mood,
        sorenessLevel: soreness,
        notes: notes.trim() !== '' ? notes.trim() : null,
      }),
    onSuccess: () => {
      toast.ok('Weekly log saved');
      qc.invalidateQueries({ queryKey: ['me-weekly-log'] });
      qc.invalidateQueries({ queryKey: ['me-daily-logs'] });
      qc.invalidateQueries({ queryKey: ['me-weight-trend'] });
      qc.invalidateQueries({ queryKey: ['me-metrics'] });
      qc.invalidateQueries({ queryKey: ['me-sessions-progress'] });
    },
    onError: toast.error,
  });

  const waterLiters = todayLog?.waterLiters ?? 0;
  const waterPct = Math.min(100, Math.round((waterLiters / waterGoal) * 100));
  const bumpWater = (delta: number) => {
    const next = Math.max(0, Math.min(20, Math.round((waterLiters + delta) * 100) / 100));
    waterMut.mutate(next);
  };

  const streak = useMemo(() => computeStreak(schedule.data ?? [], today), [schedule.data, today]);
  const weekStrip = useMemo(() => (schedule.data ?? []).filter((e) => e.date >= addDaysISO(today, -3) && e.date <= addDaysISO(today, 3)), [schedule.data, today]);
  const weekStats = useMemo(() => {
    let completed = 0;
    let skipped = 0;
    let plannedWorkouts = 0;
    for (const e of weekStrip) {
      if (e.session?.status === 'COMPLETED') completed++;
      else if (e.session?.status === 'SKIPPED') skipped++;
      if ((e.programDay && !e.programDay.isRestDay) || e.session?.status === 'COMPLETED') {
        plannedWorkouts++;
      }
    }
    const remaining = Math.max(0, plannedWorkouts - completed - skipped);
    const pct = plannedWorkouts > 0 ? Math.min(100, Math.round((completed / plannedWorkouts) * 100)) : 0;
    return { completed, skipped, plannedWorkouts, remaining, pct };
  }, [weekStrip]);
  const pendingDue = (due.data ?? []).filter((d) => !d.submission);

  const w = workout.data;
  const latestWeight = weight.data?.points.at(-1)?.weightKg ?? null;

  function submitDailyLog(e: FormEvent) {
    e.preventDefault();
    saveLogMut.mutate();
  }

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${firstName}`}
        note={<span className="font-semibold text-ink">{fmtLongDay(today)}</span>}
        actions={
          <>
            <Link href="/me/checkins" className="btn btn-quiet">Check-ins{pendingDue.length > 0 ? ` (${pendingDue.length})` : ''}</Link>
            <Link href="/me/workouts" className="btn btn-primary">Open Workouts →</Link>
          </>
        }
      />

      {/* Top Metrics */}
      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-3">Streak</span>
            <Plate tone={streak > 0 ? 'green' : 'none'} className="!h-3.5" />
          </div>
          <p className="mt-3 text-3xl font-bold text-ink">
            {streak} <span className="text-xs font-semibold text-ink-2">{streak === 1 ? 'day' : 'days'}</span>
          </p>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-3">Today&apos;s session</span>
            <Plate tone={w?.session?.status === 'COMPLETED' ? 'green' : w?.programDay && !w.programDay.isRestDay ? 'blue' : 'none'} className="!h-3.5" />
          </div>
          <p className="mt-3 text-xl font-bold leading-tight text-ink">
            {workout.isLoading ? 'Loading…' : w?.session?.status === 'COMPLETED' ? 'Completed' : w?.session?.status === 'SKIPPED' ? 'Skipped' : w?.programDay?.isRestDay ? 'Rest day' : w?.programDay ? w.programDay.name : 'No program'}
          </p>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-3">Water today</span>
            <Plate tone={waterPct >= 100 ? 'green' : 'blue'} className="!h-3.5" />
          </div>
          <p className="mt-3 text-3xl font-bold text-ink">
            {waterLiters.toFixed(1)} <span className="text-xs font-semibold text-ink-2">/ {waterGoal.toFixed(1)} L</span>
          </p>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-3">Latest weight</span>
            <Plate tone={latestWeight != null ? 'green' : 'none'} className="!h-3.5" />
          </div>
          <p className="mt-3 text-3xl font-bold text-ink">
            {latestWeight != null ? latestWeight : '—'} <span className="text-xs font-semibold text-ink-2">{latestWeight != null ? 'kg' : 'Not logged'}</span>
          </p>
        </div>
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-8">
          {/* Today's Workout Card */}
          <section aria-labelledby="today-workout">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="today-workout" className="section-title">Today&apos;s Workout</h2>
              {w?.assignment ? <span className="text-xs font-semibold text-ink-2">{w.assignment.programName}</span> : null}
            </div>

            {workout.isLoading ? (
              <div className="panel"><LoadingRows rows={4} /></div>
            ) : workout.isError ? (
              <ErrorNote error={workout.error} retry={() => workout.refetch()} />
            ) : w?.programDay && !w.programDay.isRestDay ? (
              <div className="panel overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule bg-paper/70 px-5 py-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="chip chip-blue">Day {w.programDay.dayNumber}</span>
                      {w.session?.status === 'COMPLETED' ? <Chip tone="green">Completed</Chip> : w.session?.status === 'IN_PROGRESS' ? <Chip tone="yellow">In Progress</Chip> : null}
                    </div>
                    <h3 className="mt-2 text-xl font-bold text-ink">{w.programDay.name}</h3>
                    {w.programDay.notes ? <p className="mt-1 text-sm text-ink-2">{w.programDay.notes}</p> : null}
                  </div>
                  <Link href="/me/workouts" className="btn btn-primary">
                    {w.session?.status === 'COMPLETED' ? 'Review Workout →' : w.session?.status === 'IN_PROGRESS' ? 'Resume Workout →' : 'Start Workout →'}
                  </Link>
                </div>

                <ul className="divide-y divide-rule">
                  {w.programDay.exercises.map((ex, idx) => (
                    <li key={ex.id ?? `${ex.exerciseId}-${idx}`} className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">{ex.exercise.name}</p>
                        <p className="text-xs text-ink-3">
                          {ex.targetSets} sets × {ex.targetReps}
                          {ex.targetWeightKg != null ? ` · ${ex.targetWeightKg} kg` : ''}
                          {ex.restSeconds != null ? ` · ${ex.restSeconds}s rest` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {ex.exercise.youtubeVideoId ? <span className="chip chip-grey">Video</span> : null}
                        {ex.exercise.attachmentName ? <span className="chip chip-blue">Guide</span> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="panel p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <Chip tone="grey">{w?.programDay?.isRestDay ? 'Rest Day' : 'No Session Scheduled'}</Chip>
                    <h3 className="mt-2 text-lg font-bold text-ink">
                      {w?.programDay?.isRestDay ? w.programDay.name : 'Take a recovery day or log a free session'}
                    </h3>
                    <p className="mt-1 text-sm text-ink-2">
                      {w?.programDay?.notes || 'Recovery matters. You can still log a custom workout or view your full split.'}
                    </p>
                  </div>
                  <Link href="/me/workouts" className="btn btn-quiet">View Workouts →</Link>
                </div>
              </div>
            )}
          </section>

          {/* 7-Day Schedule Strip + Visual Weekly Progress Indicator */}
          <section aria-labelledby="week-strip">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="week-strip" className="section-title">Your Week</h2>
              <Link href="/me/workouts" className="btn btn-text text-xs">Full schedule →</Link>
            </div>
            <div className="panel overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule bg-surface-2/40 px-4 py-3.5">
                <div className="flex items-center gap-3.5">
                  {/* Circular SVG progress ring */}
                  <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
                    <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
                      <circle
                        cx="22"
                        cy="22"
                        r="18"
                        fill="none"
                        stroke="var(--color-rule-strong)"
                        strokeWidth="4"
                      />
                      <circle
                        cx="22"
                        cy="22"
                        r="18"
                        fill="none"
                        stroke={weekStats.pct >= 100 ? 'var(--color-green)' : 'var(--color-blue)'}
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray={113.1}
                        strokeDashoffset={113.1 - (113.1 * weekStats.pct) / 100}
                      />
                    </svg>
                    <span className="absolute text-[0.68rem] font-extrabold text-ink">{weekStats.pct}%</span>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-ink">1-Week Workout Progress</p>
                    <p className="muted text-xs">
                      {weekStats.plannedWorkouts > 0
                        ? `${weekStats.completed} of ${weekStats.plannedWorkouts} workouts completed`
                        : `${weekStats.completed} workouts completed this week`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[0.72rem] font-semibold">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-surface px-2.5 py-1 text-ink-2">
                    <span className="h-2 w-2 rounded-full bg-green" />
                    {weekStats.completed} Done
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-surface px-2.5 py-1 text-ink-2">
                    <span className="h-2 w-2 rounded-full bg-blue" />
                    {weekStats.remaining} Planned
                  </span>
                  {weekStats.skipped > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-surface px-2.5 py-1 text-red">
                      <span className="h-2 w-2 rounded-full bg-red" />
                      {weekStats.skipped} Skipped
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-2 divide-y divide-rule sm:grid-cols-7 sm:divide-x sm:divide-y-0">
                {weekStrip.map((entry) => {
                  const badge = dayBadge(entry, today);
                  const isToday = entry.date === today;
                  const isDone = entry.session?.status === 'COMPLETED';
                  const isSkipped = entry.session?.status === 'SKIPPED';
                  const isWorkout = Boolean(entry.programDay && !entry.programDay.isRestDay);
                  const barClass = isDone
                    ? 'bg-green'
                    : isSkipped
                      ? 'bg-red/80'
                      : isToday && isWorkout
                        ? 'bg-blue'
                        : isWorkout
                          ? 'bg-blue/35'
                          : isToday
                            ? 'bg-blue/25'
                            : 'bg-rule-strong';
                  return (
                    <Link
                      key={entry.date}
                      href="/me/workouts"
                      className={clsx('block p-3.5 text-center transition-colors hover:bg-surface-2/60', isToday && 'bg-blue-tint/50')}
                    >
                      <p className={clsx('text-xs font-bold uppercase', isToday ? 'text-blue-deep' : 'text-ink-3')}>
                        {fmtDay(entry.date)}
                      </p>
                      <div className="my-2.5 px-1">
                        <div className={clsx('h-2 w-full rounded-full transition-colors', barClass)} />
                      </div>
                      <p className="truncate text-xs font-semibold text-ink">
                        {entry.programDay ? entry.programDay.name : 'Off'}
                      </p>
                      <p className={clsx('mt-0.5 text-[0.72rem] font-medium', isDone ? 'text-green' : isSkipped ? 'text-red' : 'text-ink-3')}>
                        {isDone ? '✓ Done' : badge.label}
                      </p>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Weekly Activity Log Form */}
          <section aria-labelledby="weekly-log">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 id="weekly-log" className="section-title">Weekly Log</h2>
                <span className="rounded-full border border-rule bg-surface-2/60 px-2.5 py-0.5 text-xs font-semibold text-ink-2">
                  {fmtDay(weekStart)} – {fmtDay(weekEnd)}
                </span>
              </div>
              {weeklyLog ? (
                <span className="rounded-full bg-green-tint px-2.5 py-0.5 text-xs font-semibold text-green">
                  ✓ Logged this week
                </span>
              ) : (
                <span className="text-xs font-medium text-ink-3">Synced straight to your coach</span>
              )}
            </div>
            <form onSubmit={submitDailyLog} className="panel space-y-5 p-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block">
                  <span className="label mb-1 block">Weight (kg)</span>
                  <input className="input" inputMode="decimal" placeholder="e.g. 74.5" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
                </label>
                <label className="block">
                  <span className="label mb-1 block">Avg. daily steps</span>
                  <input className="input" inputMode="numeric" placeholder="e.g. 8500" value={steps} onChange={(e) => setSteps(e.target.value)} />
                </label>
                <label className="block">
                  <span className="label mb-1 block">Avg. sleep (hours)</span>
                  <input className="input" inputMode="decimal" placeholder="e.g. 7.5" value={sleepHours} onChange={(e) => setSleepHours(e.target.value)} />
                </label>
                <label className="block">
                  <span className="label mb-1 block">Weekly active minutes</span>
                  <input className="input" inputMode="numeric" placeholder="e.g. 180" value={activeMinutes} onChange={(e) => setActiveMinutes(e.target.value)} />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                {([
                  ['Energy this week (1–5)', energy, setEnergy],
                  ['Mood this week (1–5)', mood, setMood],
                  ['Soreness this week (1–5)', soreness, setSoreness],
                ] as const).map(([label, val, setter]) => (
                  <div key={label}>
                    <span className="label mb-1.5 block">{label}</span>
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setter(val === n ? null : n)}
                          className={clsx(
                            'flex-1 rounded-[var(--radius-control)] border py-1.5 text-xs font-bold',
                            val === n ? 'border-blue bg-blue text-white' : 'border-rule-strong bg-surface text-ink-2 hover:bg-paper',
                          )}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <label className="block">
                <span className="label mb-1 block">Weekly notes</span>
                <input className="input" placeholder="How did your workouts, energy, sleep or recovery feel this week?" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
                <span className="faint text-xs">
                  {weeklyLog ? `Last updated ${fmtDay(weeklyLog.logDate.slice(0, 10))}` : 'Log once a week — update anytime.'}
                </span>
                <button type="submit" className="btn btn-primary" disabled={saveLogMut.isPending}>
                  {saveLogMut.isPending ? 'Saving…' : weeklyLog ? 'Update Weekly Log' : 'Save Weekly Log'}
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Right Column: Water Tracker + Due Check-ins + Weight Goal */}
        <div className="space-y-6">
          {/* Interactive Water Tracker */}
          <div className="rounded-[var(--radius-panel)] bg-[#111214] p-5 text-white shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-neutral-300">
              <span>Hydration Tracker</span>
              <span>Goal: {waterGoal.toFixed(1)} L</span>
            </div>
            <p className="mt-2 text-3xl font-extrabold">
              {waterLiters.toFixed(2).replace(/\.00$/, '.0')} <span className="text-sm font-medium text-neutral-300">Liters</span>
            </p>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-blue transition-all duration-300" style={{ width: `${waterPct}%` }} />
            </div>
            <p className="mt-2 text-xs text-neutral-300">{waterPct}% of daily target</p>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={waterMut.isPending || waterLiters <= 0}
                onClick={() => bumpWater(-0.5)}
                className="rounded-[var(--radius-control)] border border-white/20 bg-white/10 py-2 text-xs font-bold hover:bg-white/20 disabled:opacity-40"
              >
                −0.5 L
              </button>
              <button
                type="button"
                disabled={waterMut.isPending}
                onClick={() => bumpWater(0.25)}
                className="rounded-[var(--radius-control)] border border-white/20 bg-white/10 py-2 text-xs font-bold hover:bg-white/20 disabled:opacity-40"
              >
                +0.25 L
              </button>
              <button
                type="button"
                disabled={waterMut.isPending}
                onClick={() => bumpWater(0.5)}
                className="rounded-[var(--radius-control)] bg-blue py-2 text-xs font-bold text-white hover:bg-blue-deep disabled:opacity-40"
              >
                +0.5 L
              </button>
            </div>
          </div>

          {/* Due Check-ins */}
          <div className="panel p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="section-title">Due Check-ins</h2>
              {pendingDue.length > 0 ? <Chip tone="yellow">{pendingDue.length} due</Chip> : <Chip tone="green">Done</Chip>}
            </div>
            {due.isLoading ? (
              <LoadingRows rows={2} />
            ) : (due.data ?? []).length === 0 ? (
              <p className="text-sm text-ink-2">No check-ins due right now.</p>
            ) : (
              <ul className="space-y-2.5">
                {(due.data ?? []).map((item) => (
                  <li key={item.template.id} className="rounded-[var(--radius-control)] border border-rule bg-paper p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-ink">{item.template.name}</p>
                        <p className="text-xs text-ink-3">
                          {item.template.dueDayOfMonth ? `Monthly · Due ${ordinal(item.template.dueDayOfMonth)}` : 'Monthly'} · For {fmtDay(item.forDate)} · {item.template.questions.length} questions
                        </p>
                      </div>
                      {item.submission ? <Chip tone="green">Submitted</Chip> : <Chip tone="yellow">Due</Chip>}
                    </div>
                    <div className="mt-3">
                      <Link href={`/me/checkins?template=${item.template.id}`} className={clsx('btn btn-sm w-full', item.submission ? 'btn-quiet' : 'btn-primary')}>
                        {item.submission ? 'View / Edit Submission' : 'Fill Check-in →'}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Weight Goal Card */}
          <div className="panel p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="section-title">Weight Target</h2>
              <Link href="/me/progress" className="btn btn-text text-xs">Charts →</Link>
            </div>
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-[var(--radius-control)] bg-paper p-2.5">
                <dt className="text-[0.7rem] font-semibold uppercase text-ink-3">Start</dt>
                <dd className="mt-0.5 text-sm font-bold text-ink">{weight.data?.startingWeightKg ?? '—'} kg</dd>
              </div>
              <div className="rounded-[var(--radius-control)] bg-paper p-2.5">
                <dt className="text-[0.7rem] font-semibold uppercase text-ink-3">Current</dt>
                <dd className="mt-0.5 text-sm font-bold text-blue">{latestWeight ?? '—'} kg</dd>
              </div>
              <div className="rounded-[var(--radius-control)] bg-paper p-2.5">
                <dt className="text-[0.7rem] font-semibold uppercase text-ink-3">Goal</dt>
                <dd className="mt-0.5 text-sm font-bold text-green">{weight.data?.goalWeightKg ?? '—'} kg</dd>
              </div>
            </dl>
            {weight.data?.goalProgressPct != null ? (
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between text-xs font-semibold">
                  <span className="text-ink-2">{weight.data.goalProgressPct}% to goal</span>
                  {weight.data.remainingKg != null ? <span className="text-blue">{weight.data.remainingKg} kg to go</span> : null}
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-paper">
                  <div className="h-full rounded-full bg-green" style={{ width: `${weight.data.goalProgressPct}%` }} />
                </div>
              </div>
            ) : weight.data?.remainingKg != null ? (
              <p className="mt-3 text-center text-xs font-semibold text-blue">{weight.data.remainingKg} kg to goal</p>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-semibold text-ink-2">
              {weight.data?.totalChangeKg != null ? (
                <span>Total: <strong className="text-ink">{weight.data.totalChangeKg > 0 ? `+${weight.data.totalChangeKg}` : weight.data.totalChangeKg} kg</strong></span>
              ) : weight.data?.changeKg != null ? (
                <span>90-day: <strong className="text-ink">{weight.data.changeKg > 0 ? `+${weight.data.changeKg}` : weight.data.changeKg} kg</strong></span>
              ) : null}
              {weight.data?.targetDate ? <span>Target: <strong className="text-ink">{fmtDay(weight.data.targetDate)}</strong></span> : null}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
