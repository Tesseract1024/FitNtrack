'use client';

import clsx from 'clsx';
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Chip } from '@/components/ui';
import { fmtLongDay } from '@/lib/format';
import type { DayState, TrackerDay } from './types';

/*
  Training calendar: one square per day, Monday to Sunday, like a wall planner.
  The square's colour says what happened; inside it the workout name and two
  daily readings (sleep, water). A day with nothing logged is just its date.
*/

export const STATE_LABEL: Record<DayState, string> = {
  done: 'Workout done',
  extra: 'Extra session',
  skipped: 'Skipped',
  missed: 'Missed',
  today: 'Planned today',
  rest: 'Rest day',
};
export const STATE_TONE: Record<DayState, 'green' | 'blue' | 'yellow' | 'red' | 'grey'> = {
  done: 'green',
  extra: 'blue',
  skipped: 'yellow',
  missed: 'red',
  today: 'blue',
  rest: 'grey',
};

const CELL: Record<DayState, string> = {
  done: 'border-green/35 bg-green-tint',
  extra: 'border-blue/30 bg-blue-tint',
  skipped: 'border-yellow/50 bg-yellow-tint',
  missed: 'border-red/40 bg-red-tint',
  today: 'border-2 border-dashed border-blue bg-surface',
  rest: 'border-rule bg-surface',
};
const BAR: Record<DayState, string> = {
  done: 'bg-green',
  extra: 'bg-blue',
  skipped: 'bg-yellow',
  missed: 'bg-red',
  today: 'bg-blue',
  rest: '',
};
const TEXT: Record<DayState, string> = {
  done: 'text-[#1d5a37]',
  extra: 'text-blue-deep',
  skipped: 'text-[#6b4f00]',
  missed: 'text-[#8f2119]',
  today: 'text-blue-deep',
  rest: 'text-ink-3',
};

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const parse = (iso: string) => new Date(`${iso}T12:00:00`);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
const weekdayIndex = (s: string) => (parse(s).getDay() + 6) % 7; // Monday = 0

function Moon() {
  return (
    <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden className="flex-none">
      <path d="M13.5 10.2A6 6 0 0 1 5.8 2.5a6 6 0 1 0 7.7 7.7Z" fill="currentColor" />
    </svg>
  );
}
function Drop() {
  return (
    <svg width="10" height="11" viewBox="0 0 14 16" aria-hidden className="flex-none">
      <path d="M7 1C5 4 2 6.8 2 10a5 5 0 0 0 10 0c0-3.2-3-6-5-9Z" fill="currentColor" />
    </svg>
  );
}

type Cell = { date: string; day: TrackerDay | null; upcoming: string | null };
type LedgerStatusFilter = 'all' | DayState;

export function Ledger({ days, upcoming, onOpenCheckin, onOpenSession }: { days: TrackerDay[]; upcoming: { date: string; title: string }[]; onOpenCheckin: (id: string) => void; onOpenSession?: (id: string) => void }) {
  const n = days.length;
  const compact = n > 31;
  const [selected, setSelected] = useState(days[n - 1]?.date ?? '');
  const [statusFilter, setStatusFilter] = useState<LedgerStatusFilter>('all');
  const [workoutFilter, setWorkoutFilter] = useState<string>('ALL');
  const refs = useRef(new Map<string, HTMLButtonElement>());

  const cells = useMemo<Cell[]>(() => {
    if (n === 0) return [];
    const byDate = new Map(days.map((d) => [d.date, d]));
    const next = new Map(upcoming.map((u) => [u.date, u.title]));
    const start = addDays(days[0].date, -weekdayIndex(days[0].date));
    const last = days[n - 1].date;
    const end = addDays(last, 6 - weekdayIndex(last));
    const out: Cell[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) out.push({ date: d, day: byDate.get(d) ?? null, upcoming: next.get(d) ?? null });
    return out;
  }, [days, upcoming, n]);

  const selectedDay = days.find((d) => d.date === selected) ?? days[n - 1];
  const first = days[0]?.date;
  const today = days[n - 1]?.date;

  const move = (e: KeyboardEvent, date: string) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const target = addDays(date, step);
    if (target < first || target > today) return;
    setSelected(target);
    refs.current.get(target)?.focus();
  };

  const counts = days.reduce<Record<DayState, number>>((a, d) => ({ ...a, [d.state]: a[d.state] + 1 }), { done: 0, extra: 0, skipped: 0, missed: 0, today: 0, rest: 0 });

  const workoutOptions = useMemo(() => {
    const names = new Set<string>();
    let hasCustom = false;
    for (const d of days) {
      if (d.planned) {
        names.add(d.planned);
      } else if (d.session) {
        hasCustom = true;
      }
    }
    const opts = [...names].sort((a, b) => a.localeCompare(b));
    if (hasCustom) opts.push('__CUSTOM__');
    return opts;
  }, [days]);

  const hasActiveFilter = statusFilter !== 'all' || workoutFilter !== 'ALL';

  const matchesFilter = (d: TrackerDay) => {
    if (statusFilter !== 'all' && d.state !== statusFilter) return false;
    if (workoutFilter !== 'ALL') {
      if (workoutFilter === '__CUSTOM__') {
        return Boolean(d.session && !d.planned);
      }
      return d.planned === workoutFilter || d.session?.title === workoutFilter;
    }
    return true;
  };

  const matchingCount = useMemo(
    () => days.filter((d) => matchesFilter(d)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [days, statusFilter, workoutFilter],
  );

  return (
    <section className="panel overflow-hidden" aria-labelledby="ledger-title">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 pt-4">
        <h2 id="ledger-title" className="section-title">Training calendar</h2>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[0.8rem] text-ink-2">
          <Legend className="bg-green" text={`Done ${counts.done}`} />
          <Legend className="bg-blue" text={`Extra ${counts.extra}`} />
          <Legend className="bg-yellow" text={`Skipped ${counts.skipped}`} />
          <Legend className="bg-red" text={`Missed ${counts.missed}`} />
        </ul>
      </div>
      {!compact ? (
        <p className="faint flex items-center gap-3 px-5 pt-1 text-[0.8rem]">
          <span className="inline-flex items-center gap-1"><Moon /> sleep</span>
          <span className="inline-flex items-center gap-1"><Drop /> water</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-green" /> check-in</span>
          <span>Click a day for everything logged.</span>
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-y border-rule bg-paper/50 px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter calendar by status">
          {([
            { id: 'all', label: 'All', dot: '', count: days.length },
            { id: 'done', label: 'Done', dot: 'bg-green', count: counts.done },
            { id: 'extra', label: 'Extra', dot: 'bg-blue', count: counts.extra },
            { id: 'skipped', label: 'Skipped', dot: 'bg-yellow', count: counts.skipped },
            { id: 'missed', label: 'Missed', dot: 'bg-red', count: counts.missed },
            { id: 'today', label: 'Planned', dot: 'bg-blue', count: counts.today },
            { id: 'rest', label: 'Rest', dot: 'bg-ink-3', count: counts.rest },
          ] as const).map((f) => {
            const active = statusFilter === f.id;
            if (f.id === 'today' && f.count === 0 && !active) return null;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(f.id)}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors',
                  active
                    ? 'border-ink bg-ink text-paper'
                    : 'border-rule-strong bg-surface text-ink-2 hover:bg-surface-2',
                )}
              >
                {f.dot ? <span className={clsx('h-2 w-2 rounded-full', active ? 'bg-white' : f.dot)} /> : null}
                <span>{f.label}</span>
                <span className={clsx('text-[0.68rem]', active ? 'text-white/80' : 'text-ink-3')}>{f.count}</span>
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
                setStatusFilter('all');
                setWorkoutFilter('ALL');
              }}
              className="btn btn-text btn-sm text-xs"
            >
              Clear ({matchingCount})
            </button>
          ) : null}
        </div>
      </div>

      <div className="px-5 pb-5 pt-3">
        <div className="grid grid-cols-7 gap-1.5">
          {WEEKDAYS.map((w) => (
            <span key={w} className="label pb-0.5 text-center">{w}</span>
          ))}
          {cells.map((c) => {
            if (!c.day) {
              // Outside the window: a quiet placeholder, or what is coming up later this week.
              const future = c.date > today;
              return (
                <div
                  key={c.date}
                  aria-hidden
                  className={clsx('rounded-[6px] p-1.5', compact ? 'h-9' : 'min-h-[4.75rem]', future && c.upcoming ? 'border border-dashed border-rule-strong' : '')}
                >
                  {!compact ? (
                    <>
                      <span className="text-[0.75rem] text-ink-3/60">{parse(c.date).getDate()}</span>
                      {future && c.upcoming ? <p className="faint mt-1 truncate text-[0.74rem]">{c.upcoming}</p> : null}
                    </>
                  ) : null}
                </div>
              );
            }
            const d = c.day;
            const date = parse(d.date);
            const showMonth = date.getDate() === 1 || d.date === first;
            const title = d.session?.status === 'COMPLETED' || d.session?.status === 'SKIPPED' ? d.session.title : d.planned;
            const isSel = d.date === selectedDay?.date;
            const matched = !hasActiveFilter || matchesFilter(d);
            return (
              <button
                key={d.date}
                ref={(el) => {
                  if (el) refs.current.set(d.date, el);
                  else refs.current.delete(d.date);
                }}
                type="button"
                aria-pressed={isSel}
                aria-label={`${fmtLongDay(d.date)}: ${STATE_LABEL[d.state]}${title ? `, ${title}` : ''}`}
                tabIndex={isSel ? 0 : -1}
                onClick={() => setSelected(d.date)}
                onKeyDown={(e) => move(e, d.date)}
                className={clsx(
                  'relative flex min-w-0 flex-col overflow-hidden rounded-[6px] border text-left transition-all',
                  compact ? 'h-9 items-center justify-center' : 'min-h-[4.25rem] p-1 pl-1.5 sm:min-h-[4.75rem] sm:p-1.5 sm:pl-2.5',
                  CELL[d.state],
                  hasActiveFilter && !matched && 'opacity-20 grayscale',
                  hasActiveFilter && matched && 'ring-1 ring-ink/30',
                  isSel ? 'outline outline-2 outline-offset-1 outline-ink' : 'hover:border-ink-3',
                )}
              >
                {!compact && d.state !== 'rest' && d.state !== 'today' ? <span aria-hidden className={clsx('absolute inset-y-0 left-0 w-[4px]', BAR[d.state])} /> : null}
                {compact ? (
                  <>
                    <span className={clsx('text-[0.72rem] font-semibold', d.state === 'rest' ? 'text-ink-3' : TEXT[d.state])}>
                      {showMonth ? date.toLocaleDateString('en-IN', { month: 'short' }) : date.getDate()}
                    </span>
                    {d.checkin ? <span aria-hidden className={clsx('absolute right-1 top-1 h-1.5 w-1.5 rounded-full', d.checkin.reviewed ? 'bg-green' : 'bg-yellow')} /> : null}
                  </>
                ) : (
                  <>
                    <span className="flex w-full items-center justify-between gap-1">
                      <span className={clsx('text-[0.8rem] font-bold', d.date === today ? 'text-blue' : 'text-ink')}>
                        {showMonth ? date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : date.getDate()}
                      </span>
                      {d.checkin ? (
                        <span
                          title={d.checkin.reviewed ? 'Check-in reviewed' : 'Check-in waiting for review'}
                          className={clsx('h-2 w-2 flex-none rounded-full', d.checkin.reviewed ? 'bg-green' : 'border-[1.5px] border-yellow bg-yellow-tint')}
                        />
                      ) : null}
                    </span>
                    {title || d.state !== 'rest' ? (
                      <span className={clsx('mt-1 w-full truncate text-[0.76rem] font-semibold', TEXT[d.state])}>
                        {d.state === 'missed' ? `Missed: ${title ?? ''}` : d.state === 'skipped' ? `Skipped: ${title ?? ''}` : title ?? STATE_LABEL[d.state]}
                      </span>
                    ) : null}
                    {d.log && (d.log.sleepHours != null || d.log.waterLiters != null) ? (
                      <span className="mt-auto flex w-full flex-wrap gap-x-2 pt-1 text-[0.72rem] text-ink-2">
                        {d.log.sleepHours != null ? <span className="inline-flex items-center gap-0.5"><Moon />{d.log.sleepHours}h</span> : null}
                        {d.log.waterLiters != null ? <span className="inline-flex items-center gap-0.5 text-blue"><Drop />{d.log.waterLiters}L</span> : null}
                      </span>
                    ) : null}
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {selectedDay ? <DayCard day={selectedDay} onOpenCheckin={onOpenCheckin} onOpenSession={onOpenSession} /> : null}
    </section>
  );
}

function Legend({ className, text }: { className: string; text: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className={clsx('h-2.5 w-2.5 rounded-[3px]', className)} />
      {text}
    </li>
  );
}

function Reading({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="faint text-[0.75rem] font-semibold">{label}</dt>
      <dd className={clsx('font-semibold', value === null && 'faint font-normal')}>{value ?? '–'}</dd>
    </div>
  );
}

function DayCard({ day, onOpenCheckin, onOpenSession }: { day: TrackerDay; onOpenCheckin: (id: string) => void; onOpenSession?: (id: string) => void }) {
  const s = day.session;
  const l = day.log;
  return (
    <div className="grid gap-5 border-t border-rule bg-paper/60 px-5 py-4 md:grid-cols-[1fr_1.4fr]" aria-live="polite">
      <div>
        <p className="text-[1.05rem] font-bold" style={{ fontStretch: '85%' }}>{fmtLongDay(day.date)}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <Chip tone={STATE_TONE[day.state]}>{STATE_LABEL[day.state]}</Chip>
          {day.planned ? <span className="muted text-sm">Plan: {day.planned}</span> : null}
        </div>
        {s ? (
          <div className="mt-3">
            <p className="font-semibold">{s.title}</p>
            {s.status === 'COMPLETED' ? (
              <p className="muted text-sm">
                {[
                  s.durationSec ? `${Math.round(s.durationSec / 60)} min` : null,
                  `${s.sets} ${s.sets === 1 ? 'set' : 'sets'}`,
                  s.volumeKg ? `${s.volumeKg.toLocaleString('en-IN')} kg lifted` : null,
                  s.rating ? `felt ${s.rating}/5` : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            ) : s.status === 'SKIPPED' ? (
              <p className="muted text-sm">The client marked this workout as skipped.</p>
            ) : (
              <p className="muted text-sm">Started, not finished yet.</p>
            )}
          </div>
        ) : day.state === 'missed' ? (
          <p className="muted mt-3 text-sm">Nothing logged for this planned workout.</p>
        ) : null}
        {s || day.checkin ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {s && onOpenSession ? (
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => onOpenSession(s.id)}>
                View workout breakdown
              </button>
            ) : null}
            {day.checkin ? (
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => onOpenCheckin(day.checkin!.id)}>
                {day.checkin.reviewed ? 'Open check-in' : 'Review check-in'}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {l ? (
        <dl className="grid grid-cols-3 gap-x-4 gap-y-2.5 sm:grid-cols-4">
          <Reading label="Weight" value={l.weightKg != null ? `${l.weightKg} kg` : null} />
          <Reading label="Sleep" value={l.sleepHours != null ? `${l.sleepHours} h` : null} />
          <Reading label="Steps" value={l.steps != null ? l.steps.toLocaleString('en-IN') : null} />
          <Reading label="Water" value={l.waterLiters != null ? `${l.waterLiters} L` : null} />
          <Reading label="Energy" value={l.energy != null ? `${l.energy}/5` : null} />
          <Reading label="Mood" value={l.mood != null ? `${l.mood}/5` : null} />
          <Reading label="Soreness" value={l.soreness != null ? `${l.soreness}/5` : null} />
          <Reading label="Active" value={l.activeMinutes != null ? `${l.activeMinutes} min` : null} />
        </dl>
      ) : (
        <p className="faint self-center text-sm">No daily log for this day.</p>
      )}
    </div>
  );
}
