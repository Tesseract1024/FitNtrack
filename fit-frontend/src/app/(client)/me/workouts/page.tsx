'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExerciseHistorySheet } from '@/components/exercise-history-sheet';
import { PainReportSheet } from '@/components/pain-reports';
import { useToast } from '@/components/toast';
import { Chip, Empty, ErrorNote, Field, LoadingRows, PageHeader, Sheet, Tabs } from '@/components/ui';
import { VideoDialog, VideoThumb } from '@/components/video';
import { apiPage, del, get, post, put } from '@/lib/api';
import { openExerciseFile } from '@/lib/exercise-files';
import { addDaysISO, WEEKDAYS, dur, fmtDay, titleCase, todayISO } from '@/lib/format';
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
  onRegisterFlusher,
}: {
  de: DayExercise;
  session: ClientSessionDetail;
  previous?: { date: string; sets: { setNumber: number; reps: number | null; weightKg: number | null }[] };
  onWatchVideo: (video: { id: string; title: string }) => void;
  onOpenHistory: (exerciseId: string) => void;
  onStartRest: (sec: number) => void;
  onReportPain: (exercise: { id: string; name: string }) => void;
  onRegisterFlusher?: (key: string, flusher: (() => Promise<void>) | null) => void;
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

  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const setsRef = useRef(sets);
  setsRef.current = sets;
  const mutateSetsAsync = saveMut.mutateAsync;

  useEffect(() => {
    if (!onRegisterFlusher) return;
    const key = `${session.id}:${de.exerciseId}`;
    onRegisterFlusher(key, () =>
      dirtyRef.current ? mutateSetsAsync(setsRef.current).then(() => undefined) : Promise.resolve(),
    );
    return () => onRegisterFlusher(key, null);
  }, [session.id, de.exerciseId, onRegisterFlusher, mutateSetsAsync]);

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
                  <label className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center sm:min-h-0 sm:min-w-0">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-[var(--color-blue)] sm:h-4 sm:w-4"
                      checked={row.isWarmup}
                      disabled={isLocked}
                      onChange={(e) => updateSet(idx, { isWarmup: e.target.checked })}
                      aria-label={`Set ${row.setNumber} warmup`}
                    />
                  </label>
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
                    aria-pressed={row.completed}
                    aria-label={row.completed ? `Set ${row.setNumber} completed` : `Mark set ${row.setNumber} complete`}
                    className={clsx(
                      'inline-flex h-11 w-11 items-center justify-center rounded-full border transition-colors sm:h-9 sm:w-9',
                      row.completed
                        ? 'border-green bg-green text-white shadow-sm hover:bg-green/90'
                        : 'border-rule-strong bg-surface text-ink-3 hover:border-green hover:text-green',
                    )}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </button>
                </td>
                <td className="num">
                  {sets.length > 1 && !isLocked ? (
                    <button type="button" onClick={() => removeSet(idx)} aria-label={`Remove set ${row.setNumber}`} className="btn btn-text min-h-[44px] min-w-[44px] text-base text-red sm:min-h-[1.9rem] sm:min-w-0 sm:text-xs">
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
          equipment: s.exercise.equipment ?? null,
          thumbnailUrl: s.exercise.thumbnailUrl ?? null,
          youtubeVideoId: s.exercise.youtubeVideoId ?? null,
          attachmentName: s.exercise.attachmentName ?? null,
          attachmentMime: s.exercise.attachmentMime ?? null,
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

  // Elapsed workout timer (starts from 00:00 when logging starts)
  const [workoutSec, setWorkoutSec] = useState(0);
  const [workoutPaused, setWorkoutPaused] = useState(false);

  // Complete / Skip / Custom modals
  const [completing, setCompleting] = useState(false);
  const [workoutMinutes, setWorkoutMinutes] = useState(5);
  const [editingTime, setEditingTime] = useState(false);
  const [rating, setRating] = useState<number>(3);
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
  const [historyDays, setHistoryDays] = useState<30 | 90 | 180>(30);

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
  const activeSessionStatus = todayQ.data?.session?.status ?? null;
  useEffect(() => {
    setCustomExercises([]);
    setWorkoutSec(0);
    setWorkoutPaused(false);
  }, [date, activeSessionId, editSessionId]);

  useEffect(() => {
    if (activeSessionStatus !== 'IN_PROGRESS' || workoutPaused || completing) return;
    const id = setInterval(() => {
      setWorkoutSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [activeSessionStatus, workoutPaused, completing]);

  useEffect(() => {
    if (customOpen) setCustomDate(date);
  }, [customOpen, date]);

  const programQ = useQuery({
    queryKey: ['me-program'],
    queryFn: () => get<ActiveProgramAssignment | null>('me/program'),
  });

  const sessionsQ = useQuery({
    queryKey: ['me-sessions', historyDays, today],
    queryFn: () =>
      get<ClientSessionDetail[]>('me/sessions', {
        from: addDaysISO(today, -(historyDays - 1)),
        to: today,
      }),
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

  const dirtyFlushersRef = useRef<Map<string, () => Promise<void>>>(new Map());
  const registerFlusher = useCallback((key: string, flusher: (() => Promise<void>) | null) => {
    if (flusher) dirtyFlushersRef.current.set(key, flusher);
    else dirtyFlushersRef.current.delete(key);
  }, []);

  const completeMut = useMutation({
    mutationFn: async (sessionId: string) => {
      await Promise.all([...dirtyFlushersRef.current.values()].map((flush) => flush()));
      return post<ClientSessionDetail>(`me/sessions/${sessionId}/complete`, {
        durationSec: Math.max(0, Math.round(workoutMinutes)) * 60,
        rating,
        ...(finishNotes.trim() ? { notes: finishNotes.trim() } : {}),
      });
    },
    onSuccess: (_data, sessionId) => {
      toast.ok('Workout saved successfully');
      setCompleting(false);
      setEditingTime(false);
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

  const hasInProgressWorkout = targetSession?.status === 'IN_PROGRESS';
  useEffect(() => {
    const win = window as { __fitntrackActiveWorkout?: boolean };
    win.__fitntrackActiveWorkout = hasInProgressWorkout;
    return () => {
      win.__fitntrackActiveWorkout = false;
    };
  }, [hasInProgressWorkout]);

  useEffect(() => {
    if (!hasInProgressWorkout) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasInProgressWorkout]);
  const matchedEditProgramDay =
    editingSession?.programDayId && programQ.data?.program.days
      ? programQ.data.program.days.find((d) => d.id === editingSession.programDayId) ?? null
      : null;

  function openCompletingFor(s: ClientSessionDetail) {
    const minsFromSession = s.durationSec ? Math.max(1, Math.round(s.durationSec / 60)) : null;
    const minsFromTimer = workoutSec >= 60 ? Math.round(workoutSec / 60) : null;
    setWorkoutMinutes(minsFromSession ?? minsFromTimer ?? 5);
    setEditingTime(false);
    setRating(s.rating ?? 3);
    setFinishNotes(s.notes ?? '');
    setCompleting(true);
  }

  function formatTimer(sec: number) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${String(h).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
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
                          onRegisterFlusher={registerFlusher}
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
        <div className="sticky top-[calc(4rem+var(--safe-area-top))] z-20 mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] bg-ink px-4 py-3 text-white shadow-lg sm:px-5 sm:py-3.5 lg:top-3">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-blue-400" />
            <span className="text-sm font-semibold text-slate-300">Rest Timer</span>
            <span className="text-2xl font-bold tabular-nums text-white">{fmtClock(restLeft)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setRestLeft((s) => Math.max(0, s - 15))} className="min-h-[40px] rounded-md border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/20">-15s</button>
            <button type="button" onClick={() => setRestLeft((s) => s + 15)} className="min-h-[40px] rounded-md border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/20">+15s</button>
            <button type="button" onClick={() => setRestPaused((p) => !p)} className="min-h-[40px] rounded-md bg-blue px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-deep">
              {restPaused ? 'Resume' : 'Pause'}
            </button>
            <button type="button" onClick={() => setRestLeft(0)} className="min-h-[40px] rounded-md border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/20">Dismiss</button>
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
                    <div className="inline-flex items-center gap-2 rounded-full border border-rule-strong bg-paper px-3 py-1.5 text-sm font-bold text-ink">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-blue" aria-hidden="true">
                        <circle cx="12" cy="13" r="8" />
                        <path d="M12 9v4l2 2" />
                        <path d="M5 3L2 6" />
                        <path d="M22 6l-3-3" />
                        <path d="M10 2h4" />
                      </svg>
                      <span className="tabular-nums">{formatTimer(workoutSec)}</span>
                      <button
                        type="button"
                        onClick={() => setWorkoutPaused((p) => !p)}
                        aria-label={workoutPaused ? 'Resume workout timer' : 'Pause workout timer'}
                        className="ml-0.5 inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface text-ink-2 hover:bg-blue hover:text-white sm:h-7 sm:w-7"
                      >
                        {workoutPaused ? (
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4" /></svg>
                        ) : (
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></svg>
                        )}
                      </button>
                    </div>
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
                    <button type="button" onClick={() => openCompletingFor(activeSession)} className="btn btn-primary">
                      Complete Workout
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
                  {startMut.isPending ? 'Starting…' : 'Log This Workout'}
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
                      equipment: s.exercise.equipment ?? null,
                      thumbnailUrl: s.exercise.thumbnailUrl ?? null,
                      youtubeVideoId: s.exercise.youtubeVideoId ?? null,
                      attachmentName: s.exercise.attachmentName ?? null,
                      attachmentMime: s.exercise.attachmentMime ?? null,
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
            programQ.data && programQ.data.program.days.some((d) => !d.isRestDay) ? (
              <div className="panel overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-paper/60 px-5 py-4">
                  <div>
                    <Chip tone={programQ.data.trainingWeekdays.length === 0 ? 'green' : 'blue'}>
                      {programQ.data.trainingWeekdays.length === 0 ? 'Flexible Schedule' : 'Catch-up / Off Day'}
                    </Chip>
                    <h2 className="mt-2 text-lg font-bold text-ink">
                      {programQ.data.trainingWeekdays.length === 0
                        ? 'Choose a workout to complete today'
                        : 'No workout scheduled — pick any day from your program'}
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-2">
                      {programQ.data.program.name}
                      {programQ.data.endDate ? ` · Active until ${fmtDay(programQ.data.endDate)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link href="/me/calendar" className="btn btn-quiet btn-sm">
                      View Calendar
                    </Link>
                    <button type="button" onClick={() => setCustomOpen(true)} className="btn btn-quiet btn-sm">
                      + Custom Workout
                    </button>
                  </div>
                </div>
                <ul className="divide-y divide-rule">
                  {programQ.data.program.days
                    .filter((d) => !d.isRestDay)
                    .map((day) => (
                      <li key={day.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                        <div>
                          <span className="text-[0.7rem] font-extrabold uppercase tracking-wider text-ink-3">
                            Day {day.dayNumber}
                          </span>
                          <p className="font-bold text-ink">{day.name}</p>
                          <p className="text-xs text-ink-2">{day.exercises.length} exercises</p>
                        </div>
                        <button
                          type="button"
                          disabled={startMut.isPending}
                          onClick={() => startMut.mutate({ scheduledDate: date, programDayId: day.id })}
                          className="btn btn-primary btn-sm"
                        >
                          {startMut.isPending ? 'Starting…' : 'Start Workout →'}
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            ) : (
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
                  Ask your coach to assign a workout program, or log a custom session.
                </Empty>
              </div>
            )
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
                  <p>
                    Started {fmtDay(programQ.data.startDate)}
                    {programQ.data.endDate ? ` · Ends ${fmtDay(programQ.data.endDate)}` : ''}
                  </p>
                  <p className="mt-1">
                    Training days:{' '}
                    {programQ.data.trainingWeekdays.length > 0
                      ? programQ.data.trainingWeekdays.map((d) => WEEKDAYS[d - 1]).join(', ')
                      : 'Flexible (any day)'}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {programQ.data.program.days.map((day) => (
                <div key={day.id} className="panel overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper/70 px-4 py-3.5 sm:px-5">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-ink-3">Day {day.dayNumber}</span>
                      <h3 className="text-base font-bold text-ink">{day.name}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      {day.isRestDay ? <Chip>Rest Day</Chip> : <Chip tone="blue">{day.exercises.length} exercises</Chip>}
                      {!day.isRestDay ? (
                        <button
                          type="button"
                          disabled={startMut.isPending}
                          onClick={() => {
                            startMut.mutate({ scheduledDate: date, programDayId: day.id });
                            setTab('today');
                          }}
                          className="btn btn-primary btn-sm"
                        >
                          Log This Workout
                        </button>
                      ) : null}
                    </div>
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
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink-2">Showing last {historyDays} days</p>
            <div className="flex gap-1.5" role="group" aria-label="Session history range">
              {([30, 90, 180] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={historyDays === d}
                  onClick={() => setHistoryDays(d)}
                  className={`btn btn-sm ${historyDays === d ? 'btn-primary' : 'btn-quiet'}`}
                >
                  {d} days
                </button>
              ))}
            </div>
          </div>
          {sessionsQ.isLoading ? (
            <div className="panel"><LoadingRows rows={5} /></div>
          ) : sessionsQ.isError ? (
            <ErrorNote error={sessionsQ.error} retry={() => sessionsQ.refetch()} />
          ) : (sessionsQ.data ?? []).length === 0 ? (
            <div className="panel"><Empty title="No logged sessions yet">Your completed and skipped workouts over the last {historyDays} days appear here.</Empty></div>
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
                  <div className="flex flex-wrap items-center gap-3">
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
          )}
        </div>
      ) : null}
        </>
      )}

      {/* Modals */}
      <VideoDialog video={video} onClose={() => setVideo(null)} />
      <ExerciseHistorySheet exerciseId={historyId} onClose={() => setHistoryId(null)} />

      <Sheet
        open={completing && !!targetSession}
        onClose={() => setCompleting(false)}
        title={targetSession?.status === 'COMPLETED' ? 'Update Session Details' : 'Workout Completed!'}
        footer={
          <>
            <button type="button" className="btn btn-quiet" onClick={() => setCompleting(false)}>Cancel, go back</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={completeMut.isPending}
              onClick={() => targetSession && completeMut.mutate(targetSession.id)}
            >
              {completeMut.isPending ? 'Saving…' : targetSession?.status === 'COMPLETED' ? 'Save Details ✓' : 'Finish workout'}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-rule bg-paper px-4 py-3">
            <span className="text-sm font-semibold text-ink">Workout Time:</span>
            <div className="flex items-center gap-2">
              {editingTime ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={600}
                    className="input w-20 py-1 text-center text-sm font-bold"
                    value={workoutMinutes}
                    onChange={(e) => setWorkoutMinutes(Math.max(1, Number(e.target.value) || 1))}
                    aria-label="Workout duration in minutes"
                  />
                  <span className="text-xs font-semibold text-ink-2">min</span>
                  <button type="button" onClick={() => setEditingTime(false)} className="btn btn-quiet btn-sm text-xs">
                    Done
                  </button>
                </div>
              ) : (
                <>
                  <span className="rounded-full border border-rule-strong bg-surface px-3 py-1 text-sm font-bold text-ink">
                    {workoutMinutes} m
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingTime(true)}
                    aria-label="Edit workout time"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-rule bg-surface text-ink-2 hover:bg-surface-2 sm:h-8 sm:w-8"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                    </svg>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="rounded-[var(--radius-control)] border border-rule bg-paper px-4 py-4">
            {(() => {
              const levels = [
                {
                  value: 1,
                  emoji: '😌',
                  label: 'Breeze',
                  vibe: 'Light recovery pace — easy and controlled.',
                  badge: 'bg-teal-tint text-teal border-teal/30',
                  activeCard: 'border-teal bg-teal-tint text-teal shadow-sm',
                },
                {
                  value: 2,
                  emoji: '🙂',
                  label: 'Smooth',
                  vibe: 'Clean reps with plenty left in the tank.',
                  badge: 'bg-green-tint text-green border-green/30',
                  activeCard: 'border-green bg-green-tint text-green shadow-sm',
                },
                {
                  value: 3,
                  emoji: '😤',
                  label: 'Solid',
                  vibe: 'Right in the sweet spot — challenging & focused.',
                  badge: 'bg-yellow-tint text-yellow border-yellow/30',
                  activeCard: 'border-amber-500 bg-yellow-tint text-amber-800 shadow-sm',
                },
                {
                  value: 4,
                  emoji: '🥵',
                  label: 'Tough',
                  vibe: 'Heavy effort — pushed past your comfort zone!',
                  badge: 'bg-blue-tint text-blue-deep border-blue/40',
                  activeCard: 'border-blue bg-blue-tint text-blue-deep shadow-sm',
                },
                {
                  value: 5,
                  emoji: '🔥',
                  label: 'All out',
                  vibe: 'Max effort — left everything on the floor!',
                  badge: 'bg-red-tint text-red border-red/40',
                  activeCard: 'border-red bg-red-tint text-red shadow-sm',
                },
              ] as const;
              const current = levels[rating - 1] ?? levels[2];
              const fillPct = `${(rating / 5) * 100}%`;
              return (
                <>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="label">How hard was this workout?</span>
                    <span className={clsx('inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold', current.badge)}>
                      <span>{current.emoji}</span>
                      <span>{rating}/5 · {current.label}</span>
                    </span>
                  </div>

                  {/* Fixed-height 5-level expressive effort cards (zero layout shift) */}
                  <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="How hard was this workout">
                    {levels.map((lvl) => {
                      const active = rating === lvl.value;
                      return (
                        <button
                          key={lvl.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setRating(lvl.value)}
                          className={clsx(
                            'flex h-[4.75rem] flex-col items-center justify-center gap-1 rounded-[14px] border px-1 transition-all',
                            active
                              ? `${lvl.activeCard} scale-[1.03] ring-1 ring-current/25`
                              : 'border-rule bg-surface text-ink-2 opacity-75 hover:opacity-100 hover:border-rule-strong',
                          )}
                        >
                          <span className="text-[1.45rem] leading-none" aria-hidden="true">{lvl.emoji}</span>
                          <span className="text-[0.7rem] font-bold leading-none">{lvl.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Smooth gradient intensity bar + motivating reaction */}
                  <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-rule">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0f766e] via-[#f59e0b] to-[#dc2626] transition-all duration-200"
                      style={{ width: fillPct }}
                    />
                  </div>
                  <p className="mt-2 h-4 text-xs font-medium text-ink-2">{current.vibe}</p>
                </>
              );
            })()}
          </div>

          <Field label="Other:" hint="Add note for your coach (optional).">
            <textarea
              className="input min-h-[5.5rem]"
              placeholder="Add note for your coach…"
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
