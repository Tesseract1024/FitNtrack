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

export type CalendarStatusFilter = 'ALL' | 'PLANNED' | 'DONE' | 'IN_PROGRESS' | 'SKIPPED' | 'MISSED' | 'REST';

function classifyEntry(e: ScheduleEntry | undefined, today: string): Exclude<CalendarStatusFilter, 'ALL'> {
  if (!e) return 'REST';
  const status = e.session?.status;
  if (status === 'COMPLETED') return 'DONE';
  if (status === 'IN_PROGRESS') return 'IN_PROGRESS';
  if (status === 'SKIPPED') return 'SKIPPED';
  if (!e.isTrainingDay) return 'REST';
  if (e.date < today) return 'MISSED';
  return 'PLANNED';
}

export function ClientWorkoutCalendar({
  clientId,
  selectedDate,
  onSelectDate,
}: {
  clientId?: string;
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
}) {
  const today = todayISO();
  const initial = new Date(`${(selectedDate || today)}T12:00:00`);
  const [cursor, setCursor] = useState({ year: initial.getFullYear(), month: initial.getMonth() });
  const [statusFilter, setStatusFilter] = useState<CalendarStatusFilter>('ALL');
  const [workoutFilter, setWorkoutFilter] = useState<string>('ALL');

  const bounds = useMemo(() => monthBounds(cursor.year, cursor.month), [cursor.year, cursor.month]);

  const scheduleQ = useQuery({
    queryKey: [clientId ? `admin-schedule-${clientId}` : 'me-schedule', 'calendar', bounds.gridStart, bounds.gridEnd],
    queryFn: () =>
      get<ScheduleEntry[]>(
        clientId ? `admin/clients/${clientId}/schedule` : 'me/schedule',
        { from: bounds.gridStart, to: bounds.gridEnd },
      ),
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

  const monthPrefix = bounds.first.slice(0, 7);

  const { counts, workoutOptions } = useMemo(() => {
    const c: Record<CalendarStatusFilter, number> = {
      ALL: 0,
      PLANNED: 0,
      DONE: 0,
      IN_PROGRESS: 0,
      SKIPPED: 0,
      MISSED: 0,
      REST: 0,
    };
    const names = new Set<string>();
    let hasCustom = false;
    for (const iso of dates) {
      if (iso.slice(0, 7) !== monthPrefix) continue;
      const entry = byDate.get(iso);
      const cat = classifyEntry(entry, today);
      c.ALL++;
      c[cat]++;
      if (entry?.programDay && !entry.programDay.isRestDay) {
        names.add(entry.programDay.name);
      } else if (entry?.session) {
        hasCustom = true;
      }
    }
    const opts = [...names].sort((a, b) => a.localeCompare(b));
    if (hasCustom) opts.push('__CUSTOM__');
    return { counts: c, workoutOptions: opts };
  }, [dates, monthPrefix, byDate, today]);

  const hasActiveFilter = statusFilter !== 'ALL' || workoutFilter !== 'ALL';

  const matchesFilter = (entry: ScheduleEntry | undefined) => {
    const cat = classifyEntry(entry, today);
    if (statusFilter !== 'ALL' && cat !== statusFilter) return false;
    if (workoutFilter !== 'ALL') {
      if (workoutFilter === '__CUSTOM__') {
        return Boolean(entry?.session && (!entry.programDay || entry.programDay.isRestDay));
      }
      return entry?.programDay && !entry.programDay.isRestDay && entry.programDay.name === workoutFilter;
    }
    return true;
  };

  const matchingMonthCount = useMemo(
    () => dates.filter((iso) => iso.slice(0, 7) === monthPrefix && matchesFilter(byDate.get(iso))).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dates, monthPrefix, byDate, statusFilter, workoutFilter, today],
  );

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

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-paper/50 px-5 py-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter calendar by status">
          {([
            { id: 'ALL', label: 'All', dot: '' },
            { id: 'PLANNED', label: 'Planned', dot: 'bg-blue' },
            { id: 'DONE', label: 'Done', dot: 'bg-green' },
            { id: 'IN_PROGRESS', label: 'In progress', dot: 'bg-blue' },
            { id: 'SKIPPED', label: 'Skipped', dot: 'bg-yellow' },
            { id: 'MISSED', label: 'Missed', dot: 'bg-red' },
            { id: 'REST', label: 'Rest', dot: 'bg-ink-3' },
          ] as const).map((f) => {
            const active = statusFilter === f.id;
            const count = counts[f.id];
            if (f.id === 'IN_PROGRESS' && count === 0 && !active) return null;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(f.id)}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors',
                  active
                    ? 'border-ink bg-ink text-white'
                    : 'border-rule-strong bg-surface text-ink-2 hover:bg-surface-2',
                )}
              >
                {f.dot ? <span className={clsx('h-2 w-2 rounded-full', active ? 'bg-white' : f.dot)} /> : null}
                <span>{f.label}</span>
                <span className={clsx('text-[0.68rem]', active ? 'text-white/80' : 'text-ink-3')}>{count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by workout"
            value={workoutFilter}
            onChange={(e) => setWorkoutFilter(e.target.value)}
            className="input !min-h-8 w-auto py-1 text-xs font-semibold"
          >
            <option value="ALL">All workouts</option>
            {workoutOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt === '__CUSTOM__' ? 'Custom sessions' : opt}
              </option>
            ))}
          </select>
          {hasActiveFilter ? (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setWorkoutFilter('ALL');
              }}
              className="btn btn-text btn-sm text-xs"
            >
              Clear ({matchingMonthCount})
            </button>
          ) : null}
        </div>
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
                const matched = !hasActiveFilter || matchesFilter(entry);

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => onSelectDate(iso)}
                    className={clsx(
                      'flex min-h-[4.25rem] min-w-0 flex-col justify-between rounded-[var(--radius-control)] border p-1.5 text-left transition-all hover:border-blue sm:min-h-[4.6rem] sm:p-2',
                      vis.cell,
                      !inMonth && 'opacity-45',
                      hasActiveFilter && !matched && 'opacity-20 grayscale',
                      hasActiveFilter && matched && inMonth && 'ring-1 ring-ink/30',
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
