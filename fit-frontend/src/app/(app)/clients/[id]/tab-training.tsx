'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AssignSheet } from '@/components/assign-sheet';
import { ClientWorkoutCalendar } from '@/components/client-workout-calendar';
import { ExerciseHistorySheet } from '@/components/exercise-history-sheet';
import { CoachSessionDetailView } from '@/components/session-breakdown';
import { useToast } from '@/components/toast';
import { Chip, Empty, ErrorNote, Field, LoadingRows, Sheet } from '@/components/ui';
import { VideoDialog, VideoThumb } from '@/components/video';
import { get, patch } from '@/lib/api';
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

export function TrainingTab({
  clientId,
  o,
  tracker,
  readOnly = false,
  onReply,
}: {
  clientId: string;
  o: ClientOverview;
  tracker?: Tracker;
  readOnly?: boolean;
  onReply?: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [assigning, setAssigning] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editWeekdays, setEditWeekdays] = useState<number[]>([]);
  const [historyExerciseId, setHistoryExerciseId] = useState<string | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [logFilter, setLogFilter] = useState<'ALL' | 'COMPLETED' | 'IN_PROGRESS' | 'SKIPPED'>('ALL');
  const [planView, setPlanView] = useState<'week' | 'calendar'>('week');
  const [calendarDate, setCalendarDate] = useState(todayISO());
  const prog = useQuery({ queryKey: ['client-program', clientId], queryFn: () => get<ProgramRes | null>(`admin/clients/${clientId}/program`) });
  const sessions = useQuery({ queryKey: ['client-sessions', clientId], queryFn: () => get<SessionRow[]>(`admin/clients/${clientId}/sessions`, { from: addDaysISO(todayISO(), -60), to: todayISO() }) });
  const p = prog.data;

  const sessionStats = useMemo(() => {
    const list = sessions.data ?? [];
    const today = todayISO();
    const sevenDaysAgo = addDaysISO(today, -6);
    const completed = list.filter((s) => s.status === 'COMPLETED');
    const last7 = completed.filter((s) => s.scheduledDate.slice(0, 10) >= sevenDaysAgo).length;
    const withDur = completed.filter((s) => (s.durationSec ?? 0) > 0);
    const avgMin = withDur.length ? Math.round(withDur.reduce((acc, s) => acc + (s.durationSec ?? 0), 0) / withDur.length / 60) : null;
    const last = list[0] ?? null;
    return { last7, avgMin, last };
  }, [sessions.data]);

  const filteredSessions = useMemo(() => {
    const list = sessions.data ?? [];
    if (logFilter === 'ALL') return list;
    return list.filter((s) => s.status === logFilter);
  }, [sessions.data, logFilter]);

  const updateAssignment = useMutation({
    mutationFn: () =>
      patch(`admin/assignments/${p!.id}`, {
        startDate: editStart,
        endDate: editEnd ? editEnd : null,
        trainingWeekdays: [...editWeekdays].sort((a, b) => a - b),
      }),
    onSuccess: () => {
      toast.ok('Schedule updated');
      setEditingSchedule(false);
      qc.invalidateQueries({ queryKey: ['client-program', clientId] });
      qc.invalidateQueries({ queryKey: ['client-schedule', clientId] });
      qc.invalidateQueries({ queryKey: ['client-overview', clientId] });
      qc.invalidateQueries({ queryKey: ['tracker', clientId] });
    },
    onError: toast.error,
  });

  if (selectedSessionId) {
    return (
      <>
        <CoachSessionDetailView
          sessionId={selectedSessionId}
          readOnly={readOnly}
          onBack={() => setSelectedSessionId(null)}
          onHistory={setHistoryExerciseId}
          onReply={onReply}
        />
        <ExerciseHistorySheet exerciseId={historyExerciseId} clientId={clientId} onClose={() => setHistoryExerciseId(null)} />
      </>
    );
  }

  return (
    <div className="space-y-8">
      {/* Kahunas-style Workouts KPI summary strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="panel px-4 py-3.5">
          <p className="faint text-xs font-medium">Sessions · 7 days</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{sessionStats.last7}</p>
          <p className="muted mt-0.5 text-xs">{(sessions.data ?? []).filter((s) => s.status === 'COMPLETED').length} in the last 60 days</p>
        </div>
        <div className="panel px-4 py-3.5">
          <p className="faint text-xs font-medium">Planned vs done</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">
            {o.last30Days.workouts.completed}
            <span className="text-sm font-semibold text-ink-3">/{o.last30Days.workouts.scheduled}</span>
          </p>
          <p className="muted mt-0.5 text-xs">
            {o.last30Days.workouts.adherencePct !== null ? `${o.last30Days.workouts.adherencePct}% adherence · 30d` : 'No scheduled plan'}
          </p>
        </div>
        <div className="panel px-4 py-3.5">
          <p className="faint text-xs font-medium">Average session</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{sessionStats.avgMin !== null ? `${sessionStats.avgMin} min` : '—'}</p>
          <p className="muted mt-0.5 text-xs">Completed workouts</p>
        </div>
        <div className="panel px-4 py-3.5">
          <p className="faint text-xs font-medium">Last session</p>
          <p className="mt-1 truncate text-xl font-extrabold text-ink">
            {sessionStats.last ? (sessionStats.last.scheduledDate.slice(0, 10) === todayISO() ? 'Today' : fmtDay(sessionStats.last.scheduledDate)) : '—'}
          </p>
          <p className="muted mt-0.5 truncate text-xs">{sessionStats.last?.title ?? 'No sessions yet'}</p>
        </div>
      </div>

      {tracker ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Lifts t={tracker} onSelectExercise={setHistoryExerciseId} />
          <MuscleBalance t={tracker} />
        </div>
      ) : null}

      <div className="grid gap-10 2xl:grid-cols-[minmax(0,1fr)_28rem]">
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="section-title">{p ? p.program.name : 'Program'}</h2>
            <div className="flex flex-wrap items-center gap-2">
              {p ? (
                <div className="flex gap-1 rounded-[var(--radius-control)] border border-rule bg-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => setPlanView('week')}
                    className={clsx('btn btn-sm !min-h-7 !px-2.5 !py-1 text-xs', planView === 'week' ? 'btn-primary' : 'btn-text')}
                  >
                    Week
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanView('calendar')}
                    className={clsx('btn btn-sm !min-h-7 !px-2.5 !py-1 text-xs', planView === 'calendar' ? 'btn-primary' : 'btn-text')}
                  >
                    Month calendar
                  </button>
                </div>
              ) : null}
              {!readOnly ? (
                <button className="btn btn-quiet btn-sm" onClick={() => setAssigning(true)}>{p ? 'Change program' : 'Assign a program'}</button>
              ) : null}
            </div>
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
                Starts {fmtDayYear(p.startDate)}
                {p.endDate ? `, ends ${fmtDayYear(p.endDate)}` : ''},{' '}
                {p.trainingWeekdays.length > 0
                  ? `trains ${p.trainingWeekdays.map((d) => WEEKDAYS[d - 1]).join(', ')}`
                  : 'flexible schedule (any day)'}.{' '}
                {p.program.sourceTemplate ? <>Copied from <Link className="text-blue hover:underline" href={`/programs/${p.program.sourceTemplate.id}`}>{p.program.sourceTemplate.name}</Link>{p.program.locallyEditedAt ? ', then edited for this client' : ''}.</> : 'Built for this client.'}{' '}
                {!readOnly ? (
                  <>
                    {' '}
                    <Link className="text-blue hover:underline" href={`/programs/${p.program.id}`}>Edit this plan</Link>
                    {' · '}
                    <button
                      type="button"
                      className="text-blue hover:underline"
                      onClick={() => {
                        setEditStart(p.startDate.slice(0, 10));
                        setEditEnd(p.endDate ? p.endDate.slice(0, 10) : '');
                        setEditWeekdays(p.trainingWeekdays);
                        setEditingSchedule(true);
                      }}
                    >
                      Edit schedule
                    </button>
                  </>
                ) : null}
              </p>
              {planView === 'calendar' ? (
                <ClientWorkoutCalendar clientId={clientId} selectedDate={calendarDate} onSelectDate={setCalendarDate} />
              ) : (
                <WeekPlan clientId={clientId} days={p.program.days} onHistory={setHistoryExerciseId} />
              )}
            </>
          )}
        </section>

        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="section-title">Session log</h2>
            <div className="flex flex-wrap gap-1">
              {(['ALL', 'COMPLETED', 'IN_PROGRESS', 'SKIPPED'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setLogFilter(f)}
                  className={clsx('btn btn-sm', logFilter === f ? 'btn-primary' : 'btn-quiet')}
                >
                  {f === 'ALL' ? 'All' : f === 'COMPLETED' ? 'Done' : f === 'IN_PROGRESS' ? 'Active' : 'Skipped'}
                </button>
              ))}
            </div>
          </div>
          <div className="panel overflow-hidden">
            {sessions.isLoading ? (
              <LoadingRows rows={4} />
            ) : sessions.isError ? (
              <div className="p-3"><ErrorNote error={sessions.error} /></div>
            ) : filteredSessions.length === 0 ? (
              <Empty title="No sessions in the last 60 days">{o.program ? 'Sessions appear once the client logs a workout in the app.' : 'No sessions recorded in this period.'}</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-rule text-xs font-semibold text-ink-3">
                      <th className="px-4 py-2.5">When</th>
                      <th className="px-4 py-2.5">Workout</th>
                      <th className="px-4 py-2.5">Duration</th>
                      <th className="px-4 py-2.5">Effort</th>
                      <th className="px-4 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {filteredSessions.map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => setSelectedSessionId(s.id)}
                        className="cursor-pointer transition-colors hover:bg-surface-2/60"
                      >
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-ink-2">
                          {s.scheduledDate.slice(0, 10) === todayISO() ? 'Today' : fmtDay(s.scheduledDate)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-ink">{s.title}</p>
                          {s.assignment?.program?.name ? (
                            <p className="faint truncate text-xs">{s.assignment.program.name}</p>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-2">
                          {s.durationSec ? dur(s.durationSec) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-2">
                          {s.rating ? `${s.rating} of 5` : '—'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <Chip tone={s.status === 'COMPLETED' ? 'green' : s.status === 'SKIPPED' ? 'yellow' : 'blue'}>
                            {s.status === 'COMPLETED' ? 'Done' : s.status === 'SKIPPED' ? 'Skipped' : 'Active'}
                          </Chip>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      {!readOnly ? <AssignSheet open={assigning} onClose={() => setAssigning(false)} clientId={clientId} /> : null}
      {!readOnly && p ? (
        <Sheet
          open={editingSchedule}
          onClose={() => setEditingSchedule(false)}
          title="Edit assignment schedule"
          footer={
            <>
              <button type="button" className="btn btn-quiet" onClick={() => setEditingSchedule(false)}>Cancel</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!editStart || (Boolean(editEnd) && editEnd < editStart) || updateAssignment.isPending}
                onClick={() => updateAssignment.mutate()}
              >
                {updateAssignment.isPending ? 'Saving…' : 'Save schedule'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Start date">
                <input className="input" type="date" value={editStart} onChange={(e) => setEditStart(e.target.value)} />
              </Field>
              <Field label="End date" hint="Optional (leave blank for ongoing)">
                <input className="input" type="date" value={editEnd} min={editStart} onChange={(e) => setEditEnd(e.target.value)} />
              </Field>
            </div>
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="label">Training days</span>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-2">
                  <input
                    type="checkbox"
                    checked={editWeekdays.length === 0}
                    onChange={(e) => setEditWeekdays(e.target.checked ? [] : [1, 3, 5])}
                  />
                  <span>Flexible (any day)</span>
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Training days">
                {WEEKDAYS.map((w, i) => {
                  const dayNum = i + 1;
                  const on = editWeekdays.includes(dayNum);
                  return (
                    <button
                      key={w}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setEditWeekdays((d) => (d.includes(dayNum) ? d.filter((x) => x !== dayNum) : [...d, dayNum]))}
                      className={`btn btn-sm min-w-[3rem] ${on ? 'btn-primary' : 'btn-quiet'}`}
                    >
                      {w}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Sheet>
      ) : null}
      <ExerciseHistorySheet exerciseId={historyExerciseId} clientId={clientId} onClose={() => setHistoryExerciseId(null)} />
    </div>
  );
}
