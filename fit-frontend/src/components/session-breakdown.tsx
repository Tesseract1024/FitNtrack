'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Chip, Empty, ErrorNote, LoadingRows, Sheet } from '@/components/ui';
import { get } from '@/lib/api';
import { dur, fmtDayYear, titleCase } from '@/lib/format';

export interface CoachSessionBreakdown {
  id: string;
  title: string;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';
  scheduledDate: string;
  durationSec: number | null;
  rating: number | null;
  notes: string | null;
  programDay?: { id: string; dayNumber: number; name: string } | null;
  assignment?: { id: string; program: { id: string; name: string } } | null;
  summary: {
    totalVolumeKg: number;
    loggedSets: number;
    prescribedSets: number;
  };
  exercises: {
    letter: string;
    exerciseId: string;
    name: string;
    muscleGroup: string;
    equipment: string | null;
    targetSets: number | null;
    targetReps: string | null;
    targetWeightKg: number | null;
    targetRpe: number | null;
    notes: string | null;
    volumeKg: number;
    previousVolumeKg: number | null;
    volumeDeltaKg: number | null;
    isPb: boolean;
    sets: {
      id: string;
      setNumber: number;
      reps: number | null;
      weightKg: number | null;
      rpe: number | null;
      durationSec: number | null;
      distanceM: number | null;
      isWarmup: boolean;
      completed: boolean;
      notes: string | null;
    }[];
  }[];
}

function minTargetReps(targetReps: string | null): number | null {
  if (!targetReps) return null;
  const m = targetReps.match(/\d+/);
  return m ? Number(m[0]) : null;
}

export function CoachSessionDetailView({
  sessionId,
  readOnly,
  onBack,
  onHistory,
  onReply,
}: {
  sessionId: string;
  readOnly: boolean;
  onBack?: () => void;
  onHistory: (exerciseId: string) => void;
  onReply?: () => void;
}) {
  const q = useQuery({
    queryKey: ['admin-session-detail', sessionId],
    queryFn: () => get<CoachSessionBreakdown>(`admin/sessions/${sessionId}`),
  });

  if (q.isLoading) return <div className="panel"><LoadingRows rows={6} /></div>;
  if (q.isError || !q.data) return <ErrorNote error={q.error ?? new Error('Session not found')} retry={() => q.refetch()} />;

  const s = q.data;
  const programName = s.assignment?.program?.name ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack ? (
            <button type="button" onClick={onBack} className="btn btn-quiet btn-sm">
              ← Back
            </button>
          ) : null}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="section-title">{s.title}</h2>
              <Chip tone={s.status === 'COMPLETED' ? 'green' : s.status === 'SKIPPED' ? 'yellow' : 'blue'}>
                {s.status === 'COMPLETED' ? 'Completed' : s.status === 'SKIPPED' ? 'Skipped' : 'In Progress'}
              </Chip>
            </div>
            <p className="muted text-xs">
              {fmtDayYear(s.scheduledDate)}
              {programName ? ` · ${programName}` : ''}
            </p>
          </div>
        </div>
        {!readOnly && onReply ? (
          <button type="button" onClick={onReply} className="btn btn-quiet btn-sm">
            Reply to log
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="panel px-4 py-3.5">
          <p className="faint text-xs font-medium">Duration</p>
          <p className="mt-1 text-xl font-extrabold text-ink">{s.durationSec ? dur(s.durationSec) : '—'}</p>
        </div>
        <div className="panel px-4 py-3.5">
          <p className="faint text-xs font-medium">Volume</p>
          <p className="mt-1 text-xl font-extrabold text-ink">{s.summary.totalVolumeKg.toLocaleString('en-IN')} kg</p>
        </div>
        <div className="panel px-4 py-3.5">
          <p className="faint text-xs font-medium">Sets logged</p>
          <p className="mt-1 text-xl font-extrabold text-ink">
            {s.summary.loggedSets} <span className="text-sm font-semibold text-ink-3">of {s.summary.prescribedSets}</span>
          </p>
        </div>
        <div className="panel px-4 py-3.5">
          <p className="faint text-xs font-medium">Difficulty</p>
          <p className="mt-1 text-xl font-extrabold text-ink">
            {s.rating ? (
              <>
                {s.rating} <span className="text-sm font-semibold text-ink-3">of 5</span>
              </>
            ) : '—'}
          </p>
        </div>
      </div>

      {s.notes ? (
        <div className="panel border-l-4 border-l-blue px-4 py-3 text-sm">
          <p className="label text-xs">Client session note</p>
          <p className="mt-1 text-ink">{s.notes}</p>
        </div>
      ) : null}

      {s.exercises.length === 0 ? (
        <div className="panel">
          <Empty title="No exercises logged" />
        </div>
      ) : (
        <div className="space-y-4">
          {s.exercises.map((ex) => {
            const minTarget = minTargetReps(ex.targetReps);
            return (
              <div key={ex.exerciseId} className="panel overflow-hidden p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-[8px] bg-surface-2 text-xs font-bold text-ink-2">
                      {ex.letter}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-ink">{ex.name}</h3>
                        {ex.isPb ? <Chip tone="green">PB</Chip> : null}
                        <button type="button" onClick={() => onHistory(ex.exerciseId)} className="btn btn-text btn-sm px-1 text-xs">
                          1RM &amp; chart →
                        </button>
                      </div>
                      <p className="muted mt-0.5 text-xs">
                        {ex.targetSets && ex.targetReps
                          ? `Prescribed ${ex.targetSets} × ${ex.targetReps} reps${ex.targetWeightKg ? ` · ${ex.targetWeightKg} kg` : ''}`
                          : titleCase(ex.muscleGroup)}
                      </p>
                    </div>
                  </div>

                  {ex.volumeKg > 0 || ex.volumeDeltaKg !== null ? (
                    <div className="flex items-center gap-4 text-right">
                      <div>
                        <p className="text-sm font-bold text-ink">{ex.volumeKg.toLocaleString('en-IN')} kg</p>
                        <p className="faint text-[0.72rem]">Volume</p>
                      </div>
                      {ex.volumeDeltaKg !== null ? (
                        <div>
                          <p className={clsx('text-sm font-bold', ex.volumeDeltaKg > 0 ? 'text-green' : ex.volumeDeltaKg < 0 ? 'text-red' : 'text-ink-2')}>
                            {ex.volumeDeltaKg > 0 ? `+${ex.volumeDeltaKg}` : ex.volumeDeltaKg} kg
                          </p>
                          <p className="faint text-[0.72rem]">vs last</p>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {ex.sets.length > 0 ? (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-rule text-xs font-semibold text-ink-3">
                          <th className="py-2 pr-4">Set</th>
                          <th className="py-2 pr-4">Target</th>
                          <th className="py-2 pr-4">Logged</th>
                          <th className="py-2 pr-4">Load</th>
                          <th className="py-2">RPE</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rule">
                        {ex.sets.map((st) => {
                          const underTarget = !st.isWarmup && minTarget !== null && st.reps !== null && st.reps < minTarget;
                          return (
                            <tr key={st.id}>
                              <td className="py-2.5 pr-4 font-semibold text-ink">
                                {st.setNumber}
                                {st.isWarmup ? <span className="faint ml-1.5 text-xs font-normal">(warm-up)</span> : null}
                              </td>
                              <td className="py-2.5 pr-4 text-ink-2">
                                {ex.targetReps ? `${ex.targetReps} reps` : '—'}
                              </td>
                              <td className={clsx('py-2.5 pr-4 font-semibold', underTarget ? 'text-red' : 'text-ink')}>
                                {st.reps !== null
                                  ? `${st.reps} reps`
                                  : st.durationSec !== null
                                    ? `${st.durationSec}s`
                                    : st.distanceM !== null
                                      ? `${st.distanceM} m`
                                      : '—'}
                              </td>
                              <td className="py-2.5 pr-4 text-ink">
                                {st.weightKg !== null ? `${st.weightKg} kg` : '—'}
                              </td>
                              <td className="py-2.5 text-ink-2">
                                {st.rpe !== null ? st.rpe : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="faint mt-3 text-xs">No sets logged for this exercise.</p>
                )}

                {ex.notes ? <p className="muted mt-3 text-xs">{ex.notes}</p> : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SessionBreakdownSheet({
  sessionId,
  onClose,
  onHistory,
}: {
  sessionId: string | null;
  onClose: () => void;
  onHistory: (exerciseId: string) => void;
}) {
  return (
    <Sheet open={sessionId !== null} onClose={onClose} title="Workout breakdown" wide>
      {sessionId ? (
        <CoachSessionDetailView
          sessionId={sessionId}
          readOnly
          onHistory={(exerciseId) => {
            onClose();
            onHistory(exerciseId);
          }}
        />
      ) : null}
    </Sheet>
  );
}
