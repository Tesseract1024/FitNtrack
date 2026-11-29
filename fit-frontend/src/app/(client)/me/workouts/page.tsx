'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { ExerciseHistorySheet } from '@/components/exercise-history-sheet';
import { PainReportSheet } from '@/components/pain-reports';
import { useToast } from '@/components/toast';
import { Chip, Empty, ErrorNote, Field, LoadingRows, PageHeader, Sheet, Tabs } from '@/components/ui';
import { VideoDialog, VideoThumb } from '@/components/video';
import { apiPage, del, get, post, put } from '@/lib/api';
import { openExerciseFile } from '@/lib/exercise-files';
import { WEEKDAYS, dur, fmtDay, titleCase, todayISO } from '@/lib/format';
import { renumberSetsAfterRemove, serializeDraftSet, staleSetNumbersToDelete } from '@/lib/workout-sets';

function fmtClock(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
import type {
  ActiveProgramAssignment,
  ClientSessionDetail,
  DayExercise,
  Exercise,
  ProgramDay,
  TodayWorkout,
} from '@/lib/types';

type TabId = 'today' | 'program' | 'history';

interface DraftSet {
  setNumber: number;
  weightKg: string;
  reps: string;
  rpe: string;
  durationSec: string;
  distanceM: string;
  notes: string;
  isWarmup: boolean;
  completed: boolean;
}

function defaultRepsNumber(targetReps: string): string {
  const m = /\d+/.exec(targetReps);
  return m ? m[0] : '';
}

function buildInitialSets(
  de: DayExercise,
  session: ClientSessionDetail | null,
  prev?: { date: string; sets: { setNumber: number; reps: number | null; weightKg: number | null }[] },
): DraftSet[] {
  const logged = (session?.sets ?? []).filter((s) => s.exerciseId === de.exerciseId).sort((a, b) => a.setNumber - b.setNumber);
  if (logged.length > 0) {
    return logged.map((s) => ({
      setNumber: s.setNumber,
      weightKg: s.weightKg != null ? String(s.weightKg) : '',
      reps: s.reps != null ? String(s.reps) : '',
      rpe: s.rpe != null ? String(s.rpe) : '',
      durationSec: s.durationSec != null ? String(s.durationSec) : '',
      distanceM: s.distanceM != null ? String(s.distanceM) : '',
      notes: s.notes ?? '',
      isWarmup: s.isWarmup,
      completed: s.completed,
    }));
  }
  const count = Math.max(1, de.targetSets);
  return Array.from({ length: count }, (_, idx) => {
    const num = idx + 1;
    const p = prev?.sets.find((s) => s.setNumber === num);
    return {
      setNumber: num,
      weightKg: p?.weightKg != null ? String(p.weightKg) : de.targetWeightKg != null ? String(de.targetWeightKg) : '',
      reps: p?.reps != null ? String(p.reps) : defaultRepsNumber(de.targetReps),
      rpe: de.targetRpe != null ? String(de.targetRpe) : '',
      durationSec: '',
      distanceM: '',
      notes: '',
      isWarmup: false,
      completed: false,
    };
  });
}

function ExerciseLoggerCard({
  de,
  session,
  previous,
  onWatchVideo,
  onOpenHistory,
  onStartRest,
  onReportPain,
}: {
  de: DayExercise;
  session: ClientSessionDetail;
  previous?: { date: string; sets: { setNumber: number; reps: number | null; weightKg: number | null }[] };
  onWatchVideo: (video: { id: string; title: string }) => void;
  onOpenHistory: (exerciseId: string) => void;
  onStartRest: (sec: number) => void;
  onReportPain: (exercise: { id: string; name: string }) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const isLocked = session.status === 'SKIPPED';

  const [sets, setSets] = useState<DraftSet[]>(() => buildInitialSets(de, session, previous));
  const [dirty, setDirty] = useState(false);
  const [showMore, setShowMore] = useState(() =>
    session.sets.some(
      (s) => s.exerciseId === de.exerciseId && (s.durationSec != null || s.distanceM != null || !!s.notes),
    ),
  );

  // Sync from server only if user hasn't modified locally
  useEffect(() => {
    if (!dirty) setSets(buildInitialSets(de, session, previous));
  }, [session, de, previous, dirty]);

  const saveMut = useMutation({
    mutationFn: async (list: DraftSet[]) => {
      const updated = await put<ClientSessionDetail>(`me/sessions/${session.id}/sets`, {
        sets: list.map((s) => serializeDraftSet(de.exerciseId, s)),
      });
      const stale = staleSetNumbersToDelete(session.sets, de.exerciseId, list);
      if (stale.length > 0) {
        await Promise.all(stale.map((setNumber) => del(`me/sessions/${session.id}/sets/${de.exerciseId}/${setNumber}`)));
      }
      return updated;
    },
    onSuccess: () => {
      setDirty(false);
      toast.ok(`Saved sets for ${de.exercise.name}`);
      qc.invalidateQueries({ queryKey: ['me-today'] });
      qc.invalidateQueries({ queryKey: ['me-sessions'] });
      qc.invalidateQueries({ queryKey: ['me-edit-session', session.id] });
    },
    onError: toast.error,
  });

  function updateSet(idx: number, patch: Partial<DraftSet>) {
    setDirty(true);
    setSets((cur) => cur.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  function addSet() {
    setDirty(true);
    const last = sets.at(-1);
    setSets((cur) => [
      ...cur,
      {
        setNumber: (last?.setNumber ?? 0) + 1,
        weightKg: last?.weightKg ?? '',
        reps: last?.reps ?? defaultRepsNumber(de.targetReps),
        rpe: last?.rpe ?? '',
        durationSec: '',
        distanceM: '',
        notes: '',
        isWarmup: false,
        completed: false,
      },
    ]);
  }

  function removeSet(idx: number) {
    if (sets.length <= 1) return;
    const target = sets[idx];
    const nextSets = renumberSetsAfterRemove(sets, idx);
    const hasPersistedSets = session.sets.some((s) => s.exerciseId === de.exerciseId);
    const wasLogged = session.sets.some((s) => s.exerciseId === de.exerciseId && s.setNumber === target.setNumber);
    const stale = staleSetNumbersToDelete(session.sets, de.exerciseId, nextSets);
    setSets(nextSets);
    setDirty(true);
    if (hasPersistedSets && (wasLogged || stale.length > 0)) {
      saveMut.mutate(nextSets);
    }
  }

  function toggleCompleted(idx: number) {
    const nextCompleted = !sets[idx].completed;
    const nextList = sets.map((row, i) => (i === idx ? { ...row, completed: nextCompleted } : row));
    setSets(nextList);
    setDirty(true);
    if (nextCompleted && de.restSeconds && de.restSeconds > 0) {
      onStartRest(de.restSeconds);
    }
    saveMut.mutate(nextList);
  }

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-rule bg-paper/60 px-5 py-4">
        <div className="flex min-w-0 items-start gap-3.5">
          {de.exercise.youtubeVideoId ? (
            <VideoThumb
              videoId={de.exercise.youtubeVideoId}
              thumbnailUrl={de.exercise.thumbnailUrl}
              title={de.exercise.name}
              onPlay={() => onWatchVideo({ id: de.exercise.youtubeVideoId!, title: de.exercise.name })}
            />
          ) : null}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-ink">{de.exercise.name}</h3>
              {de.supersetGroup ? <Chip tone="blue">Superset {de.supersetGroup}</Chip> : null}
              <span className="chip chip-grey">{titleCase(de.exercise.muscleGroup)}</span>
            </div>
            <p className="mt-1 text-xs font-medium text-ink-2">
              Target: <strong className="text-ink">{de.targetSets} × {de.targetReps}</strong>
              {de.targetWeightKg != null ? ` · ${de.targetWeightKg} kg` : ''}
              {de.targetRpe != null ? ` · RPE ${de.targetRpe}` : ''}
              {de.tempo ? ` · Tempo ${de.tempo}` : ''}
              {de.restSeconds != null ? ` · ${de.restSeconds}s rest` : ''}
            </p>
            {de.notes ? <p className="mt-1 text-xs text-ink-3">{de.notes}</p> : null}
            {previous ? (
              <p className="mt-1.5 text-xs font-semibold text-blue-deep">
                Last ({fmtDay(previous.date)}): {previous.sets.map((s) => `${s.weightKg ?? 0}kg×${s.reps ?? 0}`).join(', ')}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {de.exercise.attachmentName ? (
            <button
              type="button"
              onClick={() => openExerciseFile(de.exerciseId, 'me').catch(toast.error)}
              className="btn btn-quiet btn-sm"
            >
              Guide ({de.exercise.attachmentName})
            </button>
          ) : null}
          <button type="button" onClick={() => onOpenHistory(de.exerciseId)} className="btn btn-quiet btn-sm">
            History &amp; 1RM
          </button>
          <button
            type="button"
            onClick={() => onReportPain({ id: de.exerciseId, name: de.exercise.name })}
            className="btn btn-quiet btn-sm text-red"
          >
            Discomfort
          </button>
          {de.restSeconds ? (
            <button type="button" onClick={() => onStartRest(de.restSeconds!)} className="btn btn-quiet btn-sm">
              Rest {de.restSeconds}s
            </button>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="ledger">
          <thead>
            <tr>
              <th className="w-16">Set</th>
              <th className="w-20">Warmup</th>
              <th>Weight (kg)</th>
              <th>Reps</th>
              <th>RPE</th>
              {showMore ? (
                <>
                  <th>Sec</th>
                  <th>Dist (m)</th>
                  <th>Set note</th>
                </>
              ) : null}
              <th className="w-24 text-center">Done</th>
              <th className="w-14" />
            </tr>
          </thead>
          <tbody>
            {sets.map((row, idx) => (
              <tr key={row.setNumber} className={row.completed ? 'bg-green-tint/35' : undefined}>
                <td className="font-bold text-ink">{row.setNumber}</td>
                <td>
                  <input
                    type="checkbox"
                    checked={row.isWarmup}
                    disabled={isLocked}
                    onChange={(e) => updateSet(idx, { isWarmup: e.target.checked })}
                    aria-label={`Set ${row.setNumber} warmup`}
                  />
                </td>
                <td>
                  <input
                    className="input min-w-[5rem]"
                    inputMode="decimal"
                    placeholder="kg"
                    disabled={isLocked}
                    value={row.weightKg}
                    onChange={(e) => updateSet(idx, { weightKg: e.target.value })}
                    aria-label={`Set ${row.setNumber} weight`}
                  />
                </td>
                <td>
                  <input
                    className="input min-w-[4.5rem]"
                    inputMode="numeric"
                    placeholder="reps"
                    disabled={isLocked}
                    value={row.reps}
                    onChange={(e) => updateSet(idx, { reps: e.target.value })}
                    aria-label={`Set ${row.setNumber} reps`}
                  />
                </td>
                <td>
                  <input
                    className="input min-w-[4rem]"
                    inputMode="decimal"
                    placeholder="1–10"
                    disabled={isLocked}
                    value={row.rpe}
                    onChange={(e) => updateSet(idx, { rpe: e.target.value })}
                    aria-label={`Set ${row.setNumber} RPE`}
                  />
                </td>
                {showMore ? (
                  <>
                    <td>
                      <input
                        className="input min-w-[4rem]"
                        inputMode="numeric"
                        placeholder="sec"
                        disabled={isLocked}
                        value={row.durationSec}
                        onChange={(e) => updateSet(idx, { durationSec: e.target.value })}
                        aria-label={`Set ${row.setNumber} duration seconds`}
                      />
                    </td>
                    <td>
                      <input
                        className="input min-w-[4.5rem]"
                        inputMode="numeric"
                        placeholder="m"
                        disabled={isLocked}
                        value={row.distanceM}
                        onChange={(e) => updateSet(idx, { distanceM: e.target.value })}
                        aria-label={`Set ${row.setNumber} distance meters`}
                      />
                    </td>
                    <td>
                      <input
                        className="input min-w-[8rem]"
                        placeholder="Set note"
                        disabled={isLocked}
                        value={row.notes}
                        maxLength={300}
                        onChange={(e) => updateSet(idx, { notes: e.target.value })}
                        aria-label={`Set ${row.setNumber} note`}
                      />
                    </td>
                  </>
                ) : null}
                <td className="text-center">
                  <button
                    type="button"
                    disabled={isLocked || saveMut.isPending}
                    onClick={() => toggleCompleted(idx)}
                    className={clsx(
                      'btn btn-sm min-w-[4.2rem]',
                      row.completed ? 'bg-green text-white hover:bg-green/90' : 'btn-quiet',
                    )}
                  >
                    {row.completed ? '✓ Done' : 'Mark'}
                  </button>
                </td>
                <td className="num">
                  {sets.length > 1 && !isLocked ? (
                    <button type="button" onClick={() => removeSet(idx)} className="btn btn-text text-xs text-red">
                      ×
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!isLocked ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule bg-paper/50 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={addSet} className="btn btn-quiet btn-sm">+ Add set</button>
            <button type="button" onClick={() => setShowMore((v) => !v)} className="btn btn-text btn-sm">
              {showMore ? 'Hide cardio/notes' : '+ Cardio / Set note'}
            </button>
          </div>
          <button
            type="button"
            disabled={saveMut.isPending}
            onClick={() => saveMut.mutate(sets)}
            className={clsx('btn btn-sm', dirty ? 'btn-primary' : 'btn-quiet')}
          >
            {saveMut.isPending ? 'Saving…' : dirty ? 'Save sets' : 'Sets synced'}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ExercisePickerSheet({
  open,
  onClose,
  selectedIds,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  selectedIds: Set<string>;
  onPick: (ex: Exercise) => void;
}) {
  const [search, setSearch] = useState('');
  const q = useQuery({
    queryKey: ['me-exercises-picker', search],
    queryFn: () => apiPage<Exercise>('me/exercises', { ...(search.trim() ? { search: search.trim() } : {}), pageSize: 30 }),
    enabled: open,
  });

  return (
    <Sheet open={open} onClose={onClose} wide title="Add Exercise to Session">
      <div className="space-y-4">
        <input
          className="input"
          placeholder="Search by exercise name, muscle group, or equipment..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {q.isLoading ? (
          <LoadingRows rows={4} />
        ) : q.isError ? (
          <ErrorNote error={q.error} retry={() => q.refetch()} />
        ) : (q.data?.items ?? []).length === 0 ? (
          <Empty title="No exercises found" />
        ) : (
          <ul className="divide-y divide-rule rounded-[var(--radius-control)] border border-rule">
            {(q.data?.items ?? []).map((ex) => {
              const added = selectedIds.has(ex.id);
              return (
                <li key={ex.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{ex.name}</p>
                    <p className="faint text-xs">
                      {titleCase(ex.muscleGroup)}
                      {ex.equipment ? ` · ${ex.equipment}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={added}
                    onClick={() => onPick(ex)}
                    className={clsx('btn btn-sm', added ? 'btn-quiet' : 'btn-primary')}
                  >
                    {added ? 'Added' : '+ Add'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

function buildSessionExercises(
  session: ClientSessionDetail,
  programDay: ProgramDay | null | undefined,
  extraExercises: Exercise[],
): DayExercise[] {
  const seen = new Map<string, DayExercise>();
  if (programDay && !programDay.isRestDay) {
    for (const de of programDay.exercises) {
      seen.set(de.exerciseId, de);
    }
  }
  for (const s of session.sets) {
    if (!seen.has(s.exerciseId)) {
      seen.set(s.exerciseId, {
        exerciseId: s.exerciseId,
        sortOrder: seen.size,
        supersetGroup: null,
        targetSets: 3,
        targetReps: '8-12',
        targetWeightKg: null,
        targetRpe: null,
        restSeconds: 90,
        tempo: null,
        notes: null,
        exercise: {
          id: s.exercise.id,
          name: s.exercise.name,
          muscleGroup: s.exercise.muscleGroup,
          equipment: null,
          thumbnailUrl: null,
          youtubeVideoId: null,
          archivedAt: null,
        },
      });
    }
  }
  for (const ex of extraExercises) {
    if (!seen.has(ex.id)) {
      seen.set(ex.id, {
        exerciseId: ex.id,
        sortOrder: seen.size,
        supersetGroup: null,
        targetSets: 3,
        targetReps: '8-12',
        targetWeightKg: null,
        targetRpe: null,
        restSeconds: 90,
        tempo: null,
        notes: null,
        exercise: {
          id: ex.id,
          name: ex.name,
          muscleGroup: ex.muscleGroup,
          equipment: ex.equipment,
          thumbnailUrl: ex.thumbnailUrl,
          youtubeVideoId: ex.youtubeVideoId,
          archivedAt: ex.archivedAt,
        },
      });
    }
  }
  return [...seen.values()];
}

function ClientWorkoutsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editSessionId = searchParams.get('session');
  const dateParam = searchParams.get('date');
  const qc = useQueryClient();
  const toast = useToast();
  const today = todayISO();

  const [tab, setTab] = useState<TabId>('today');
  const [date, setDate] = useState(() => (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today));

  useEffect(() => {
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      setDate(dateParam);
      setTab('today');
    }
  }, [dateParam]);
  const [video, setVideo] = useState<{ id: string; title: string } | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);

  // Rest timer state
  const [restLeft, setRestLeft] = useState(0);
  const [restPaused, setRestPaused] = useState(false);

  // Complete / Skip / Custom modals
  const [completing, setCompleting] = useState(false);
  const [rating, setRating] = useState<number>(5);
  const [finishNotes, setFinishNotes] = useState('');
  const [skipping, setSkipping] = useState(false);
  const [skipNotes, setSkipNotes] = useState('');
  const [customOpen, setCustomOpen] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customDate, setCustomDate] = useState(today);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [customExercises, setCustomExercises] = useState<Exercise[]>([]);
  const [painTarget, setPainTarget] = useState<{ open: boolean; exercise?: { id: string; name: string } | null }>({ open: false });
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  useEffect(() => {
    if (restLeft <= 0 || restPaused) return;
    const id = setInterval(() => {
      setRestLeft((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [restLeft, restPaused]);

  const startRest = (sec: number) => {
    setRestLeft(sec);
    setRestPaused(false);
  };

  const todayQ = useQuery({
    queryKey: ['me-today', date],
    queryFn: () => get<TodayWorkout>('me/workouts/today', { date }),
  });

  const editSessionQ = useQuery({
    queryKey: ['me-edit-session', editSessionId],
    queryFn: () => get<ClientSessionDetail>(`me/sessions/${editSessionId}`),
    enabled: !!editSessionId,
    retry: false,
  });

  const activeSessionId = todayQ.data?.session?.id ?? null;
  useEffect(() => {
    setCustomExercises([]);
  }, [date, activeSessionId, editSessionId]);

  useEffect(() => {
    if (customOpen) setCustomDate(date);
  }, [customOpen, date]);

  const programQ = useQuery({
    queryKey: ['me-program'],
    queryFn: () => get<ActiveProgramAssignment | null>('me/program'),
  });

  const sessionsQ = useQuery({
    queryKey: ['me-sessions'],
    queryFn: () => get<ClientSessionDetail[]>('me/sessions'),
  });

  const startMut = useMutation({
    mutationFn: (payload: { scheduledDate?: string; programDayId?: string; title?: string }) =>
      post<ClientSessionDetail>('me/sessions', payload),
    onSuccess: (created) => {
      toast.ok('Workout session started');
      setCustomOpen(false);
      setCustomTitle('');
      setCustomExercises([]);
      if (created?.scheduledDate) setDate(created.scheduledDate.slice(0, 10));
      qc.invalidateQueries({ queryKey: ['me-today'] });
      qc.invalidateQueries({ queryKey: ['me-sessions'] });
      qc.invalidateQueries({ queryKey: ['me-schedule'] });
    },
    onError: toast.error,
  });

  const completeMut = useMutation({
    mutationFn: (sessionId: string) =>
      post<ClientSessionDetail>(`me/sessions/${sessionId}/complete`, {
        rating,
        ...(finishNotes.trim() ? { notes: finishNotes.trim() } : {}),
      }),
    onSuccess: (_data, sessionId) => {
      toast.ok('Workout updated — great job!');
      setCompleting(false);
      setFinishNotes('');
      setCustomExercises([]);
      qc.invalidateQueries({ queryKey: ['me-today'] });
      qc.invalidateQueries({ queryKey: ['me-sessions'] });
      qc.invalidateQueries({ queryKey: ['me-schedule'] });
      qc.invalidateQueries({ queryKey: ['me-edit-session', sessionId] });
    },
    onError: toast.error,
  });

  const skipMut = useMutation({
    mutationFn: (sessionId: string) =>
      post<ClientSessionDetail>(`me/sessions/${sessionId}/skip`, {
        ...(skipNotes.trim() ? { notes: skipNotes.trim() } : {}),
      }),
    onSuccess: () => {
      toast.ok('Session marked as skipped');
      setSkipping(false);
      setSkipNotes('');
      qc.invalidateQueries({ queryKey: ['me-today'] });
      qc.invalidateQueries({ queryKey: ['me-sessions'] });
      qc.invalidateQueries({ queryKey: ['me-schedule'] });
    },
    onError: toast.error,
  });

  const deleteSessionMut = useMutation({
    mutationFn: (sessionId: string) => del(`me/sessions/${sessionId}`),
    onSuccess: () => {
      toast.ok('Session deleted');
      setCustomExercises([]);
      if (editSessionId) {
        router.replace('/me/workouts', { scroll: false });
        setTab('history');
      }
      qc.invalidateQueries({ queryKey: ['me-today'] });
      qc.invalidateQueries({ queryKey: ['me-sessions'] });
      qc.invalidateQueries({ queryKey: ['me-schedule'] });
    },
    onError: toast.error,
  });

  const w = todayQ.data;
  const activeSession = w?.session ?? null;
  const editingSession = editSessionId ? (editSessionQ.data ?? null) : null;
  const targetSession = editSessionId ? editingSession : activeSession;
  const matchedEditProgramDay =
    editingSession?.programDayId && programQ.data?.program.days
      ? programQ.data.program.days.find((d) => d.id === editingSession.programDayId) ?? null
      : null;

  function openCompletingFor(s: ClientSessionDetail) {
    setRating(s.rating ?? 5);
    setFinishNotes(s.notes ?? '');
    setCompleting(true);
  }

  function closeEditor() {
    setCustomExercises([]);
    router.replace('/me/workouts', { scroll: false });
    setTab('history');
  }

  return (
    <>
      <PageHeader
        title="Workouts"
        note="Log your sets, watch movement demos, open coach guides, and track your split."
        actions={
          <button
            type="button"
            onClick={() => {
              setCustomDate(date);
              setCustomOpen(true);
            }}
            className="btn btn-quiet"
          >
            + Custom Session
          </button>
        }
      />

      {editSessionId ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={closeEditor} className="btn btn-quiet btn-sm">
              ← Back to Session History
            </button>
          </div>

          {editSessionQ.isLoading ? (
            <div className="panel"><LoadingRows rows={6} /></div>
          ) : editSessionQ.isError || !editingSession ? (
            <ErrorNote error={editSessionQ.error ?? new Error('Session not found')} retry={() => editSessionQ.refetch()} />
          ) : (
            (() => {
              const editList = buildSessionExercises(editingSession, matchedEditProgramDay, customExercises);
              return (
                <>
                  <div className="panel flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Chip tone={editingSession.programDayId ? 'blue' : 'grey'}>
                          {editingSession.programDayId ? 'Programmed Session' : 'Custom Session'}
                        </Chip>
                        <Chip tone={editingSession.status === 'COMPLETED' ? 'green' : editingSession.status === 'SKIPPED' ? 'yellow' : 'blue'}>
                          {editingSession.status === 'COMPLETED' ? 'Completed' : editingSession.status === 'SKIPPED' ? 'Skipped' : 'In Progress'}
                        </Chip>
                      </div>
                      <h2 className="mt-1.5 text-lg font-bold text-ink">{editingSession.title}</h2>
                      <p className="mt-0.5 text-xs font-medium text-ink-2">
                        {fmtDay(editingSession.scheduledDate)}
                        {editingSession.durationSec ? ` · ${dur(editingSession.durationSec)}` : ''}
                        {editingSession.rating ? ` · Rated ${editingSession.rating}/5` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!editingSession.programDayId && editingSession.status !== 'SKIPPED' ? (
                        <button type="button" onClick={() => setPickerOpen(true)} className="btn btn-quiet">
                          + Add Exercise
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setPainTarget({ open: true, exercise: null })}
                        className="btn btn-quiet text-red"
                      >
                        Report Discomfort
                      </button>
                      {editingSession.status !== 'COMPLETED' ? (
                        <button
                          type="button"
                          disabled={deleteSessionMut.isPending}
                          onClick={() => {
                            if (confirm(`Delete "${editingSession.title}"?`)) deleteSessionMut.mutate(editingSession.id);
                          }}
                          className="btn btn-quiet text-red"
                        >
                          Delete
                        </button>
                      ) : null}
                      {editingSession.status !== 'SKIPPED' ? (
                        <button
                          type="button"
                          onClick={() => openCompletingFor(editingSession)}
                          className="btn btn-primary"
                        >
                          {editingSession.status === 'COMPLETED' ? 'Update Rating & Notes' : 'Finish Workout ✓'}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {editList.length === 0 ? (
                    <div className="panel">
                      <Empty
                        title="No exercises in this session yet"
                        action={
                          !editingSession.programDayId && editingSession.status !== 'SKIPPED' ? (
                            <button type="button" onClick={() => setPickerOpen(true)} className="btn btn-primary">
                              + Add Exercise
                            </button>
                          ) : undefined
                        }
                      >
                        Add exercises to log or update sets for this session.
                      </Empty>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {editList.map((de, idx) => (
                        <ExerciseLoggerCard
                          key={`${editingSession.id}-${de.exerciseId}-${idx}`}
                          de={de}
                          session={editingSession}
                          onWatchVideo={setVideo}
                          onOpenHistory={setHistoryId}
                          onStartRest={startRest}
                          onReportPain={(ex) => setPainTarget({ open: true, exercise: ex })}
                        />
                      ))}
                    </div>
                  )}
                </>
              );
            })()
          )}
        </div>
      ) : (
        <>
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { id: 'today', label: "Today's Player" },
              { id: 'program', label: 'My Program' },
              { id: 'history', label: 'Session History' },
            ]}
          />

      {/* Rest Timer Banner */}
      {restLeft > 0 ? (
        <div className="sticky top-3 z-20 mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] bg-ink px-5 py-3.5 text-white shadow-lg">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-blue-400" />
            <span className="text-sm font-semibold text-slate-300">Rest Timer</span>
            <span className="text-2xl font-bold tabular-nums text-white">{fmtClock(restLeft)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setRestLeft((s) => Math.max(0, s - 15))} className="rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20">-15s</button>
            <button type="button" onClick={() => setRestLeft((s) => s + 15)} className="rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20">+15s</button>
            <button type="button" onClick={() => setRestPaused((p) => !p)} className="rounded-md bg-blue px-3 py-1 text-xs font-bold text-white hover:bg-blue-deep">
              {restPaused ? 'Resume' : 'Pause'}
            </button>
            <button type="button" onClick={() => setRestLeft(0)} className="rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20">Dismiss</button>
          </div>
        </div>
      ) : null}

      {/* TAB 1: TODAY'S PLAYER */}
      {tab === 'today' ? (
        <div className="space-y-6">
          <div className="panel flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <label className="text-sm font-semibold text-ink-2" htmlFor="workout-date">Workout date:</label>
              <input
                id="workout-date"
                type="date"
                className="input max-w-[11rem]"
                value={date}
                onChange={(e) => setDate(e.target.value || today)}
              />
            </div>

            {activeSession ? (
              <div className="flex flex-wrap items-center gap-2">
                {activeSession.status === 'IN_PROGRESS' ? (
                  <>
                    {!activeSession.programDayId ? (
                      <>
                        <button type="button" onClick={() => setPickerOpen(true)} className="btn btn-quiet">
                          + Add Exercise
                        </button>
                        <button
                          type="button"
                          disabled={deleteSessionMut.isPending}
                          onClick={() => {
                            if (confirm('Delete this custom session?')) deleteSessionMut.mutate(activeSession.id);
                          }}
                          className="btn btn-quiet text-red"
                        >
                          Delete
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setPainTarget({ open: true, exercise: null })}
                      className="btn btn-quiet text-red"
                    >
                      Report Discomfort
                    </button>
                    {activeSession.programDayId && w?.programDay && !w.programDay.isRestDay ? (
                      <button type="button" onClick={() => setSkipping(true)} className="btn btn-quiet">
                        Skip Day
                      </button>
                    ) : null}
                    <button type="button" onClick={() => setCompleting(true)} className="btn btn-primary">
                      Finish Workout ✓
                    </button>
                  </>
                ) : activeSession.status === 'COMPLETED' ? (
                  <>
                    <Chip tone="green">Workout Completed</Chip>
                    <button
                      type="button"
                      onClick={() => openCompletingFor(activeSession)}
                      className="btn btn-quiet btn-sm"
                    >
                      Update Rating &amp; Notes
                    </button>
                    <button
                      type="button"
                      disabled
                      title="Completed sessions cannot be deleted. Ask your coach if this was a mistake."
                      className="btn btn-quiet btn-sm cursor-not-allowed text-ink-3 opacity-60"
                    >
                      Delete
                    </button>
                  </>
                ) : (
                  <>
                    <Chip tone="yellow">Skipped</Chip>
                    <button
                      type="button"
                      disabled={deleteSessionMut.isPending}
                      onClick={() => {
                        if (confirm(`Delete "${activeSession.title}"?`)) deleteSessionMut.mutate(activeSession.id);
                      }}
                      className="btn btn-quiet btn-sm text-red"
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            ) : w?.programDay && !w.programDay.isRestDay ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={startMut.isPending}
                  onClick={() => startMut.mutate({ scheduledDate: date, programDayId: w.programDay!.id })}
                  className="btn btn-primary"
                >
                  {startMut.isPending ? 'Starting…' : 'Start Workout →'}
                </button>
              </div>
            ) : null}
          </div>

          {todayQ.isLoading ? (
            <div className="panel"><LoadingRows rows={6} /></div>
          ) : todayQ.isError ? (
            <ErrorNote error={todayQ.error} retry={() => todayQ.refetch()} />
          ) : activeSession && !activeSession.programDayId ? (
            (() => {
              const seen = new Map<string, DayExercise>();
              for (const s of activeSession.sets) {
                if (!seen.has(s.exerciseId)) {
                  seen.set(s.exerciseId, {
                    exerciseId: s.exerciseId,
                    sortOrder: seen.size,
                    supersetGroup: null,
                    targetSets: 3,
                    targetReps: '8-12',
                    targetWeightKg: null,
                    targetRpe: null,
                    restSeconds: 90,
                    tempo: null,
                    notes: null,
                    exercise: {
                      id: s.exercise.id,
                      name: s.exercise.name,
                      muscleGroup: s.exercise.muscleGroup,
                      equipment: null,
                      thumbnailUrl: null,
                      youtubeVideoId: null,
                      archivedAt: null,
                    },
                  });
                }
              }
              for (const ex of customExercises) {
                if (!seen.has(ex.id)) {
                  seen.set(ex.id, {
                    exerciseId: ex.id,
                    sortOrder: seen.size,
                    supersetGroup: null,
                    targetSets: 3,
                    targetReps: '8-12',
                    targetWeightKg: null,
                    targetRpe: null,
                    restSeconds: 90,
                    tempo: null,
                    notes: null,
                    exercise: {
                      id: ex.id,
                      name: ex.name,
                      muscleGroup: ex.muscleGroup,
                      equipment: ex.equipment,
                      thumbnailUrl: ex.thumbnailUrl,
                      youtubeVideoId: ex.youtubeVideoId,
                      archivedAt: ex.archivedAt,
                    },
                  });
                }
              }
              const customList = [...seen.values()];
              return (
                <div className="space-y-5">
                  <div className="panel flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div>
                      <Chip tone="blue">Custom Session</Chip>
                      <h2 className="mt-1.5 text-lg font-bold text-ink">{activeSession.title}</h2>
                    </div>
                    {activeSession.status !== 'SKIPPED' ? (
                      <button type="button" onClick={() => setPickerOpen(true)} className="btn btn-primary btn-sm">
                        + Add Exercise
                      </button>
                    ) : null}
                  </div>
                  {customList.length === 0 ? (
                    <div className="panel">
                      <Empty
                        title="No exercises added yet"
                        action={
                          activeSession.status !== 'SKIPPED' ? (
                            <button type="button" onClick={() => setPickerOpen(true)} className="btn btn-primary">
                              + Add Exercise
                            </button>
                          ) : undefined
                        }
                      >
                        Pick exercises from the library to log sets, reps, weight, time, or distance for this session.
                      </Empty>
                    </div>
                  ) : (
                    customList.map((de) => (
                      <ExerciseLoggerCard
                        key={de.exerciseId}
                        de={de}
                        session={activeSession}
                        previous={w?.previous[de.exerciseId]}
                        onWatchVideo={setVideo}
                        onOpenHistory={setHistoryId}
                        onStartRest={startRest}
                        onReportPain={(ex) => setPainTarget({ open: true, exercise: ex })}
                      />
                    ))
                  )}
                </div>
              );
            })()
          ) : !w?.programDay ? (
            <div className="panel">
              <Empty
                title="No workout scheduled for this date"
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Link href="/me/calendar" className="btn btn-quiet">
                      View Calendar
                    </Link>
                    <button type="button" onClick={() => setCustomOpen(true)} className="btn btn-primary">
                      Log a custom workout
                    </button>
                  </div>
                }
              >
                {w?.assignment ? 'This date is outside your scheduled training weekdays.' : 'Ask your coach to assign a workout program, or log a custom session.'}
              </Empty>
            </div>
          ) : w.programDay.isRestDay ? (
            <div className="panel">
              <Empty title={`${w.programDay.name} (Rest Day)`} action={<button type="button" onClick={() => setCustomOpen(true)} className="btn btn-quiet">Log extra activity</button>}>
                {w.programDay.notes || 'Take today to recover, hydrate, and hit your step goal.'}
              </Empty>
            </div>
          ) : !activeSession ? (
            <div className="panel overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule bg-paper/60 px-5 py-4">
                <div>
                  <span className="chip chip-blue">Day {w.programDay.dayNumber}</span>
                  <h2 className="mt-2 text-xl font-bold text-ink">{w.programDay.name}</h2>
                  {w.programDay.notes ? <p className="mt-1 text-sm text-ink-2">{w.programDay.notes}</p> : null}
                </div>
                <button
                  type="button"
                  disabled={startMut.isPending}
                  onClick={() => startMut.mutate({ scheduledDate: date, programDayId: w.programDay!.id })}
                  className="btn btn-primary"
                >
                  {startMut.isPending ? 'Starting…' : 'Start Workout →'}
                </button>
              </div>
              <ul className="divide-y divide-rule">
                {w.programDay.exercises.map((de, idx) => (
                  <li key={de.id ?? `${de.exerciseId}-${idx}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div className="flex items-center gap-3.5">
                      {de.exercise.youtubeVideoId ? (
                        <VideoThumb
                          videoId={de.exercise.youtubeVideoId}
                          thumbnailUrl={de.exercise.thumbnailUrl}
                          title={de.exercise.name}
                          onPlay={() => setVideo({ id: de.exercise.youtubeVideoId!, title: de.exercise.name })}
                        />
                      ) : null}
                      <div>
                        <p className="font-bold text-ink">{de.exercise.name}</p>
                        <p className="text-xs font-medium text-ink-2">
                          {de.targetSets} sets × {de.targetReps}
                          {de.targetWeightKg != null ? ` · ${de.targetWeightKg} kg` : ''}
                          {de.restSeconds != null ? ` · ${de.restSeconds}s rest` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {de.exercise.attachmentName ? (
                        <button type="button" onClick={() => openExerciseFile(de.exerciseId, 'me').catch(toast.error)} className="btn btn-quiet btn-sm">
                          Guide
                        </button>
                      ) : null}
                      <button type="button" onClick={() => setHistoryId(de.exerciseId)} className="btn btn-quiet btn-sm">
                        History
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="space-y-5">
              {w.programDay.exercises.map((de, idx) => (
                <ExerciseLoggerCard
                  key={de.id ?? `${de.exerciseId}-${idx}`}
                  de={de}
                  session={activeSession}
                  previous={w.previous[de.exerciseId]}
                  onWatchVideo={setVideo}
                  onOpenHistory={setHistoryId}
                  onStartRest={startRest}
                  onReportPain={(ex) => setPainTarget({ open: true, exercise: ex })}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 2: MY PROGRAM */}
      {tab === 'program' ? (
        programQ.isLoading ? (
          <div className="panel"><LoadingRows rows={6} /></div>
        ) : programQ.isError ? (
          <ErrorNote error={programQ.error} retry={() => programQ.refetch()} />
        ) : !programQ.data ? (
          <div className="panel"><Empty title="No active program assigned">Your coach hasn&apos;t assigned a workout plan yet. Message them anytime.</Empty></div>
        ) : (
          <div className="space-y-6">
            <div className="panel p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <Chip tone="green">Active Program</Chip>
                  <h2 className="mt-2 text-2xl font-bold text-ink">{programQ.data.program.name}</h2>
                  {programQ.data.program.goal ? <p className="mt-1 text-sm font-medium text-ink-2">{programQ.data.program.goal}</p> : null}
                  {programQ.data.program.description ? <p className="mt-2 max-w-[64ch] text-sm text-ink-2">{programQ.data.program.description}</p> : null}
                </div>
                <div className="text-right text-xs font-semibold text-ink-2">
                  <p>Started {fmtDay(programQ.data.startDate)}</p>
                  <p className="mt-1">
                    Training days: {programQ.data.trainingWeekdays.map((d) => WEEKDAYS[d - 1]).join(', ')}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {programQ.data.program.days.map((day) => (
                <div key={day.id} className="panel overflow-hidden">
                  <div className="flex items-center justify-between border-b border-rule bg-paper/70 px-5 py-3.5">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-ink-3">Day {day.dayNumber}</span>
                      <h3 className="text-base font-bold text-ink">{day.name}</h3>
                    </div>
                    {day.isRestDay ? <Chip>Rest Day</Chip> : <Chip tone="blue">{day.exercises.length} exercises</Chip>}
                  </div>
                  {day.isRestDay ? (
                    <p className="p-5 text-sm text-ink-2">{day.notes || 'Scheduled recovery day.'}</p>
                  ) : (
                    <ul className="divide-y divide-rule">
                      {day.exercises.map((de, idx) => (
                        <li key={de.id ?? `${de.exerciseId}-${idx}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                          <div className="flex min-w-0 items-center gap-3">
                            {de.exercise.youtubeVideoId ? (
                              <VideoThumb
                                videoId={de.exercise.youtubeVideoId}
                                thumbnailUrl={de.exercise.thumbnailUrl}
                                title={de.exercise.name}
                                onPlay={() => setVideo({ id: de.exercise.youtubeVideoId!, title: de.exercise.name })}
                              />
                            ) : null}
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-ink">{de.exercise.name}</p>
                              <p className="text-xs text-ink-3">
                                {de.targetSets} × {de.targetReps}
                                {de.targetWeightKg != null ? ` · ${de.targetWeightKg} kg` : ''}
                                {de.targetRpe != null ? ` · RPE ${de.targetRpe}` : ''}
                              </p>
                            </div>
                          </div>
                          {de.exercise.attachmentName ? (
                            <button type="button" onClick={() => openExerciseFile(de.exerciseId, 'me').catch(toast.error)} className="btn btn-quiet btn-sm shrink-0">
                              Guide
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
        )
      ) : null}

      {/* TAB 3: SESSION HISTORY */}
      {tab === 'history' ? (
        sessionsQ.isLoading ? (
          <div className="panel"><LoadingRows rows={5} /></div>
        ) : sessionsQ.isError ? (
          <ErrorNote error={sessionsQ.error} retry={() => sessionsQ.refetch()} />
        ) : (sessionsQ.data ?? []).length === 0 ? (
          <div className="panel"><Empty title="No logged sessions yet">Your completed and skipped workouts over the last 30 days appear here.</Empty></div>
        ) : (
          <div className="space-y-3">
            {(sessionsQ.data ?? []).map((s) => (
              <div key={s.id} className="panel p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-ink">{s.title}</h3>
                      <Chip tone={s.status === 'COMPLETED' ? 'green' : s.status === 'SKIPPED' ? 'yellow' : 'blue'}>
                        {s.status === 'COMPLETED' ? 'Completed' : s.status === 'SKIPPED' ? 'Skipped' : 'In Progress'}
                      </Chip>
                    </div>
                    <p className="mt-1 text-xs font-medium text-ink-2">
                      {fmtDay(s.scheduledDate)}
                      {s.durationSec ? ` · ${dur(s.durationSec)}` : ''}
                      {s.rating ? ` · Rated ${s.rating}/5` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-ink-3">{s.sets.length} sets logged</span>
                    {s.sets.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setExpandedSessionId((cur) => (cur === s.id ? null : s.id))}
                        className="btn btn-text btn-sm text-xs"
                      >
                        {expandedSessionId === s.id ? 'Hide sets' : 'View sets'}
                      </button>
                    ) : null}
                    {s.status !== 'SKIPPED' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomExercises([]);
                          router.replace(`/me/workouts?session=${s.id}`, { scroll: false });
                        }}
                        className="btn btn-text btn-sm text-xs"
                      >
                        Edit
                      </button>
                    ) : null}
                    {s.status !== 'COMPLETED' ? (
                      <button
                        type="button"
                        disabled={deleteSessionMut.isPending}
                        onClick={() => {
                          if (confirm(`Delete "${s.title}"?`)) deleteSessionMut.mutate(s.id);
                        }}
                        className="btn btn-text btn-sm text-xs text-red"
                      >
                        Delete
                      </button>
                    ) : null}
                  </div>
                </div>
                {s.notes ? <p className="mt-2.5 rounded-[var(--radius-control)] bg-paper px-3 py-2 text-xs text-ink-2">{s.notes}</p> : null}
                {expandedSessionId === s.id && s.sets.length > 0 ? (
                  <div className="mt-3 space-y-2 border-t border-rule pt-3">
                    {Object.values(
                      s.sets.reduce<Record<string, { name: string; sets: typeof s.sets }>>((acc, set) => {
                        const g = acc[set.exerciseId] ?? { name: set.exercise.name, sets: [] };
                        g.sets.push(set);
                        acc[set.exerciseId] = g;
                        return acc;
                      }, {}),
                    ).map((grp) => (
                      <div key={grp.name} className="rounded-[var(--radius-control)] bg-paper px-3 py-2">
                        <p className="text-xs font-bold text-ink">{grp.name}</p>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {grp.sets.map((st) => (
                            <span key={st.id} className="chip chip-grey">
                              #{st.setNumber}:{' '}
                              {[
                                st.weightKg != null || st.reps != null ? `${st.weightKg ?? 0}kg × ${st.reps ?? 0}` : null,
                                st.durationSec != null ? `${st.durationSec}s` : null,
                                st.distanceM != null ? `${st.distanceM}m` : null,
                                st.rpe != null ? `@ RPE ${st.rpe}` : null,
                              ].filter(Boolean).join(' · ') || 'Logged'}
                              {st.notes ? ` (${st.notes})` : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )
      ) : null}
        </>
      )}

      {/* Modals */}
      <VideoDialog video={video} onClose={() => setVideo(null)} />
      <ExerciseHistorySheet exerciseId={historyId} onClose={() => setHistoryId(null)} />

      <Sheet
        open={completing && !!targetSession}
        onClose={() => setCompleting(false)}
        title={targetSession?.status === 'COMPLETED' ? 'Update Session Details' : 'Finish Workout'}
        footer={
          <>
            <button className="btn btn-quiet" onClick={() => setCompleting(false)}>Cancel</button>
            <button
              className="btn btn-primary"
              disabled={completeMut.isPending}
              onClick={() => targetSession && completeMut.mutate(targetSession.id)}
            >
              {completeMut.isPending ? 'Saving…' : targetSession?.status === 'COMPLETED' ? 'Save Details ✓' : 'Complete Workout ✓'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <span className="label mb-1.5 block">How did this session feel? (1–5)</span>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  className={clsx(
                    'flex-1 rounded-[var(--radius-control)] border py-2 text-sm font-bold',
                    rating === n ? 'border-blue bg-blue text-white' : 'border-rule-strong bg-surface text-ink-2 hover:bg-paper',
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <Field label="Session notes" hint="Optional. Your coach can read these.">
            <textarea
              className="input"
              placeholder="PRs, fatigue, form notes…"
              value={finishNotes}
              onChange={(e) => setFinishNotes(e.target.value)}
              maxLength={2000}
            />
          </Field>
        </div>
      </Sheet>

      <Sheet
        open={skipping && !!activeSession}
        onClose={() => setSkipping(false)}
        title="Skip Workout"
        footer={
          <>
            <button className="btn btn-quiet" onClick={() => setSkipping(false)}>Cancel</button>
            <button
              className="btn btn-danger"
              disabled={skipMut.isPending}
              onClick={() => activeSession && skipMut.mutate(activeSession.id)}
            >
              {skipMut.isPending ? 'Skipping…' : 'Mark as Skipped'}
            </button>
          </>
        }
      >
        <Field label="Reason (optional)" hint="Let your coach know why you skipped today.">
          <textarea
            className="input"
            placeholder="Traveling, feeling unwell, extra rest…"
            value={skipNotes}
            onChange={(e) => setSkipNotes(e.target.value)}
            maxLength={500}
          />
        </Field>
      </Sheet>

      <Sheet
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        title="Log Custom Session"
        footer={
          <>
            <button className="btn btn-quiet" onClick={() => setCustomOpen(false)}>Cancel</button>
            <button
              className="btn btn-primary"
              disabled={startMut.isPending || !customTitle.trim()}
              onClick={() => startMut.mutate({ scheduledDate: customDate || date, title: customTitle.trim() })}
            >
              {startMut.isPending ? 'Creating…' : 'Create Session'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Workout title">
            <input
              className="input"
              placeholder="e.g. 30 min Zone 2 Run, Mobility Flow"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              maxLength={120}
            />
          </Field>
          <Field label="Workout date" hint="You can schedule a custom workout for today, a past day, or a future day.">
            <input
              type="date"
              className="input max-w-[12rem]"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value || today)}
            />
          </Field>
        </div>
      </Sheet>

      <ExercisePickerSheet
        open={pickerOpen && !!targetSession}
        onClose={() => setPickerOpen(false)}
        selectedIds={
          new Set([
            ...(targetSession?.sets.map((s) => s.exerciseId) ?? []),
            ...customExercises.map((e) => e.id),
          ])
        }
        onPick={(ex) => {
          setCustomExercises((cur) => (cur.some((e) => e.id === ex.id) ? cur : [...cur, ex]));
          setPickerOpen(false);
        }}
      />

      <PainReportSheet
        open={painTarget.open}
        onClose={() => setPainTarget({ open: false })}
        sessionId={targetSession?.id}
        defaultExercise={painTarget.exercise}
        exerciseOptions={
          targetSession
            ? buildSessionExercises(targetSession, editSessionId ? matchedEditProgramDay : w?.programDay, customExercises).map((de) => ({
                id: de.exerciseId,
                name: de.exercise.name,
              }))
            : w?.programDay?.exercises.map((de) => ({ id: de.exerciseId, name: de.exercise.name }))
        }
      />
    </>
  );
}

export default function ClientWorkoutsPage() {
  return (
    <Suspense fallback={<div className="panel"><LoadingRows rows={6} /></div>}>
      <ClientWorkoutsInner />
    </Suspense>
  );
}
