'use client';

import Link from 'next/link';
import { HealthScreeningPanel } from '@/components/health-screening-panel';
import { Chip, Plate } from '@/components/ui';
import { fmtDay, fmtDayYear, WEEKDAYS, dur } from '@/lib/format';
import type { ClientOverview } from '@/lib/types';
import type { Tracker } from '../../tracker/types';

export function OverviewTab({ o, tracker, onTab, readOnly = false }: { o: ClientOverview; tracker?: Tracker; onTab: (t: 'training' | 'notes' | 'progress' | 'messages') => void; readOnly?: boolean }) {
  const c = o.client;
  const m = tracker?.metrics;
  return (
    <div className="space-y-8">
      {tracker && tracker.flags.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Coaching attention flags">
          {tracker.flags.map((f) => (
            <li
              key={f.text}
              className={`inline-flex items-center gap-2 rounded-[var(--radius-control)] border px-3 py-1.5 text-[0.84rem] font-semibold ${
                f.tone === 'red'
                  ? 'border-[#e8c3be] bg-red-tint text-red'
                  : f.tone === 'yellow'
                    ? 'border-[#ebd8a8] bg-yellow-tint text-ink'
                    : 'border-[#c5dec5] bg-green-tint text-green'
              }`}
            >
              <Plate tone={f.tone} className="!h-3.5" />
              {f.text}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="grid gap-10 lg:grid-cols-2">
      <div className="space-y-9">
        <section>
          <h2 className="section-title mb-3">Current program</h2>
          {o.program ? (
            <div className="panel p-4">
              {readOnly ? (
                <p className="text-lg font-semibold">{o.program.name}</p>
              ) : (
                <Link href={`/programs/${o.program.programId}`} className="text-lg font-semibold hover:underline">{o.program.name}</Link>
              )}
              <p className="muted mt-1 text-sm">
                Started {fmtDayYear(o.program.startDate)}{o.program.endDate ? `, ends ${fmtDayYear(o.program.endDate)}` : ''}.{' '}
                {o.program.trainingWeekdays.length > 0
                  ? `Trains ${o.program.trainingWeekdays.map((d) => WEEKDAYS[d - 1]).join(', ')}.`
                  : 'Flexible schedule (any day).'}
              </p>
              <button className="btn btn-text mt-2 -ml-1" onClick={() => onTab('training')}>See sessions and plan</button>
            </div>
          ) : (
            <p className="muted">No program yet.{!readOnly ? <> <button className="btn btn-text" onClick={() => onTab('training')}>Assign one</button></> : null}</p>
          )}
        </section>

        <section>
          <h2 className="section-title mb-3">Last 30 days</h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <dt className="muted">Workouts finished</dt><dd className="font-semibold">{o.last30Days.workouts.completed} of {o.last30Days.workouts.scheduled}</dd>
            <dt className="muted">Workouts skipped</dt><dd className="font-semibold">{o.last30Days.workouts.skipped}</dd>
            <dt className="muted">Days with a daily log</dt><dd className="font-semibold">{o.last30Days.dailyLogs}</dd>
            <dt className="muted">Average steps</dt><dd className="font-semibold">{o.last30Days.avgSteps?.toLocaleString('en-IN') ?? 'No data'}</dd>
            <dt className="muted">Average sleep</dt><dd className="font-semibold">{o.last30Days.avgSleepHours ? `${o.last30Days.avgSleepHours} hours` : 'No data'}</dd>
            {m ? (
              <>
                <dt className="muted">Average water</dt><dd className="font-semibold">{m.avgWaterLiters != null ? `${m.avgWaterLiters} L` : 'No data'}</dd>
                <dt className="muted">Energy / Mood</dt><dd className="font-semibold">{m.avgEnergy ?? '–'} / {m.avgMood ?? '–'} <span className="faint font-normal">(of 5)</span></dd>
                <dt className="muted">Soreness (avg)</dt><dd className={`font-semibold ${m.avgSoreness != null && m.avgSoreness >= 4 ? 'text-red' : ''}`}>{m.avgSoreness != null ? `${m.avgSoreness}/5` : 'No data'}</dd>
              </>
            ) : null}
            <dt className="muted">Progress photos</dt><dd className="font-semibold">{o.photoCount}</dd>
          </dl>
        </section>

        {(o.activePainReports ?? 0) > 0 ? (
          <section className="panel border-[#e8c3be] bg-red-tint/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="section-title text-red">Active discomfort reports</h2>
                <p className="muted mt-0.5 text-sm">
                  {o.activePainReports} active {o.activePainReports === 1 ? 'report' : 'reports'} logged by this client.
                </p>
              </div>
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => onTab('progress')}>
                Review reports →
              </button>
            </div>
          </section>
        ) : null}

        {c.profile?.goal || o.weight.goalKg ? (
          <section>
            <h2 className="section-title mb-3">Goal</h2>
            {c.profile?.goal ? <p>{c.profile.goal}</p> : null}
            {o.weight.startingKg || o.weight.goalKg ? (
              <p className="muted mt-1 text-sm">
                {[o.weight.startingKg ? `Started at ${o.weight.startingKg} kg` : null, o.weight.currentKg ? `now ${o.weight.currentKg} kg` : null, o.weight.goalKg ? `aiming for ${o.weight.goalKg} kg` : null].filter(Boolean).join(', ')}
                {o.weight.changeKg !== null ? ` (${o.weight.changeKg > 0 ? '+' : ''}${o.weight.changeKg} kg)` : ''}
                {o.weight.remainingKg != null ? ` · ${o.weight.remainingKg} kg to go` : ''}
                {o.weight.goalProgressPct != null ? ` (${o.weight.goalProgressPct}%)` : ''}
                {o.weight.targetDate ? ` · Target ${fmtDayYear(o.weight.targetDate)}` : ''}.
              </p>
            ) : null}
            {o.weight.goalProgressPct != null ? (
              <div className="mt-3 max-w-sm">
                <div className="mb-1 flex justify-between text-xs font-semibold">
                  <span>{o.weight.goalProgressPct}% of goal</span>
                  {o.weight.remainingKg != null ? <span className="muted">{o.weight.remainingKg} kg to go</span> : null}
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#eceee9]">
                  <div className="h-full rounded-full bg-green" style={{ width: `${o.weight.goalProgressPct}%` }} />
                </div>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>

      <div className="space-y-9">
        <section>
          <h2 className="section-title mb-3">Recent sessions</h2>
          {o.recentSessions.length === 0 ? <p className="muted">No finished sessions yet.</p> : (
            <ul className="divide-y divide-rule border-y border-rule">
              {o.recentSessions.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span><span className="font-semibold">{s.title}</span><span className="faint block text-[0.82rem]">{fmtDay(s.scheduledDate)}{s.durationSec ? `, ${dur(s.durationSec)}` : ''}, {s._count.sets} sets{s.rating ? `, felt ${s.rating} out of 5` : ''}</span></span>
                  <Chip tone={s.status === 'COMPLETED' ? 'green' : 'grey'}>{s.status === 'COMPLETED' ? 'Done' : 'Skipped'}</Chip>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <div className="mb-3 flex items-baseline justify-between"><h2 className="section-title">Pinned notes</h2><button className="btn btn-text" onClick={() => onTab('notes')}>All notes</button></div>
          {o.pinnedNotes.length === 0 ? <p className="muted">Pin a note and it shows here.</p> : (
            <ul className="space-y-3">{o.pinnedNotes.map((n) => <li key={n.id} className="panel whitespace-pre-wrap p-3.5 text-[0.93rem]">{n.body}</li>)}</ul>
          )}
        </section>

        {o.latestMeasurement ? (
          <section>
            <div className="mb-3 flex items-baseline justify-between"><h2 className="section-title">Latest measurements</h2><button className="btn btn-text" onClick={() => onTab('progress')}>History</button></div>
            <p className="muted text-sm">
              {fmtDayYear(o.latestMeasurement.measuredAt)}:{' '}
              {[['weight', o.latestMeasurement.weightKg, 'kg'], ['body fat', o.latestMeasurement.bodyFatPct, '%'], ['waist', o.latestMeasurement.waistCm, 'cm'], ['chest', o.latestMeasurement.chestCm, 'cm'], ['hips', o.latestMeasurement.hipsCm, 'cm']]
                .filter((x) => x[1] !== null).map((x) => `${x[0]} ${x[1]} ${x[2]}`).join(', ') || 'no values'}
            </p>
            {o.weight.goalProgressPct != null ? (
              <div className="mt-3 max-w-sm">
                <div className="mb-1 flex justify-between text-xs font-semibold">
                  <span>{o.weight.goalProgressPct}% of goal</span>
                  {o.weight.remainingKg != null ? <span className="muted">{o.weight.remainingKg} kg to go</span> : null}
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#eceee9]">
                  <div className="h-full rounded-full bg-green" style={{ width: `${o.weight.goalProgressPct}%` }} />
                </div>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>

    {!readOnly ? <HealthScreeningPanel clientId={c.id} /> : null}
    </div>
  );
}
