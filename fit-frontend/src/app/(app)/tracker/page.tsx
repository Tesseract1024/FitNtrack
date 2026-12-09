'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { WeekPips } from '@/components/chart';
import { ExerciseHistorySheet } from '@/components/exercise-history-sheet';
import { SessionBreakdownSheet } from '@/components/session-breakdown';
import { SubmissionSheet } from '@/components/submission-sheet';
import { Avatar, Empty, ErrorNote, Plate, Skeleton, type Tone } from '@/components/ui';
import { get } from '@/lib/api';
import { fmtDay, relativeTime } from '@/lib/format';
import type { Overview, RosterRow } from '@/lib/types';
import { Ledger } from './ledger';
import { BodyPanel, CheckinsPanel, CompletedWorkoutsPanel, ConversationPanel, KeyNumbers, Lifts, MuscleBalance, UpNext, WeeklyVolume, WeightPanel, WellbeingPanel } from './panels';
import type { Tracker } from './types';

const RANGES = [7, 30, 90] as const;
type Range = (typeof RANGES)[number];

/** Red: gone quiet. Yellow: something waiting on the coach. Green: on track. */
function rosterTone(r: RosterRow): Tone {
  if (r.daysSinceActivity === null || r.daysSinceActivity >= 3) return 'red';
  if (r.unreviewedCheckins > 0) return 'yellow';
  return 'green';
}
const TONE_ORDER: Record<Tone, number> = { red: 0, yellow: 1, green: 2, blue: 3, none: 4 };

function Roster({ rows, selected, onSelect }: { rows: RosterRow[]; selected: string | null; onSelect: (id: string) => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows
      .filter((r) => !s || r.fullName.toLowerCase().includes(s))
      .sort((a, b) => TONE_ORDER[rosterTone(a)] - TONE_ORDER[rosterTone(b)] || a.fullName.localeCompare(b.fullName));
  }, [rows, q]);

  return (
    <div className="panel flex max-h-[calc(100dvh-8rem)] flex-col overflow-hidden lg:sticky lg:top-6">
      <div className="border-b border-rule p-3">
        <input className="input" type="search" placeholder={`Search ${rows.length} clients`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clients" />
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto" aria-label="Clients">
        {list.map((r) => {
          const tone = rosterTone(r);
          return (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onSelect(r.id)}
                aria-current={selected === r.id ? 'true' : undefined}
                className={clsx('flex w-full items-center gap-3 border-b border-rule px-3 py-2.5 text-left', selected === r.id ? 'bg-blue-tint' : 'hover:bg-paper')}
              >
                <Plate tone={tone} className="!h-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{r.fullName}</span>
                  <span className="faint block truncate text-[0.75rem]">
                    {tone === 'red' ? (r.daysSinceActivity === null ? 'No activity yet' : `Quiet for ${r.daysSinceActivity} days`) : tone === 'yellow' ? `${r.unreviewedCheckins} check-in${r.unreviewedCheckins === 1 ? '' : 's'} to review` : r.programName ?? 'No program'}
                  </span>
                </span>
                <WeekPips done={r.workoutsThisWeek} />
              </button>
            </li>
          );
        })}
        {list.length === 0 ? <li className="faint p-4 text-center text-sm">No clients match.</li> : null}
      </ul>
      <p className="faint border-t border-rule px-3 py-2 text-[0.72rem]">Bars show workouts in the last 7 days.</p>
    </div>
  );
}

function RangePicker({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return (
    <div role="radiogroup" aria-label="Time window" className="inline-flex rounded-[var(--radius-control)] border border-rule-strong bg-surface p-0.5">
      {RANGES.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={value === r}
          onClick={() => onChange(r)}
          className={clsx('rounded-[4px] px-3 py-1 text-[0.85rem] font-semibold', value === r ? 'bg-ink text-paper' : 'text-ink-2 hover:text-ink')}
        >
          {r} days
        </button>
      ))}
    </div>
  );
}

function Header({ t, range, onRange }: { t: Tracker; range: Range; onRange: (r: Range) => void }) {
  const c = t.client;
  const facts = [
    c.age ? `${c.age} yrs` : null,
    c.heightCm ? `${c.heightCm} cm` : null,
    c.experienceLevel,
    `Client since ${fmtDay(c.memberSince)}`,
  ].filter(Boolean);
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
      <div className="flex min-w-0 items-center gap-4">
        <Avatar name={c.fullName} size={64} />
        <div className="min-w-0">
          <h1 className="page-title truncate">{c.fullName}</h1>
          <p className="muted mt-1 text-[0.9rem]">{facts.join(', ')}</p>
          <p className="mt-1 text-[0.9rem]">
            {c.goal ? <><span className="faint">Goal </span><strong>{c.goal}</strong><span className="faint">. </span></> : null}
            <span className="faint">Last active {relativeTime(t.lastActivityAt)}</span>
          </p>
          {c.injuriesNotes ? <p className="mt-1 text-[0.85rem] text-red">Injuries: {c.injuriesNotes}</p> : null}
        </div>
      </div>
      <div className="flex flex-col items-end gap-2.5">
        <RangePicker value={range} onChange={onRange} />
        <div className="flex gap-2">
          <Link href={`/messages?client=${c.id}`} className="btn btn-quiet btn-sm">Message</Link>
          <Link href={`/clients/${c.id}`} className="btn btn-quiet btn-sm">Client page</Link>
        </div>
      </div>
    </header>
  );
}

function Flags({ t }: { t: Tracker }) {
  if (t.flags.length === 0) {
    return (
      <p className="flex items-center gap-2 text-[0.9rem]">
        <Plate tone="green" className="!h-4" />
        Nothing needs your attention for {t.client.fullName.split(' ')[0]} right now.
      </p>
    );
  }
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Things to know">
      {t.flags.map((f) => (
        <li
          key={f.text}
          className={clsx(
            'flex items-center gap-2 rounded-[var(--radius-control)] border py-1.5 pl-2 pr-3 text-[0.86rem] font-semibold',
            f.tone === 'red' && 'border-red/30 bg-red-tint text-[#8f2119]',
            f.tone === 'yellow' && 'border-yellow/40 bg-yellow-tint text-[#6b4f00]',
            f.tone === 'green' && 'border-green/30 bg-green-tint text-[#1d5a37]',
          )}
        >
          <Plate tone={f.tone} className="!h-4" />
          {f.text}
        </li>
      ))}
    </ul>
  );
}

function TrackerView({ clientId, range, onRange }: { clientId: string; range: Range; onRange: (r: Range) => void }) {
  const [checkin, setCheckin] = useState<string | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['tracker', clientId, range],
    queryFn: () => get<Tracker>(`admin/dashboard/clients/${clientId}/tracker`, { days: range }),
    refetchInterval: 60_000,
    placeholderData: (prev) => (prev?.client.id === clientId ? prev : undefined),
  });

  if (q.isLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading">
        <div className="flex items-center gap-4"><Skeleton className="h-16 w-16 rounded-full" /><div className="space-y-2"><Skeleton className="h-8 w-64" /><Skeleton className="h-4 w-80" /></div></div>
        <Skeleton className="h-28" />
        <Skeleton className="h-72" />
        <div className="grid gap-5 xl:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
      </div>
    );
  }
  if (q.isError || !q.data) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  const t = q.data;

  return (
    <div className={clsx('space-y-5 transition-opacity', q.isFetching && q.isPlaceholderData && 'opacity-60')}>
      <Header t={t} range={range} onRange={onRange} />
      <Flags t={t} />
      <KeyNumbers t={t} />
      <Ledger key={`${t.client.id}-${t.range.days}`} days={t.days} upcoming={t.upcoming} onOpenCheckin={setCheckin} onOpenSession={setSessionId} />
      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <WeightPanel t={t} />
        <WellbeingPanel t={t} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <WeeklyVolume t={t} />
        <MuscleBalance t={t} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Lifts t={t} onSelectExercise={setHistoryId} />
        <CompletedWorkoutsPanel t={t} onOpenSession={setSessionId} />
      </div>
      <BodyPanel t={t} />
      <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <UpNext t={t} />
        <CheckinsPanel t={t} onOpen={setCheckin} />
        <ConversationPanel t={t} />
      </div>
      <p className="faint text-[0.75rem]">
        Showing {fmtDay(t.range.from)} to {fmtDay(t.range.to)}, compared with the {t.range.days} days before. Days follow the client’s time zone ({t.client.timezone}).
      </p>
      <SubmissionSheet id={checkin} onClose={() => { setCheckin(null); void q.refetch(); }} />
      <ExerciseHistorySheet exerciseId={historyId} clientId={t.client.id} onClose={() => setHistoryId(null)} />
      <SessionBreakdownSheet sessionId={sessionId} onClose={() => setSessionId(null)} onHistory={setHistoryId} />
    </div>
  );
}

function Inner() {
  const router = useRouter();
  const sp = useSearchParams();
  const overview = useQuery({ queryKey: ['overview'], queryFn: () => get<Overview>('admin/dashboard/overview'), refetchInterval: 60_000 });
  const roster = overview.data?.roster ?? [];
  const selected = sp.get('client');
  const rangeParam = Number(sp.get('days'));
  const range: Range = (RANGES as readonly number[]).includes(rangeParam) ? (rangeParam as Range) : 30;

  const go = (client: string | null, days: Range) =>
    router.replace(`/tracker?${new URLSearchParams({ ...(client ? { client } : {}), days: String(days) })}`, { scroll: false });

  // Open the client who most needs a look when none is chosen.
  useEffect(() => {
    if (selected || roster.length === 0) return;
    const first = [...roster].sort((a, b) => TONE_ORDER[rosterTone(a)] - TONE_ORDER[rosterTone(b)] || a.fullName.localeCompare(b.fullName))[0];
    go(first.id, range);
  }, [selected, roster.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label">Client tracker</p>
          <p className="muted text-[0.9rem]">One client at a time: training, recovery, body and conversation together.</p>
        </div>
        {roster.length ? (
          <label className="lg:hidden">
            <span className="sr-only">Client</span>
            <select className="input" value={selected ?? ''} onChange={(e) => go(e.target.value, range)}>
              {roster.map((r) => <option key={r.id} value={r.id}>{r.fullName}</option>)}
            </select>
          </label>
        ) : null}
      </div>
      {overview.isError ? (
        <ErrorNote error={overview.error} retry={() => overview.refetch()} />
      ) : overview.isLoading ? (
        <Skeleton className="h-96" />
      ) : roster.length === 0 && !selected ? (
        <Empty title="No active clients yet" action={<Link href="/clients?add=1" className="btn btn-primary">Add a client</Link>}>
          Once a client is active, their training, recovery and progress show up here.
        </Empty>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <aside className="hidden lg:block">
            <Roster rows={roster} selected={selected} onSelect={(id) => go(id, range)} />
          </aside>
          <div className="min-w-0">{selected ? <TrackerView clientId={selected} range={range} onRange={(r) => go(selected, r)} /> : null}</div>
        </div>
      )}
    </>
  );
}

export default function TrackerPage() {
  return <Suspense><Inner /></Suspense>;
}
