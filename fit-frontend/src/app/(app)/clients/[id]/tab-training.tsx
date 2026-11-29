'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AssignSheet } from '@/components/assign-sheet';
import { ExerciseHistorySheet } from '@/components/exercise-history-sheet';
import { useToast } from '@/components/toast';
import { Chip, Empty, ErrorNote, LoadingRows } from '@/components/ui';
import { VideoDialog, VideoThumb } from '@/components/video';
import { get } from '@/lib/api';
import { openExerciseFile } from '@/lib/exercise-files';
import { addDaysISO, dur, fmtDay, fmtDayYear, titleCase, todayISO, WEEKDAYS } from '@/lib/format';
import type { ClientOverview, DayExercise, ProgramDay, SessionRow } from '@/lib/types';
import { Lifts, MuscleBalance } from '../../tracker/panels';
import type { Tracker } from '../../tracker/types';

interface ScheduleEntry {
  date: string;
  isTrainingDay: boolean;
  programDay: { id: string; dayNumber: number; name: string; isRestDay: boolean; exerciseCount: number } | null;
  session: { id: string; status: 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED'; completedAt: string | null } | null;
}

const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Monday of the week containing [iso] (YYYY-MM-DD). */
function mondayOf(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return addDaysISO(iso, -((d.getDay() + 6) % 7));
}

function restText(sec: number | null) {
  if (!sec) return null;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m} min${s ? ` ${s} sec` : ''}` : `${s} sec`;
}

/** Sets per main muscle for one day, for the "Total sets" chips. */
function volume(day: ProgramDay) {
  const m = new Map<string, number>();
  for (const e of day.exercises) m.set(e.exercise.muscleGroup, (m.get(e.exercise.muscleGroup) ?? 0) + Number(e.targetSets));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function ExerciseRow({ e, letter, onPlay, onHistory }: { e: DayExercise; letter: string; onPlay: (v: { id: string; title: string }) => void; onHistory: (exerciseId: string) => void }) {
  const toast = useToast();
  const rest = restText(e.restSeconds === null ? null : Number(e.restSeconds));
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[var(--radius-control)] border border-rule px-4 py-3">
      <span className="w-5 text-center font-bold text-ink-2">{letter}</span>
      {e.exercise.youtubeVideoId ? (
        <VideoThumb videoId={e.exercise.youtubeVideoId} thumbnailUrl={e.exercise.thumbnailUrl} title={e.exercise.name} onPlay={() => onPlay({ id: e.exercise.youtubeVideoId!, title: e.exercise.name })} className="h-11 w-[4.5rem]" />
      ) : e.exercise.attachmentName ? (
        <button type="button" onClick={() => openExerciseFile(e.exerciseId).catch((err) => toast.error(err))} aria-label={`Open ${e.exercise.attachmentName}`}
          className={clsx('flex h-11 w-[4.5rem] items-center justify-center rounded-[6px] text-[0.72rem] font-bold text-white', e.exercise.attachmentMime === 'application/pdf' ? 'bg-red' : 'bg-green')}>
          {e.exercise.attachmentMime === 'application/pdf' ? 'PDF' : 'XLS'}
        </button>
      ) : (
        <span aria-hidden className="h-11 w-[4.5rem] rounded-[6px] bg-[#eceee9]" />
      )}
      <span className="min-w-[10rem] flex-1">
        <span className="block font-semibold">{e.exercise.name}</span>
        <span className="faint text-[0.8rem]">{titleCase(e.exercise.muscleGroup)}</span>
      </span>
      <span className="text-sm"><span className="faint">Sets</span> <strong>{e.targetSets}</strong></span>
      <span className="text-sm"><span className="faint">Reps</span> <strong>{e.targetReps}</strong></span>
      {e.targetWeightKg ? <span className="text-sm"><span className="faint">Weight</span> <strong>{Number(e.targetWeightKg)} kg</strong></span> : null}
      {e.targetRpe ? <span className="text-sm"><span className="faint">RPE</span> <strong>{Number(e.targetRpe)}</strong></span> : null}
      {rest ? <span className="text-sm"><span className="faint">Rest</span> <strong>{rest}</strong></span> : null}
      {e.tempo ? <span className="text-sm"><span className="faint">Tempo</span> <strong>{e.tempo}</strong></span> : null}
      <button type="button" onClick={() => onHistory(e.exerciseId)} className="btn btn-quiet btn-sm">History</button>
      {e.notes ? <span className="basis-full pl-[6.9rem] text-sm"><span className="faint">Notes</span> {e.notes}</span> : null}
    </li>
  );
}

/** The plan laid out on the calendar week: one tab per weekday, showing exactly what is scheduled that day. */
function WeekPlan({ clientId, days, onHistory }: { clientId: string; days: ProgramDay[]; onHistory: (exerciseId: string) => void }) {
  const today = todayISO();
  const [monday, setMonday] = useState(mondayOf(today));
  const [selected, setSelected] = useState(today);
  const [video, setVideo] = useState<{ id: string; title: string } | null>(null);
  const sunday = addDaysISO(monday, 6);
  const week = useQuery({
    queryKey: ['client-schedule', clientId, monday],
    queryFn: () => get<ScheduleEntry[]>(`admin/clients/${clientId}/schedule`, { from: monday, to: sunday }),
    placeholderData: (prev) => prev,
  });

  useEffect(() => {
    // Keep the selected tab inside the week being shown (same weekday).
    if (selected < monday || selected > sunday) {
      const wd = (new Date(`${selected}T12:00:00`).getDay() + 6) % 7;
      setSelected(addDaysISO(monday, wd));
    }
  }, [monday, sunday, selected]);

  const byId = useMemo(() => new Map(days.map((d) => [d.id, d])), [days]);
  const entries = week.data ?? [];
  const entry = entries.find((e) => e.date.slice(0, 10) === selected);
  const day = entry?.programDay ? byId.get(entry.programDay.id) : undefined;
  const isThisWeek = monday === mondayOf(today);

  const status = (e: ScheduleEntry | undefined) => {
    if (!e) return null;
    if (e.session?.status === 'COMPLETED') return <Chip tone="green">Done</Chip>;
    if (e.session?.status === 'SKIPPED') return <Chip tone="grey">Skipped</Chip>;
    if (e.session?.status === 'IN_PROGRESS') return <Chip tone="yellow">In progress</Chip>;
    if (!e.isTrainingDay) return null;
    if (e.date.slice(0, 10) < today) return <Chip tone="red">Missed</Chip>;
    if (e.date.slice(0, 10) === today) return <Chip tone="blue">Today</Chip>;
    return <Chip>Planned</Chip>;
  };

  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <button className="btn btn-quiet btn-sm" onClick={() => setMonday(addDaysISO(monday, -7))} aria-label="Previous week">Previous</button>
        <p className="text-center font-semibold">
          {isThisWeek ? 'This week' : `Week of ${fmtDay(monday)}`}
          <span className="faint ml-2 text-sm font-normal">{fmtDay(monday)} to {fmtDay(sunday)}</span>
        </p>
        <div className="flex gap-2">
          {!isThisWeek ? <button className="btn btn-text btn-sm" onClick={() => { setMonday(mondayOf(today)); setSelected(today); }}>This week</button> : null}
          <button className="btn btn-quiet btn-sm" onClick={() => setMonday(addDaysISO(monday, 7))} aria-label="Next week">Next</button>
        </div>
      </div>

      <div role="tablist" aria-label="Days of the week" className="flex overflow-x-auto border-y border-rule bg-blue-tint/50">
        {WEEKDAYS_LONG.map((name, i) => {
          const date = addDaysISO(monday, i);
          const e = entries.find((x) => x.date.slice(0, 10) === date);
          const training = !!e?.isTrainingDay;
          const active = date === selected;
          return (
            <button
              key={date}
              role="tab"
              aria-selected={active}
              onClick={() => setSelected(date)}
              className={clsx(
                'min-w-[7.5rem] flex-1 border-b-[3px] px-3 py-2.5 text-left',
                active ? 'border-blue bg-surface' : 'border-transparent hover:bg-surface/60',
              )}
            >
              <span className={clsx('block text-[0.92rem]', active ? 'font-bold text-blue' : 'font-semibold')}>
                {name}{date === today ? <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-blue align-middle" aria-label="today" /> : null}
              </span>
              <span className={clsx('block truncate text-[0.78rem]', training ? 'text-ink-2' : 'text-ink-3')}>
                {week.isLoading && !e ? ' ' : training ? e?.programDay?.name : 'Rest'}
              </span>
            </button>
          );
        })}
      </div>

      <div role="tabpanel" className="p-4">
        {week.isLoading && !week.data ? <LoadingRows rows={4} /> : week.isError ? <ErrorNote error={week.error} retry={() => week.refetch()} /> : !entry?.isTrainingDay || !day ? (
          <div className="py-10 text-center">
            <p className="font-semibold">{WEEKDAYS_LONG[(new Date(`${selected}T12:00:00`).getDay() + 6) % 7]} is a rest day</p>
            <p className="muted mt-1 text-sm">{entry?.programDay?.isRestDay ? `${entry.programDay.name}. ` : ''}Nothing is scheduled on {fmtDay(selected)}.</p>
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="text-[1.15rem] font-bold" style={{ fontStretch: '85%' }}>Day {day.dayNumber}: {day.name}</h3>
              {status(entry)}
              <span className="faint text-sm">{fmtDay(selected)}, {day.exercises.length} {day.exercises.length === 1 ? 'exercise' : 'exercises'}</span>
            </div>
            {day.notes ? <p className="muted mb-3 text-sm">{day.notes}</p> : null}
            {day.exercises.length > 0 ? (
              <>
                <p className="label mb-1.5">Total sets by muscle</p>
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {volume(day).map(([g, n]) => <Chip key={g} tone="green">{titleCase(g)} {n}</Chip>)}
                </div>
                <ol className="space-y-2">
                  {day.exercises.map((e, i) => (
                    <ExerciseRow key={e.id ?? `${e.exerciseId}-${i}`} e={e} letter={e.supersetGroup || String.fromCharCode(65 + (i % 26))} onPlay={setVideo} onHistory={onHistory} />
                  ))}
                </ol>
              </>
            ) : null}
          </>
        )}
      </div>
      <VideoDialog video={video} onClose={() => setVideo(null)} />
    </div>
  );
}



interface ProgramRes {
  id: string; startDate: string; endDate: string | null; trainingWeekdays: number[];
  program: { id: string; name: string; goal: string | null; kind: string; sourceVersion: number | null; locallyEditedAt: string | null; sourceTemplate: { id: string; name: string; version: number } | null; days: ProgramDay[] };
}

function SessionItem({ s, onHistory }: { s: SessionRow; onHistory: (exerciseId: string) => void }) {
  const [open, setOpen] = useState(false);
  const programName = s.assignment?.program?.name ?? null;
  const byEx = new Map<string, { exerciseId: string; name: string; sets: SessionRow['sets'] }>();
  s.sets.forEach((x) => { const e = byEx.get(x.exerciseId) ?? { exerciseId: x.exerciseId, name: x.exercise.name, sets: [] }; e.sets.push(x); byEx.set(x.exerciseId, e); });
  return (
    <li className="border-b border-rule last:border-0">
      <button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#f8f9f6]" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="min-w-0">
          <span className="block font-semibold">
            {s.title}
            {s.programDay ? ` — Day ${s.programDay.dayNumber}` : ''}
          </span>
          {programName ? (
            <span className="muted block truncate text-[0.8rem]">Program: {programName}</span>
          ) : null}
          <span className="faint block text-[0.82rem]">{fmtDay(s.scheduledDate)}{s.durationSec ? `, ${dur(s.durationSec)}` : ''}, {s.sets.length} sets{s.rating ? `, felt ${s.rating} out of 5` : ''}</span>
        </span>
        <Chip tone={s.status === 'COMPLETED' ? 'green' : s.status === 'SKIPPED' ? 'grey' : 'yellow'}>{s.status === 'COMPLETED' ? 'Done' : s.status === 'SKIPPED' ? 'Skipped' : 'In progress'}</Chip>
      </button>
      {open ? (
        <div className="space-y-3 bg-[#fafaf8] px-4 py-3 text-sm">
          {s.notes ? <p className="muted">Client note: {s.notes}</p> : null}
          {byEx.size === 0 ? <p className="muted">No sets were logged.</p> : [...byEx.values()].map((e) => (
            <div key={e.exerciseId}>
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{e.name}</p>
                <button type="button" onClick={() => onHistory(e.exerciseId)} className="btn btn-text btn-sm text-xs">
                  1RM &amp; chart →
                </button>
              </div>
              <ul className="mt-1 space-y-0.5 text-[0.84rem] text-ink-2">
                {e.sets.map((x) => (
                  <li key={x.id}>
                    Set {x.setNumber}:{' '}
                    {[
                      x.weightKg != null || x.reps != null ? `${x.weightKg ?? 0} kg × ${x.reps ?? 0}` : null,
                      x.durationSec != null ? `${x.durationSec}s` : null,
                      x.distanceM != null ? `${x.distanceM} m` : null,
                      x.rpe != null ? `RPE ${x.rpe}` : null,
                      x.isWarmup ? '(warm-up)' : null,
                    ].filter(Boolean).join(' · ') || 'Logged'}
                    {x.notes ? <span className="faint"> — {x.notes}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </li>
  );
}

export function TrainingTab({ clientId, o, tracker, readOnly = false }: { clientId: string; o: ClientOverview; tracker?: Tracker; readOnly?: boolean }) {
  const [assigning, setAssigning] = useState(false);
  const [historyExerciseId, setHistoryExerciseId] = useState<string | null>(null);
  const prog = useQuery({ queryKey: ['client-program', clientId], queryFn: () => get<ProgramRes | null>(`admin/clients/${clientId}/program`) });
  const sessions = useQuery({ queryKey: ['client-sessions', clientId], queryFn: () => get<SessionRow[]>(`admin/clients/${clientId}/sessions`, { from: addDaysISO(todayISO(), -60), to: todayISO() }) });
  const p = prog.data;

  return (
    <div className="grid gap-10 2xl:grid-cols-[minmax(0,1fr)_24rem]">
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="section-title">{p ? p.program.name : 'Program'}</h2>
          {!readOnly ? (
            <button className="btn btn-quiet btn-sm" onClick={() => setAssigning(true)}>{p ? 'Change program' : 'Assign a program'}</button>
          ) : null}
        </div>
        {prog.isLoading ? <LoadingRows /> : prog.isError ? <ErrorNote error={prog.error} retry={() => prog.refetch()} /> : !p ? (
          <div className="panel">
            <Empty
              title="No program assigned"
              action={!readOnly ? <button className="btn btn-primary" onClick={() => setAssigning(true)}>Assign a program</button> : undefined}
            >
              {readOnly ? 'No active program was assigned to this client.' : 'Pick a template. The client gets their own copy to train on.'}
            </Empty>
          </div>
        ) : (
          <>
            <p className="muted mb-4 text-sm">
              Starts {fmtDayYear(p.startDate)}, trains {p.trainingWeekdays.map((d) => WEEKDAYS[d - 1]).join(', ')}.{' '}
              {p.program.sourceTemplate ? <>Copied from <Link className="text-blue hover:underline" href={`/programs/${p.program.sourceTemplate.id}`}>{p.program.sourceTemplate.name}</Link>{p.program.locallyEditedAt ? ', then edited for this client' : ''}.</> : 'Built for this client.'}{' '}
              {!readOnly ? <Link className="text-blue hover:underline" href={`/programs/${p.program.id}`}>Edit this plan</Link> : null}
            </p>
            <WeekPlan clientId={clientId} days={p.program.days} onHistory={setHistoryExerciseId} />
          </>
        )}
      </section>

      <section>
        <h2 className="section-title mb-3">Logged sessions</h2>
        <div className="panel overflow-hidden">
          {sessions.isLoading ? <LoadingRows rows={4} /> : sessions.isError ? <div className="p-3"><ErrorNote error={sessions.error} /></div> : sessions.data && sessions.data.length === 0 ? (
            <Empty title="No sessions in the last 60 days">{o.program ? 'Sessions appear once the client logs a workout in the app.' : 'No sessions recorded in this period.'}</Empty>
          ) : <ul>{sessions.data?.map((s) => <SessionItem key={s.id} s={s} onHistory={setHistoryExerciseId} />)}</ul>}
        </div>
      </section>

      {!readOnly ? <AssignSheet open={assigning} onClose={() => setAssigning(false)} clientId={clientId} /> : null}
      {tracker ? (
        <div className="2xl:col-span-2 grid gap-6 lg:grid-cols-2">
          <Lifts t={tracker} onSelectExercise={setHistoryExerciseId} />
          <MuscleBalance t={tracker} />
        </div>
      ) : null}
      <ExerciseHistorySheet exerciseId={historyExerciseId} clientId={clientId} onClose={() => setHistoryExerciseId(null)} />
    </div>
  );
}
