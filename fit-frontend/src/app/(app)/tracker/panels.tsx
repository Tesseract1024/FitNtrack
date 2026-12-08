'use client';

import clsx from 'clsx';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BarChart } from '@/components/chart';
import { Chip } from '@/components/ui';
import { fmtDay, relativeTime, titleCase } from '@/lib/format';
import type { Metrics, Tracker } from './types';

// ------------------------------------------------------------------ bits

export function Panel({ title, note, action, children, className }: { title: string; note?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('panel flex min-w-0 flex-col', className)}>
      <div className="flex items-baseline justify-between gap-3 px-5 pt-4">
        <h2 className="section-title">{title}</h2>
        {action}
      </div>
      {note ? <p className="faint px-5 pt-0.5 text-[0.8rem]">{note}</p> : null}
      <div className="flex-1 px-5 pb-5 pt-3">{children}</div>
    </section>
  );
}

type Better = 'up' | 'down' | 'none';

/** "+3 vs previous 30 days", coloured by whether that is good. */
export function Delta({ now, prev, better = 'up', unit = '', days, digits = 0 }: { now: number | null; prev: number | null; better?: Better; unit?: string; days: number; digits?: number }) {
  if (now === null || prev === null) return <span className="faint text-[0.78rem]">No earlier data to compare</span>;
  const diff = Math.round((now - prev) * 10 ** digits) / 10 ** digits;
  if (diff === 0) return <span className="faint text-[0.78rem]">Same as previous {days} days</span>;
  const good = better === 'none' ? null : better === 'up' ? diff > 0 : diff < 0;
  return (
    <span className={clsx('text-[0.78rem] font-semibold', good === null ? 'text-ink-2' : good ? 'text-green' : 'text-red')}>
      {diff > 0 ? '+' : '−'}
      {Math.abs(diff).toLocaleString('en-IN')}
      {unit} <span className="font-normal text-ink-3">vs previous {days} days</span>
    </span>
  );
}

const METER = { blue: 'bg-blue', green: 'bg-green', yellow: 'bg-yellow', red: 'bg-red' } as const;

function Meter({ pct, tone = 'blue' }: { pct: number; tone?: 'blue' | 'green' | 'yellow' | 'red' }) {
  return (
    <span className="block h-[6px] overflow-hidden rounded-full bg-[#eceee9]" aria-hidden>
      <span className={clsx('block h-full rounded-full', METER[tone])} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </span>
  );
}

// ------------------------------------------------------------- key numbers

function Stat({ label, value, unit, sub, delta }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; delta?: ReactNode }) {
  return (
    <div className="min-w-0 px-5 py-4">
      <p className="label">{label}</p>
      <p className="mt-1 text-[2rem] font-bold leading-none" style={{ fontStretch: '72%' }}>
        {value}
        {unit ? <span className="faint ml-1 text-[0.95rem] font-semibold" style={{ fontStretch: '90%' }}>{unit}</span> : null}
      </p>
      {sub ? <p className="muted mt-1.5 text-[0.82rem]">{sub}</p> : null}
      {delta ? <p className="mt-1">{delta}</p> : null}
    </div>
  );
}

export function KeyNumbers({ t }: { t: Tracker }) {
  const m = t.metrics;
  const p = t.previous;
  const days = t.range.days;
  const sessions = m.completed + m.extra;
  return (
    <section className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] border border-rule bg-rule md:grid-cols-3 xl:grid-cols-6 [&>*]:bg-surface" aria-label="Key numbers">
      <Stat
        label="Plan followed"
        value={m.adherencePct === null ? '–' : m.adherencePct}
        unit={m.adherencePct === null ? undefined : '%'}
        sub={m.planned ? `${m.completed} of ${m.planned - (t.days.some((d) => d.state === 'today') ? 1 : 0)} planned workouts done` : 'No workouts planned'}
        delta={<Delta now={m.adherencePct} prev={p.adherencePct} unit=" pts" days={days} />}
      />
      <Stat label="Workouts" value={sessions} sub={[m.skipped ? `${m.skipped} skipped` : null, m.missed ? `${m.missed} missed` : null].filter(Boolean).join(', ') || 'None skipped or missed'} delta={<Delta now={sessions} prev={p.completed + p.extra} days={days} />} />
      <Stat label="Streak" value={t.streak.current} unit={t.streak.current === 1 ? 'day' : 'days'} sub={`Best ${t.streak.best} ${t.streak.best === 1 ? 'day' : 'days'} in the last ${days * 2}`} />
      <Stat label="Weight lifted" value={m.volumeKg >= 10000 ? `${Math.round(m.volumeKg / 100) / 10}k` : m.volumeKg.toLocaleString('en-IN')} unit="kg" sub={`${m.sets} working sets`} delta={<Delta now={m.volumeKg} prev={p.volumeKg} unit=" kg" days={days} />} />
      <Stat label="Time training" value={m.trainingMinutes >= 120 ? Math.round(m.trainingMinutes / 6) / 10 : m.trainingMinutes} unit={m.trainingMinutes >= 120 ? 'h' : 'min'} sub={m.avgRating ? `Sessions felt ${m.avgRating}/5` : 'No session ratings'} delta={<Delta now={m.trainingMinutes} prev={p.trainingMinutes} unit=" min" days={days} />} />
      <Stat label="Days active" value={m.activeDays} unit={`/ ${days}`} sub={`${m.loggedDays} daily ${m.loggedDays === 1 ? 'log' : 'logs'}, ${m.checkins} ${m.checkins === 1 ? 'check-in' : 'check-ins'}`} delta={<Delta now={m.activeDays} prev={p.activeDays} days={days} />} />
    </section>
  );
}

// ------------------------------------------------------------------ weight

export function WeightPanel({ t }: { t: Tracker }) {
  const w = t.weight;
  const hasGoal = w.goalKg !== null && w.startingKg !== null;
  return (
    <Panel title="Weight" note={w.changeInRangeKg !== null ? `${w.changeInRangeKg > 0 ? '+' : ''}${w.changeInRangeKg} kg over these ${t.range.days} days` : 'Readings from daily logs and measurements'}>
      <BarChart points={w.points} unit="kg" goal={w.goalKg} height={210} emptyText={`No weight logged in the last ${t.range.days} days`} />
      {hasGoal ? (
        <div className="mt-4">
          <div className="flex items-baseline justify-between text-[0.82rem]">
            <span className="muted">Start {w.startingKg} kg</span>
            <span className="font-semibold">{w.goalProgressPct ?? 0}% of the way to goal</span>
            <span className="muted">Goal {w.goalKg} kg</span>
          </div>
          <div className="relative mt-2 h-3 rounded-full bg-[#eceee9]">
            <div className="absolute inset-y-0 left-0 rounded-full bg-green" style={{ width: `${w.goalProgressPct ?? 0}%` }} />
            <div
              className="absolute top-1/2 h-5 w-[6px] -translate-x-1/2 -translate-y-1/2 rounded-[2px] bg-ink"
              style={{ left: `${w.goalProgressPct ?? 0}%` }}
              title={`Now ${w.currentKg} kg`}
            />
          </div>
          <p className="mt-1.5 text-center text-[0.82rem]">
            Now <strong>{w.currentKg ?? '–'} kg</strong>
            {w.currentKg !== null && w.goalKg !== null ? <span className="muted">, {Math.abs(Math.round((w.currentKg - w.goalKg) * 10) / 10)} kg to go</span> : null}
            {w.targetDate ? <span className="muted"> · Target {fmtDay(w.targetDate)}</span> : null}
          </p>
        </div>
      ) : (
        <p className="faint mt-3 text-[0.82rem]">Add a starting and goal weight on the client’s profile to track progress toward the goal.</p>
      )}
    </Panel>
  );
}

// --------------------------------------------------------------- wellbeing

export function WellbeingPanel({ t }: { t: Tracker }) {
  const m = t.metrics;
  const p = t.previous;
  const rows: { label: string; now: number | null; prev: number | null; unit: string; pct: (v: number) => number; tone: (v: number) => 'blue' | 'green' | 'yellow' | 'red'; better: Better; digits: number }[] = [
    { label: 'Sleep', now: m.avgSleepHours, prev: p.avgSleepHours, unit: ' h', pct: (v) => (v / 9) * 100, tone: (v) => (v < 6 ? 'yellow' : 'blue'), better: 'up', digits: 1 },
    { label: 'Steps', now: m.avgSteps, prev: p.avgSteps, unit: '', pct: (v) => (v / 12000) * 100, tone: () => 'blue', better: 'up', digits: 0 },
    { label: 'Water', now: m.avgWaterLiters, prev: p.avgWaterLiters, unit: ' L', pct: (v) => (v / 4) * 100, tone: (v) => (v < 2 ? 'yellow' : 'blue'), better: 'up', digits: 1 },
    { label: 'Energy', now: m.avgEnergy, prev: p.avgEnergy, unit: '/5', pct: (v) => (v / 5) * 100, tone: (v) => (v < 2.5 ? 'yellow' : 'green'), better: 'up', digits: 1 },
    { label: 'Mood', now: m.avgMood, prev: p.avgMood, unit: '/5', pct: (v) => (v / 5) * 100, tone: (v) => (v < 2.5 ? 'yellow' : 'green'), better: 'up', digits: 1 },
    { label: 'Soreness', now: m.avgSoreness, prev: p.avgSoreness, unit: '/5', pct: (v) => (v / 5) * 100, tone: (v) => (v >= 4 ? 'red' : v >= 3 ? 'yellow' : 'green'), better: 'down', digits: 1 },
  ];
  return (
    <Panel title="Recovery and habits" note={`Daily averages from ${m.loggedDays} logged ${m.loggedDays === 1 ? 'day' : 'days'}`}>
      <ul className="space-y-3.5">
        {rows.map((r) => (
          <li key={r.label}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{r.label}</span>
              <span className="font-bold" style={{ fontStretch: '85%' }}>
                {r.now === null ? <span className="faint font-normal">Not logged</span> : `${r.now.toLocaleString('en-IN')}${r.unit}`}
              </span>
            </div>
            <div className="mt-1">{r.now !== null ? <Meter pct={r.pct(r.now)} tone={r.tone(r.now)} /> : <Meter pct={0} />}</div>
            {r.now !== null ? (
              <div className="mt-0.5 text-right">
                <Delta now={r.now} prev={r.prev} unit={r.unit.trim() === '/5' ? '' : r.unit} better={r.better} days={t.range.days} digits={r.digits} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ------------------------------------------------------------------ training

export function WeeklyVolume({ t }: { t: Tracker }) {
  // A week is one bar; in the 7-day view each day is a bar instead.
  const daily = t.range.days === 7;
  const bars = daily
    ? t.days.map((d) => ({ key: d.date, label: new Date(`${d.date}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short' }), volumeKg: d.session?.status === 'COMPLETED' ? d.session.volumeKg : 0, sessions: d.session?.status === 'COMPLETED' ? 1 : 0, minutes: Math.round((d.session?.durationSec ?? 0) / 60) }))
    : t.weekly.map((w) => ({ key: w.weekStart, label: fmtDay(w.weekStart), volumeKg: w.volumeKg, sessions: w.sessions, minutes: w.minutes }));
  const max = Math.max(1, ...bars.map((b) => b.volumeKg));
  const k = (v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v));
  return (
    <Panel title={daily ? 'Daily load' : 'Weekly load'} note={`Kilograms lifted each ${daily ? 'day' : 'week'} (sets × reps × weight)`}>
      {bars.every((b) => b.sessions === 0) ? (
        <p className="faint py-8 text-center text-sm">No workouts finished in this window.</p>
      ) : (
        <div className="flex h-44 items-end gap-1.5" role="img" aria-label={bars.map((b) => `${b.label}: ${b.volumeKg} kg in ${b.sessions} sessions`).join('. ')}>
          {bars.map((b, i) => (
            <div key={b.key} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
              <span className="text-[0.72rem] font-semibold text-ink-2">{b.volumeKg ? k(b.volumeKg) : ''}</span>
              <div
                className={clsx('w-full max-w-12 rounded-t-[4px]', i === bars.length - 1 ? 'bg-blue' : 'bg-blue/35')}
                style={{ height: `${Math.max(b.volumeKg ? 6 : 2, (b.volumeKg / max) * 110)}px` }}
                title={`${b.sessions} ${b.sessions === 1 ? 'session' : 'sessions'}, ${b.minutes} min`}
              />
              <span className="faint whitespace-nowrap text-[0.7rem]">{bars.length > 9 && i % 2 === 1 ? '' : b.label}</span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function MuscleBalance({ t }: { t: Tracker }) {
  const total = t.muscleSets.reduce((a, m) => a + m.sets, 0);
  const max = Math.max(1, ...t.muscleSets.map((m) => m.sets));
  return (
    <Panel title="Muscle balance" note={total ? `${total} working sets by main muscle` : undefined}>
      {total === 0 ? (
        <p className="faint py-8 text-center text-sm">No sets logged in this window.</p>
      ) : (
        <ul className="space-y-2">
          {t.muscleSets.slice(0, 9).map((m) => (
            <li key={m.group} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3 text-[0.88rem]">
              <span className="truncate">{titleCase(m.group)}</span>
              <Meter pct={(m.sets / max) * 100} />
              <span className="text-right font-semibold">{m.sets}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function Lifts({ t, onSelectExercise }: { t: Tracker; onSelectExercise?: (exerciseId: string) => void }) {
  return (
    <Panel title="Strength" note="Best set per exercise, with estimated one-rep max (click for chart)">
      {t.lifts.length === 0 ? (
        <p className="faint py-8 text-center text-sm">No weighted sets in this window.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {t.lifts.map((l) => {
            const gain = l.previousE1rm ? Math.round((l.best.e1rm - l.previousE1rm) * 10) / 10 : null;
            return (
              <li key={l.exerciseId}>
                <button
                  type="button"
                  onClick={() => onSelectExercise?.(l.exerciseId)}
                  className="flex w-full items-center justify-between gap-3 py-2 text-left hover:bg-paper"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{l.name}</p>
                    <p className="faint text-[0.78rem]">
                      {l.best.weightKg} kg × {l.best.reps}, {fmtDay(l.best.date)}
                    </p>
                  </div>
                  <div className="flex-none text-right">
                    <p className="font-bold" style={{ fontStretch: '85%' }}>{l.best.e1rm} kg</p>
                    {l.isPersonalBest ? (
                      <Chip tone="green">Personal best{gain ? ` +${gain}` : ''}</Chip>
                    ) : l.previousE1rm === null ? (
                      <span className="faint text-[0.75rem]">First time logged</span>
                    ) : (
                      <span className="faint text-[0.75rem]">Best before {l.previousE1rm} kg</span>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

// ------------------------------------------------------------------- body

export function BodyPanel({ t }: { t: Tracker }) {
  return (
    <Panel title="Body measurements" note={t.body.length ? 'First recorded value compared with the latest' : undefined}>
      {t.body.length === 0 ? (
        <p className="faint py-6 text-center text-sm">No measurements recorded yet.</p>
      ) : (
        <table className="w-full text-[0.88rem]">
          <tbody>
            {t.body.map((b) => {
              const unit = b.key === 'bodyFat' ? '%' : ' cm';
              return (
                <tr key={b.key} className="border-b border-rule last:border-0">
                  <td className="py-1.5 pr-2">{b.label.replace(' %', '')}</td>
                  <td className="faint py-1.5 text-right">{b.first}{unit}</td>
                  <td className="py-1.5 text-right font-semibold">{b.latest}{unit}</td>
                  <td className={clsx('w-16 py-1.5 text-right font-semibold', b.change < 0 ? 'text-green' : b.change > 0 ? 'text-ink-2' : 'faint')}>
                    {b.change === 0 ? '0' : `${b.change > 0 ? '+' : '−'}${Math.abs(b.change)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {t.body.length ? <p className="faint mt-2 text-[0.75rem]">Latest on {fmtDay(t.body.reduce((a, b) => (b.latestDate > a ? b.latestDate : a), t.body[0].latestDate))}</p> : null}
    </Panel>
  );
}

// ----------------------------------------------------------- conversation

export function CheckinsPanel({ t, onOpen }: { t: Tracker; onOpen: (id: string) => void }) {
  return (
    <Panel title="Check-ins" action={t.checkins.unreviewed ? <Chip tone="yellow">{t.checkins.unreviewed} to review</Chip> : null}>
      {t.checkins.recent.length === 0 ? (
        <p className="faint py-6 text-center text-sm">No check-ins in this window.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {t.checkins.recent.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onOpen(c.id)} className="flex w-full items-center gap-3 py-2 text-left hover:bg-paper">
                <span className={clsx('h-2.5 w-2.5 flex-none rounded-full', c.reviewed ? 'bg-green' : 'border-2 border-yellow bg-yellow-tint')} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.template}</span>
                  <span className="faint block text-[0.78rem]">For {fmtDay(c.forDate)}, sent {relativeTime(c.submittedAt)}</span>
                </span>
                <span className={clsx('text-[0.8rem] font-semibold', c.reviewed ? 'text-ink-3' : 'text-blue')}>{c.reviewed ? 'Reviewed' : 'Review'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function ConversationPanel({ t }: { t: Tracker }) {
  const last = t.messages.last;
  return (
    <Panel
      title="Messages and notes"
      action={<Link href={`/messages?client=${t.client.id}`} className="btn-text text-[0.85rem] font-semibold">{t.messages.unread ? `${t.messages.unread} unread` : 'Open chat'}</Link>}
    >
      {last ? (
        <div className={clsx('rounded-[10px] px-3.5 py-2.5 text-[0.9rem]', last.fromCoach ? 'ml-6 bg-blue-tint' : 'mr-6 border border-rule bg-paper')}>
          <p className="line-clamp-3 whitespace-pre-wrap break-words">{last.body}</p>
          <p className="faint mt-1 text-[0.72rem]">{last.fromCoach ? 'You' : t.client.fullName.split(' ')[0]}, {relativeTime(last.createdAt)}</p>
        </div>
      ) : (
        <p className="faint text-sm">No messages yet.</p>
      )}
      <h3 className="label mt-5">Pinned notes</h3>
      {t.pinnedNotes.length === 0 ? (
        <p className="faint mt-1 text-sm">
          None. <Link className="text-blue hover:underline" href={`/clients/${t.client.id}?tab=notes`}>Add a note</Link>
        </p>
      ) : (
        <ul className="mt-1.5 space-y-2">
          {t.pinnedNotes.map((n) => (
            <li key={n.id} className="border-l-[3px] border-yellow pl-3 text-[0.88rem]">
              <p className="line-clamp-3 whitespace-pre-wrap">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="faint mt-5 text-[0.8rem]">
        {t.photos.count ? `${t.photos.count} progress ${t.photos.count === 1 ? 'photo' : 'photos'}, latest ${fmtDay(t.photos.lastTakenAt)}.` : 'No progress photos yet.'}{' '}
        <Link className="text-blue hover:underline" href={`/clients/${t.client.id}?tab=progress`}>See progress</Link>
      </p>
    </Panel>
  );
}

export function UpNext({ t }: { t: Tracker }) {
  const p = t.program;
  return (
    <Panel title="Program">
      {p ? (
        <>
          <p className="font-semibold">{p.name}</p>
          <p className="muted text-[0.85rem]">
            Week {p.week}, since {fmtDay(p.startDate)}
            {p.endDate ? `, ends ${fmtDay(p.endDate)}` : ''}
          </p>
          <div className="mt-2 flex gap-1" aria-label="Training days">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
              <span
                key={i}
                className={clsx('flex h-6 w-6 items-center justify-center rounded-[4px] text-[0.72rem] font-bold', p.trainingWeekdays.includes(i + 1) ? 'bg-ink text-paper' : 'bg-surface-2 text-ink-3')}
              >
                {d}
              </span>
            ))}
          </div>
          <h3 className="label mt-4">Coming up</h3>
          {t.upcoming.length === 0 ? (
            <p className="faint mt-1 text-sm">Nothing planned in the next two weeks.</p>
          ) : (
            <ul className="mt-1 divide-y divide-rule">
              {t.upcoming.map((u) => (
                <li key={u.date} className="flex justify-between gap-3 py-1.5 text-[0.88rem]">
                  <span className="truncate font-semibold">{u.title}</span>
                  <span className="muted flex-none">{new Date(`${u.date}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <div className="py-4 text-center">
          <p className="muted text-sm">No program assigned.</p>
          <Link href={`/clients/${t.client.id}?tab=training`} className="btn btn-primary btn-sm mt-3">Assign a program</Link>
        </div>
      )}
    </Panel>
  );
}

export function CompletedWorkoutsPanel({
  t,
  onOpenSession,
}: {
  t: Tracker;
  onOpenSession: (sessionId: string) => void;
}) {
  const completed = t.days
    .filter((d) => d.session?.status === 'COMPLETED')
    .slice()
    .reverse();

  return (
    <Panel
      title="Completed workouts"
      note={completed.length ? `${completed.length} ${completed.length === 1 ? 'session' : 'sessions'} in the last ${t.range.days} days (click for full set breakdown)` : undefined}
    >
      {completed.length === 0 ? (
        <p className="faint py-8 text-center text-sm">No completed workouts in this window.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {completed.slice(0, 12).map((d) => {
            const s = d.session!;
            const mins = s.durationSec ? Math.round(s.durationSec / 60) : null;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onOpenSession(s.id)}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-paper"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{s.title}</p>
                    <p className="faint text-[0.78rem]">
                      {[
                        fmtDay(d.date),
                        mins ? `${mins} min` : null,
                        `${s.sets} ${s.sets === 1 ? 'set' : 'sets'}`,
                        s.rating ? `${s.rating}/5` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <div className="flex flex-none items-center gap-3 text-right">
                    <div>
                      <p className="font-bold text-ink" style={{ fontStretch: '85%' }}>
                        {s.volumeKg > 0 ? `${s.volumeKg.toLocaleString('en-IN')} kg` : 'Done'}
                      </p>
                      <p className="faint text-[0.72rem]">{s.volumeKg > 0 ? 'lifted' : 'bodyweight'}</p>
                    </div>
                    <span className="text-xs font-semibold text-blue">Breakdown →</span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export type { Metrics };
