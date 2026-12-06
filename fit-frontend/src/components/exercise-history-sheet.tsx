'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { LineChart } from '@/components/chart';
import { ErrorNote, LoadingRows, Sheet } from '@/components/ui';
import { get } from '@/lib/api';
import { fmtDay } from '@/lib/format';
import type { ExerciseHistory } from '@/lib/types';

function epley(weightKg: number, reps: number) {
  if (weightKg <= 0 || reps <= 0) return 0;
  return reps === 1 ? weightKg : Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export function ExerciseHistorySheet({
  exerciseId,
  clientId,
  onClose,
}: {
  exerciseId: string | null;
  clientId?: string;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<'e1rm' | 'weight'>('e1rm');
  const endpoint = clientId
    ? `admin/clients/${clientId}/exercises/${exerciseId}/history`
    : `me/exercises/${exerciseId}/history`;

  const q = useQuery({
    queryKey: ['exercise-history', clientId ?? 'me', exerciseId],
    queryFn: () => get<ExerciseHistory>(endpoint),
    enabled: !!exerciseId,
  });

  const points = (q.data?.sessions ?? [])
    .slice()
    .reverse()
    .map((s) => {
      const value =
        mode === 'e1rm'
          ? Math.max(0, ...s.sets.map((st) => epley(Number(st.weightKg ?? 0), Number(st.reps ?? 0))))
          : Math.max(0, ...s.sets.map((st) => Number(st.weightKg ?? 0)));
      return { date: s.date.slice(0, 10), value };
    })
    .filter((p) => p.value > 0);

  return (
    <Sheet open={!!exerciseId} onClose={onClose} wide title={q.data?.exercise.name ?? 'Exercise History'}>
      {q.isLoading ? (
        <LoadingRows rows={5} />
      ) : q.isError ? (
        <ErrorNote error={q.error} retry={() => q.refetch()} />
      ) : q.data ? (
        <div className="space-y-5">
          {q.data.best ? (
            <div className="rounded-[var(--radius-control)] border border-blue/25 bg-blue-tint p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-deep">Personal Best (Est. 1RM)</p>
              <p className="mt-1 text-2xl font-extrabold text-ink">
                {q.data.best.estimated1Rm} kg{' '}
                <span className="text-sm font-semibold text-ink-2">
                  ({q.data.best.weightKg} kg × {q.data.best.reps} on {fmtDay(q.data.best.date)})
                </span>
              </p>
            </div>
          ) : (
            <p className="text-sm text-ink-2">No completed working sets logged yet for this exercise.</p>
          )}

          {points.length > 0 ? (
            <div className="panel p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-3">
                  {mode === 'e1rm' ? 'Estimated 1RM Progression' : 'Top Set Weight Progression'}
                </p>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setMode('e1rm')}
                    className={`btn btn-sm ${mode === 'e1rm' ? 'btn-primary' : 'btn-quiet'}`}
                  >
                    Est. 1RM
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('weight')}
                    className={`btn btn-sm ${mode === 'weight' ? 'btn-primary' : 'btn-quiet'}`}
                  >
                    Top Weight
                  </button>
                </div>
              </div>
              <LineChart height={160} points={points} unit="kg" />
            </div>
          ) : null}

          {q.data.sessions.length > 0 ? (
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-3">Recent Sessions</p>
              {q.data.sessions.map((s) => (
                <div key={s.sessionId} className="rounded-[var(--radius-control)] border border-rule bg-paper p-3">
                  <p className="mb-2 text-xs font-bold text-ink">{fmtDay(s.date)}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {s.sets.map((set) => (
                      <span key={set.id} className="chip chip-grey">
                        Set {set.setNumber}: {set.weightKg ?? 0} kg × {set.reps ?? 0}
                        {set.rpe != null ? ` @ RPE ${set.rpe}` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}
