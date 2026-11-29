'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useMemo, useState } from 'react';
import { Chip, ErrorNote, LoadingRows } from '@/components/ui';
import { get } from '@/lib/api';
import { addDaysISO, todayISO } from '@/lib/format';
import type { ScheduleEntry } from '@/lib/types';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function monthBounds(year: number, monthIndex: number) {
  const first = `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
  const lastDate = new Date(Date.UTC(year, monthIndex + 1, 0));
  const last = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(lastDate.getUTCDate()).padStart(2, '0')}`;
  const firstWd = (new Date(`${first}T12:00:00`).getDay() + 6) % 7;
  const lastWd = (new Date(`${last}T12:00:00`).getDay() + 6) % 7;
  return {
    first,
    last,
    gridStart: addDaysISO(first, -firstWd),
    gridEnd: addDaysISO(last, 6 - lastWd),
    label: new Date(`${first}T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
  };
}

function dayVisual(e: ScheduleEntry | undefined, today: string) {
  if (!e) {
    return {
      cell: 'border-rule bg-surface',
      dot: '',
      statusLabel: '',
      tone: 'grey' as const,
    };
  }
  const status = e.session?.status;
  if (status === 'COMPLETED') {
    return {
      cell: 'border-green/40 bg-green-tint',
      dot: 'bg-green',
      statusLabel: 'Done',
      tone: 'green' as const,
    };
  }
  if (status === 'IN_PROGRESS') {
    return {
      cell: 'border-blue/40 bg-blue-tint',
      dot: 'bg-blue',
      statusLabel: 'In progress',
      tone: 'blue' as const,
    };
  }
  if (status === 'SKIPPED') {
    return {
      cell: 'border-yellow/50 bg-yellow-tint',
      dot: 'bg-yellow',
      statusLabel: 'Skipped',
      tone: 'yellow' as const,
    };
  }
  if (!e.isTrainingDay) {
    return {
      cell: 'border-rule bg-paper/50',
      dot: '',
      statusLabel: 'Rest',
      tone: 'grey' as const,
    };
  }
  if (e.date < today) {
    return {
      cell: 'border-red/35 bg-red-tint',
      dot: 'bg-red',
      statusLabel: 'Missed',
      tone: 'red' as const,
    };
  }
  return {
    cell: 'border-blue/30 bg-blue-tint/50',
    dot: 'bg-blue',
    statusLabel: e.date === today ? 'Today' : 'Planned',
    tone: 'blue' as const,
  };
}

export function ClientWorkoutCalendar({
  selectedDate,
  onSelectDate,
}: {
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
}) {
  const today = todayISO();
  const initial = new Date(`${(selectedDate || today)}T12:00:00`);
  const [cursor, setCursor] = useState({ year: initial.getFullYear(), month: initial.getMonth() });

  const bounds = useMemo(() => monthBounds(cursor.year, cursor.month), [cursor.year, cursor.month]);

  const scheduleQ = useQuery({
    queryKey: ['me-schedule', 'calendar', bounds.gridStart, bounds.gridEnd],
    queryFn: () => get<ScheduleEntry[]>('me/schedule', { from: bounds.gridStart, to: bounds.gridEnd }),
    placeholderData: (prev) => prev,
  });

  const byDate = useMemo(() => new Map((scheduleQ.data ?? []).map((e) => [e.date, e])), [scheduleQ.data]);

  const dates = useMemo(() => {
    const out: string[] = [];
    for (let d = bounds.gridStart; d <= bounds.gridEnd; d = addDaysISO(d, 1)) {
      out.push(d);
    }
    return out;
  }, [bounds.gridStart, bounds.gridEnd]);

  function shiftMonth(delta: number) {
    setCursor((c) => {
      const next = new Date(c.year, c.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  function goToToday() {
    const now = new Date(`${today}T12:00:00`);
    setCursor({ year: now.getFullYear(), month: now.getMonth() });
  }

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-4">
        <div>
          <h2 className="text-lg font-bold text-ink">{bounds.label}</h2>
          <p className="text-xs text-ink-3">Click any date to open or log that day&apos;s workout.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => shiftMonth(-1)} className="btn btn-quiet btn-sm">
            ← Prev
          </button>
          <button type="button" onClick={goToToday} className="btn btn-quiet btn-sm">
            Today
          </button>
          <button type="button" onClick={() => shiftMonth(1)} className="btn btn-quiet btn-sm">
            Next →
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-rule bg-paper/50 px-5 py-2.5 text-xs text-ink-2">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-blue" /> Planned / In progress</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-green" /> Done</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-yellow" /> Skipped</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red" /> Missed</span>
      </div>

      <div className="p-4 sm:p-5">
        {scheduleQ.isLoading && !scheduleQ.data ? (
          <LoadingRows rows={5} />
        ) : scheduleQ.isError ? (
          <ErrorNote error={scheduleQ.error} retry={() => scheduleQ.refetch()} />
        ) : (
          <>
            <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-[0.72rem] font-bold uppercase tracking-wider text-ink-3">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">{w}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {dates.map((iso) => {
                const entry = byDate.get(iso);
                const inMonth = iso.slice(0, 7) === bounds.first.slice(0, 7);
                const isToday = iso === today;
                const isSelected = iso === selectedDate;
                const vis = dayVisual(entry, today);
                const dayNum = Number(iso.slice(8, 10));

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => onSelectDate(iso)}
                    className={clsx(
                      'flex min-h-[4.6rem] flex-col justify-between rounded-[var(--radius-control)] border p-2 text-left transition-colors hover:border-blue',
                      vis.cell,
                      !inMonth && 'opacity-45',
                      isToday && 'ring-2 ring-blue ring-offset-1',
                      isSelected && !isToday && 'border-ink ring-1 ring-ink',
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={clsx('text-xs font-bold tabular-nums', isToday ? 'text-blue-deep' : 'text-ink')}>
                        {dayNum}
                      </span>
                      {vis.dot ? <span className={clsx('h-2 w-2 rounded-full', vis.dot)} /> : null}
                    </div>
                    <div className="mt-1 space-y-0.5">
                      {entry?.programDay && !entry.programDay.isRestDay ? (
                        <p className="line-clamp-2 text-[0.72rem] font-semibold leading-tight text-ink">
                          {entry.programDay.name}
                        </p>
                      ) : entry?.session ? (
                        <p className="text-[0.72rem] font-semibold leading-tight text-ink">Custom</p>
                      ) : (
                        <p className="text-[0.68rem] text-ink-3">{vis.statusLabel || 'Rest'}</p>
                      )}
                      {vis.statusLabel && entry?.isTrainingDay ? (
                        <div className="hidden sm:block">
                          <Chip tone={vis.tone}>{vis.statusLabel}</Chip>
                        </div>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
