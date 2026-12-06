'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { get } from '@/lib/api';
import type { Overview } from '@/lib/types';

type ShowcaseTab = 'console' | 'mobile' | 'calendar' | 'calculators';
type ToolTab = 'epley' | 'checkin' | 'snapshot';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/** Compact live session banner shown only when signed in, without hiding the public showcase. */
function SignedInLiveBar({ role, homeDest }: { role: 'ADMIN' | 'CLIENT' | null; homeDest: string }) {
  const q = useQuery({
    queryKey: ['home-coach-overview'],
    queryFn: () => get<Overview>('admin/dashboard/overview'),
    enabled: role === 'ADMIN',
    retry: false,
  });

  const o = q.data;

  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-green/30 bg-surface px-5 py-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-2 rounded-full bg-green-tint px-3 py-1 text-[0.72rem] font-extrabold uppercase tracking-wider text-green">
          <span className="h-2 w-2 animate-pulse rounded-full bg-green" />
          <span>{role === 'CLIENT' ? 'Client Session Active' : 'Coach Session Active'}</span>
        </span>
        {role === 'ADMIN' && o ? (
          <p className="text-sm font-semibold text-ink-2">
            <strong className="text-ink">{o.clients.active}</strong> active clients ·{' '}
            <strong className="text-ink">{o.week.workoutsCompleted}</strong> sessions this week ·{' '}
            <strong className={o.reviewQueue > 0 ? 'text-yellow' : 'text-green'}>{o.reviewQueue}</strong> waiting review
          </p>
        ) : (
          <p className="text-sm font-medium text-ink-2">
            You are signed in. Jump back into your live workspace anytime.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {role === 'ADMIN' ? (
          <>
            <Link href="/clients" className="btn btn-quiet btn-sm">Clients</Link>
            <Link href="/tracker" className="btn btn-quiet btn-sm">Tracker</Link>
          </>
        ) : null}
        <Link href={homeDest} className="btn btn-primary btn-sm">
          {role === 'CLIENT' ? 'Open Client Hub →' : 'Open Today Console →'}
        </Link>
      </div>
    </div>
  );
}

const DEMO_CLIENTS = [
  {
    id: 'aarav',
    name: 'Aarav Sharma',
    program: 'Upper / Lower 4-Day',
    tone: 'green' as const,
    status: 'On track · Trained today',
    adherence: 94,
    streak: '12d',
    tonnage: '14,820 kg',
    e1rm: '104 kg Bench',
    lastLog: 'Sleep 7.8h · Water 3.2L · 9,400 steps',
    note: 'Hit +2.5 kg PR on Incline DB Press. Ready for week 4 progression.',
  },
  {
    id: 'priya',
    name: 'Priya Nair',
    program: 'Strength & Conditioning',
    tone: 'yellow' as const,
    status: 'Check-in waiting review',
    adherence: 86,
    streak: '6d',
    tonnage: '9,450 kg',
    e1rm: '85 kg Squat',
    lastLog: 'Sleep 6.9h · Water 2.6L · 8,100 steps',
    note: 'Submitted monthly check-in with progress photos and energy rating 4/5.',
  },
  {
    id: 'kabir',
    name: 'Kabir Verma',
    program: 'Push / Pull / Legs',
    tone: 'red' as const,
    status: 'Quiet for 3 days',
    adherence: 68,
    streak: '0d',
    tonnage: '6,100 kg',
    e1rm: '130 kg Deadlift',
    lastLog: 'Sleep 5.8h · Water 1.8L · 5,200 steps',
    note: 'Missed Thursday Pull session. Send a quick 1-on-1 check-in message.',
  },
];

const DEMO_CALENDAR = [
  { day: 1, title: 'Upper A', status: 'done' as const },
  { day: 2, title: 'Lower A', status: 'done' as const },
  { day: 3, title: 'Rest', status: 'rest' as const },
  { day: 4, title: 'Upper B', status: 'done' as const },
  { day: 5, title: 'Lower B', status: 'skipped' as const },
  { day: 6, title: 'Zone 2', status: 'extra' as const },
  { day: 7, title: 'Rest', status: 'rest' as const },
  { day: 8, title: 'Upper A', status: 'done' as const },
  { day: 9, title: 'Lower A', status: 'done' as const },
  { day: 10, title: 'Rest', status: 'rest' as const },
  { day: 11, title: 'Upper B', status: 'missed' as const },
  { day: 12, title: 'Lower B', status: 'done' as const },
  { day: 13, title: 'Rest', status: 'rest' as const },
  { day: 14, title: 'Upper A', status: 'done' as const },
];

/** Interactive 4-Tab Platform Showcase for every visitor */
function PlatformShowcaseConsole({ isSignedIn, homeDest, role }: { isSignedIn: boolean; homeDest: string; role: 'ADMIN' | 'CLIENT' | null }) {
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('console');
  const [demoClientId, setDemoClientId] = useState('aarav');
  const [calFilter, setCalFilter] = useState<'all' | 'done' | 'extra' | 'skipped' | 'missed' | 'rest'>('all');
  const [mobileSets, setMobileSets] = useState<[boolean, boolean, boolean]>([true, true, false]);
  const [waterMl, setWaterMl] = useState(2250);

  const selectedClient = DEMO_CLIENTS.find((c) => c.id === demoClientId) ?? DEMO_CLIENTS[0];

  return (
    <div className="overflow-hidden rounded-3xl border border-rule-strong bg-surface shadow-[0_24px_64px_-24px_rgba(17,18,20,0.16)]">
      {/* Showcase Header & Interactive Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule bg-paper/70 px-5 py-4 sm:px-7">
        <div>
          <p className="text-[0.68rem] font-extrabold uppercase tracking-[0.18em] text-blue-deep">
            Interactive Product Tour
          </p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-ink sm:text-2xl">
            See how Fit N Track looks &amp; feels in action
          </h2>
        </div>

        <div role="tablist" aria-label="Platform preview tabs" className="inline-flex flex-wrap gap-1 rounded-2xl border border-rule-strong bg-surface p-1 text-xs font-bold shadow-sm">
          {([
            ['console', 'Coach Console'],
            ['mobile', 'Client Mobile App'],
            ['calendar', 'Training Calendar'],
            ['calculators', 'Studio Math'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={clsx(
                'rounded-xl px-3.5 py-2 transition-colors',
                activeTab === id ? 'bg-ink text-white shadow-sm' : 'text-ink-2 hover:bg-paper hover:text-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: Interactive Coach Console Preview */}
      {activeTab === 'console' ? (
        <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-12">
          {/* Left: Clickable Demo Roster */}
          <div className="space-y-2.5 lg:col-span-5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[0.7rem] font-extrabold uppercase tracking-wider text-ink-3">
                Select a client to inspect
              </span>
              <span className="text-[0.7rem] font-bold text-ink-3">3 Demo Profiles</span>
            </div>

            {DEMO_CLIENTS.map((c) => {
              const active = c.id === demoClientId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setDemoClientId(c.id)}
                  className={clsx(
                    'flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition-all',
                    active
                      ? 'border-ink bg-paper shadow-sm'
                      : 'border-rule bg-surface hover:border-ink/25 hover:bg-paper/50',
                  )}
                >
                  <span
                    className={clsx(
                      'h-10 w-1.5 shrink-0 rounded-full',
                      c.tone === 'green' ? 'bg-green' : c.tone === 'yellow' ? 'bg-yellow' : 'bg-red',
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-bold text-ink">{c.name}</p>
                      <span className="text-xs font-extrabold text-ink-2">{c.adherence}%</span>
                    </div>
                    <p className="truncate text-xs text-ink-3">{c.program}</p>
                    <p
                      className={clsx(
                        'mt-1 text-[0.72rem] font-semibold',
                        c.tone === 'green' ? 'text-green' : c.tone === 'yellow' ? 'text-yellow' : 'text-red',
                      )}
                    >
                      {c.status}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Live Selected Client Telemetry Card */}
          <div className="lg:col-span-7">
            <div className="flex h-full flex-col justify-between rounded-2xl border border-rule-strong bg-[#14161b] p-6 text-white">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <span className="text-[0.68rem] font-extrabold uppercase tracking-widest text-[#ff8d6b]">
                      Client Tracker Preview
                    </span>
                    <h3 className="mt-1 text-2xl font-bold text-white">{selectedClient.name}</h3>
                    <p className="text-xs text-neutral-400">{selectedClient.program} · {selectedClient.status}</p>
                  </div>
                  <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-extrabold text-emerald-400">
                    {selectedClient.adherence}% Plan Followed
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                    <p className="text-[0.65rem] font-bold uppercase tracking-wider text-neutral-400">Streak</p>
                    <p className="mt-1 font-display text-2xl font-black text-white">{selectedClient.streak}</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                    <p className="text-[0.65rem] font-bold uppercase tracking-wider text-neutral-400">30d Tonnage</p>
                    <p className="mt-1 font-display text-2xl font-black text-[#ff6b3d]">{selectedClient.tonnage}</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                    <p className="text-[0.65rem] font-bold uppercase tracking-wider text-neutral-400">Top e1RM</p>
                    <p className="mt-1 font-display text-lg font-black text-emerald-400">{selectedClient.e1rm}</p>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-[0.68rem] font-bold uppercase tracking-wider text-neutral-400">Recovery &amp; Coach Note</p>
                  <p className="mt-1 text-xs font-semibold text-neutral-200">{selectedClient.lastLog}</p>
                  <p className="mt-2 text-xs text-neutral-400">{selectedClient.note}</p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                <span className="text-xs text-neutral-400">Real-time sync across Web &amp; Flutter App</span>
                <Link
                  href={isSignedIn && role === 'ADMIN' ? '/tracker' : homeDest}
                  className="rounded-lg bg-[#ff5a26] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#e04818]"
                >
                  {isSignedIn && role === 'ADMIN' ? 'Open Real Tracker →' : 'Sign In to Try Live →'}
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab 2: Client Mobile App Preview */}
      {activeTab === 'mobile' ? (
        <div className="grid gap-8 p-5 sm:p-7 lg:grid-cols-12 lg:items-center">
          <div className="space-y-5 lg:col-span-6">
            <span className="chip chip-blue">Flutter Mobile Experience</span>
            <h3 className="text-2xl font-bold tracking-tight text-ink">
              Built for clients in the gym, one thumb away
            </h3>
            <p className="text-sm leading-relaxed text-ink-2">
              Clients open their phone, see today&apos;s exact split, watch YouTube form demos, log every set with automatic 1RM tracking, and tap to log water &amp; steps.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-rule bg-paper/70 p-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-blue-deep">Set-by-Set Player</p>
                <p className="mt-1 text-xs text-ink-2">Weight, reps, RPE &amp; auto rest timer</p>
              </div>
              <div className="rounded-xl border border-rule bg-paper/70 p-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-green">Daily Habit Rings</p>
                <p className="mt-1 text-xs text-ink-2">Steps, hydration, sleep &amp; weight</p>
              </div>
            </div>

            <Link
              href={isSignedIn ? (role === 'CLIENT' ? '/me' : '/today') : '/login'}
              className="btn btn-primary btn-sm"
            >
              {isSignedIn ? 'Open Your Workspace →' : 'Sign In to Explore →'}
            </Link>
          </div>

          {/* Interactive Phone Mockup */}
          <div className="flex justify-center lg:col-span-6">
            <div className="w-full max-w-[340px] rounded-[2rem] border-4 border-ink bg-[#14161b] p-4 text-white shadow-2xl">
              <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-white/20" />
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div>
                  <p className="text-[0.65rem] font-bold uppercase tracking-widest text-[#ff8d6b]">Today&apos;s Workout</p>
                  <p className="text-base font-extrabold text-white">Upper Body Push</p>
                </div>
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[0.68rem] font-bold text-emerald-400">
                  {mobileSets.filter(Boolean).length}/3 Sets
                </span>
              </div>

              <div className="mt-3 space-y-2">
                {mobileSets.map((done, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setMobileSets((prev) => prev.map((v, i) => (i === idx ? !v : v)) as [boolean, boolean, boolean])
                    }
                    className={clsx(
                      'flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs transition-colors',
                      done ? 'border-emerald-500/40 bg-emerald-500/15 text-white' : 'border-white/10 bg-white/[0.04] text-neutral-300',
                    )}
                  >
                    <span className="font-bold">Set {idx + 1} · 80kg × 6</span>
                    <span className={done ? 'font-extrabold text-emerald-400' : 'text-neutral-400'}>
                      {done ? 'Done ✓' : 'Tap to log'}
                    </span>
                  </button>
                ))}
              </div>

              <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-neutral-300">Hydration Goal</span>
                  <span className="font-extrabold text-sky-400">{(waterMl / 1000).toFixed(2)} / 3.00 L</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-sky-400 transition-all" style={{ width: `${Math.min(100, (waterMl / 3000) * 100)}%` }} />
                </div>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setWaterMl((w) => Math.min(4000, w + 250))}
                    className="flex-1 rounded-lg bg-white/10 py-1 text-[0.7rem] font-bold hover:bg-white/20"
                  >
                    +250 ml
                  </button>
                  <button
                    type="button"
                    onClick={() => setWaterMl(2000)}
                    className="rounded-lg border border-white/10 px-3 py-1 text-[0.7rem] font-bold text-neutral-400 hover:text-white"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab 3: Interactive Training Calendar & Filter Preview */}
      {activeTab === 'calendar' ? (
        <div className="p-5 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-ink">2-Week Training Calendar Preview</h3>
              <p className="text-xs text-ink-2">Click any status filter pill below to highlight matching workout days.</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'all', label: 'All (14)', dot: '' },
                { id: 'done', label: 'Done (7)', dot: 'bg-green' },
                { id: 'extra', label: 'Extra (1)', dot: 'bg-blue' },
                { id: 'skipped', label: 'Skipped (1)', dot: 'bg-yellow' },
                { id: 'missed', label: 'Missed (1)', dot: 'bg-red' },
                { id: 'rest', label: 'Rest (4)', dot: 'bg-ink-3' },
              ] as const).map((f) => {
                const active = calFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setCalFilter(f.id)}
                    className={clsx(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors',
                      active ? 'border-ink bg-ink text-white' : 'border-rule-strong bg-paper text-ink-2 hover:bg-surface',
                    )}
                  >
                    {f.dot ? <span className={clsx('h-2 w-2 rounded-full', active ? 'bg-white' : f.dot)} /> : null}
                    <span>{f.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
              <div key={w} className="text-center text-[0.7rem] font-extrabold uppercase tracking-wider text-ink-3">
                {w}
              </div>
            ))}
            {DEMO_CALENDAR.map((d) => {
              const matched = calFilter === 'all' || d.status === calFilter;
              return (
                <div
                  key={d.day}
                  className={clsx(
                    'flex min-h-[4.25rem] flex-col justify-between rounded-xl border p-2.5 transition-all',
                    d.status === 'done' && 'border-green/35 bg-green-tint',
                    d.status === 'extra' && 'border-blue/35 bg-blue-tint',
                    d.status === 'skipped' && 'border-yellow/45 bg-yellow-tint',
                    d.status === 'missed' && 'border-red/40 bg-red-tint',
                    d.status === 'rest' && 'border-rule bg-paper/60',
                    !matched && 'opacity-20 grayscale',
                    matched && calFilter !== 'all' && 'ring-2 ring-ink/30',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-ink">{d.day}</span>
                    {d.status !== 'rest' ? (
                      <span
                        className={clsx(
                          'h-2 w-2 rounded-full',
                          d.status === 'done' && 'bg-green',
                          d.status === 'extra' && 'bg-blue',
                          d.status === 'skipped' && 'bg-yellow',
                          d.status === 'missed' && 'bg-red',
                        )}
                      />
                    ) : null}
                  </div>
                  <p className="truncate text-[0.72rem] font-bold text-ink-2">{d.title}</p>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Tab 4: Studio Calculators */}
      {activeTab === 'calculators' ? (
        <div className="p-5 sm:p-7">
          <InteractiveStudioTools />
        </div>
      ) : null}
    </div>
  );
}

/** Genuine interactive engineering tools. */
function InteractiveStudioTools() {
  const [tab, setTab] = useState<ToolTab>('epley');

  const [weight, setWeight] = useState(80);
  const [reps, setReps] = useState(6);
  const e1rm = useMemo(() => {
    if (reps <= 1) return weight;
    return Math.round(weight * (1 + reps / 30) * 10) / 10;
  }, [weight, reps]);

  const [dueDay, setDueDay] = useState(31);
  const [monthIdx, setMonthIdx] = useState(1);
  const resolvedDay = useMemo(() => Math.min(dueDay, daysInMonth(2026, monthIdx)), [dueDay, monthIdx]);

  const [tailored, setTailored] = useState(true);
  const [acknowledgeOverwrite, setAcknowledgeOverwrite] = useState(false);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4">
        <div>
          <span className="chip chip-blue">Engine Logic</span>
          <h3 className="mt-1.5 text-lg font-bold text-ink">Training &amp; Check-in Calculators</h3>
        </div>

        <div role="tablist" aria-label="Interactive calculators" className="inline-flex rounded-full border border-rule bg-paper p-1 text-xs font-bold">
          {([
            ['epley', '1RM Math'],
            ['checkin', 'Monthly Due'],
            ['snapshot', 'Plan Guard'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={clsx(
                'rounded-full px-3.5 py-1.5 transition-colors',
                tab === id ? 'bg-ink text-white shadow-sm' : 'text-ink-2 hover:text-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'epley' ? (
        <div className="grid gap-6 sm:grid-cols-[1.1fr_0.9fr] sm:items-center">
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'Bench 80kg × 6', w: 80, r: 6 },
                { label: 'Squat 120kg × 5', w: 120, r: 5 },
                { label: 'Deadlift 160kg × 3', w: 160, r: 3 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setWeight(preset.w);
                    setReps(preset.r);
                  }}
                  className={clsx(
                    'rounded-full border px-3 py-1 text-[0.72rem] font-bold transition-colors',
                    weight === preset.w && reps === preset.r
                      ? 'border-blue bg-blue-tint text-blue-deep'
                      : 'border-rule bg-paper text-ink-2 hover:border-ink/30 hover:text-ink',
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs font-bold">
                <span className="text-ink-2">Logged Top Set Weight</span>
                <span className="text-ink">{weight} kg</span>
              </div>
              <input
                type="range"
                min={20}
                max={220}
                step={2.5}
                value={weight}
                onChange={(e) => setWeight(Number(e.target.value))}
                className="w-full accent-[#d64014]"
                aria-label="Weight in kg"
              />
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs font-bold">
                <span className="text-ink-2">Completed Reps</span>
                <span className="text-ink">{reps} reps</span>
              </div>
              <input
                type="range"
                min={1}
                max={15}
                step={1}
                value={reps}
                onChange={(e) => setReps(Number(e.target.value))}
                className="w-full accent-[#d64014]"
                aria-label="Completed repetitions"
              />
            </div>

            <p className="text-xs leading-relaxed text-ink-3">
              Uses the Epley formula (<code className="rounded bg-paper px-1.5 py-0.5 font-mono text-ink">weight × (1 + reps / 30)</code>) applied automatically across logged sets to track strength personal bests.
            </p>
          </div>

          <div className="rounded-xl border border-rule bg-paper/70 p-5">
            <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.16em] text-ink-3">Estimated 1RM</p>
            <p className="mt-1 font-display text-5xl font-black tracking-tight text-blue sm:text-6xl">
              {e1rm} <span className="text-xl font-bold text-ink-2">kg</span>
            </p>
            <div className="mt-5 space-y-3">
              {[
                ['90% Heavy Single', Math.round(e1rm * 0.9 * 2) / 2, 90],
                ['80% Working Sets', Math.round(e1rm * 0.8 * 2) / 2, 80],
                ['70% Volume Work', Math.round(e1rm * 0.7 * 2) / 2, 70],
              ].map(([lbl, kg, pct]) => (
                <div key={String(lbl)} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-ink-2">{lbl}</span>
                    <span className="font-bold text-ink">{kg} kg</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full rounded-full bg-blue transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'checkin' ? (
        <div className="grid gap-6 sm:grid-cols-[1.1fr_0.9fr] sm:items-center">
          <div className="space-y-4">
            <div>
              <div className="mb-1.5 flex justify-between text-xs font-bold">
                <span className="text-ink-2">Template Due Day of Month</span>
                <span className="text-blue">Day {dueDay}</span>
              </div>
              <input
                type="range"
                min={1}
                max={31}
                value={dueDay}
                onChange={(e) => setDueDay(Number(e.target.value))}
                className="w-full accent-[#d64014]"
                aria-label="Due day of month"
              />
            </div>

            <div>
              <p className="mb-1.5 text-xs font-bold text-ink-2">Calendar Month (2026)</p>
              <div className="grid grid-cols-6 gap-1.5 text-xs font-bold">
                {MONTHS.map((m, idx) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMonthIdx(idx)}
                    className={clsx(
                      'rounded-lg border py-1.5 transition-colors',
                      monthIdx === idx ? 'border-ink bg-ink text-white' : 'border-rule bg-surface text-ink-2 hover:bg-paper',
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-rule bg-paper/70 p-5">
            <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.16em] text-ink-3">Resolved Period Key</p>
            <p className="mt-1 font-display text-4xl font-black tracking-tight text-ink sm:text-5xl">
              2026-{String(monthIdx + 1).padStart(2, '0')}-{String(resolvedDay).padStart(2, '0')}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink-2">
              {resolvedDay < dueDay
                ? `Clamped from day ${dueDay} to ${MONTHS[monthIdx]}’s final day (${resolvedDay}) so monthly check-ins are never skipped.`
                : `Active check-in window opens on ${MONTHS[monthIdx]} ${resolvedDay}, 2026.`}
            </p>
          </div>
        </div>
      ) : null}

      {tab === 'snapshot' ? (
        <div className="grid gap-6 sm:grid-cols-[1.1fr_0.9fr] sm:items-center">
          <div className="space-y-3 text-sm">
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-rule bg-paper px-4 py-3">
              <span className="font-semibold text-ink">Client plan was locally tailored</span>
              <input
                type="checkbox"
                checked={tailored}
                onChange={(e) => setTailored(e.target.checked)}
                className="h-4 w-4 accent-[#d64014]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-rule bg-paper px-4 py-3">
              <span className="font-semibold text-ink">Confirm overwriting custom edits</span>
              <input
                type="checkbox"
                checked={acknowledgeOverwrite}
                onChange={(e) => setAcknowledgeOverwrite(e.target.checked)}
                className="h-4 w-4 accent-[#d64014]"
              />
            </label>
            <p className="text-xs text-ink-3">
              Protects customized client plans so editing a master program template never unexpectedly overwrites individual client schedules.
            </p>
          </div>

          <div className="rounded-xl border border-rule bg-paper/70 p-5">
            <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.16em] text-ink-3">Update Status</p>
            <p
              className={clsx(
                'mt-1 font-display text-3xl font-black tracking-tight sm:text-4xl',
                tailored && !acknowledgeOverwrite ? 'text-yellow' : 'text-green',
              )}
            >
              {tailored && !acknowledgeOverwrite ? 'Tailored Plan Protected' : 'Ready to Sync'}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink-2">
              {tailored && !acknowledgeOverwrite
                ? 'Custom client edits stay intact unless the coach explicitly confirms an overwrite.'
                : 'New exercises and set targets sync cleanly to the client workout schedule.'}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function HeroWorkspaceBento({
  isSignedIn,
  role,
  homeDest,
}: {
  isSignedIn: boolean;
  role: 'ADMIN' | 'CLIENT' | null;
  homeDest: string;
}) {
  return (
    <div className="space-y-8">
      {isSignedIn ? <SignedInLiveBar role={role} homeDest={homeDest} /> : null}

      <PlatformShowcaseConsole isSignedIn={isSignedIn} homeDest={homeDest} role={role} />

      {/* Trust & Platform Capability Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex items-center gap-3.5 rounded-xl border border-rule bg-surface px-4 py-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-tint text-blue-deep">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </span>
          <div>
            <p className="text-[0.68rem] font-extrabold uppercase tracking-[0.14em] text-blue-deep">Account Security</p>
            <p className="text-sm font-bold text-ink">Private Encrypted Sessions</p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-rule bg-surface px-4 py-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-green-tint text-green">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="4" width="14" height="10" rx="2" />
              <rect x="14" y="8" width="8" height="12" rx="2" />
              <path d="M6 18h5" />
            </svg>
          </span>
          <div>
            <p className="text-[0.68rem] font-extrabold uppercase tracking-[0.14em] text-green">Platforms</p>
            <p className="text-sm font-bold text-ink">Web Portal + Flutter Mobile App</p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-rule bg-surface px-4 py-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-ink">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </span>
          <div>
            <p className="text-[0.68rem] font-extrabold uppercase tracking-[0.14em] text-ink-3">Login Methods</p>
            <p className="text-sm font-bold text-ink">Username · Email · Phone</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Interactive 3-Step Coaching Workflow Explorer */
export function WorkflowExplorer() {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [copied, setCopied] = useState(false);
  const [setsDone, setSetsDone] = useState<[boolean, boolean, boolean]>([true, true, false]);
  const [reviewed, setReviewed] = useState(false);

  const steps = [
    {
      num: '01',
      title: 'Onboard & assign split',
      desc: 'Issue private accounts in seconds, share via WhatsApp, and tailor master programs without affecting other clients.',
    },
    {
      num: '02',
      title: 'Train & log daily',
      desc: 'Clients log sets, RPE, steps, sleep, and water alongside YouTube form demos and attached PDF/Excel guides.',
    },
    {
      num: '03',
      title: 'Review & progress',
      desc: 'Track monthly check-ins, spot quiet clients early, and push safe structural split updates with full diff control.',
    },
  ] as const;

  const doneCount = setsDone.filter(Boolean).length;

  return (
    <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
      {/* Left: Interactive Step Selector */}
      <div className="space-y-3 lg:col-span-6">
        {steps.map((s, idx) => {
          const active = step === idx;
          return (
            <button
              key={s.num}
              type="button"
              onClick={() => setStep(idx as 0 | 1 | 2)}
              aria-pressed={active}
              className={clsx(
                'w-full rounded-2xl border p-5 text-left transition-all',
                active
                  ? 'border-ink bg-paper shadow-sm'
                  : 'border-rule bg-surface hover:border-ink/25 hover:bg-paper/40',
              )}
            >
              <div className="flex items-start gap-4">
                <span
                  className={clsx(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-lg font-black',
                    active
                      ? idx === 1
                        ? 'bg-blue text-white'
                        : idx === 2
                          ? 'bg-green text-white'
                          : 'bg-ink text-white'
                      : 'bg-surface-2 text-ink-2',
                  )}
                >
                  {s.num}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-ink sm:text-lg">{s.title}</h3>
                    <span className={clsx('text-xs font-bold transition-transform', active ? 'translate-x-0.5 text-ink' : 'text-ink-3')}>
                      {active ? 'Active →' : 'Preview'}
                    </span>
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-ink-2">{s.desc}</p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Right: Interactive Live Preview Panel */}
      <div className="lg:col-span-6">
        <div className="overflow-hidden rounded-2xl border border-rule-strong bg-[#14161b] p-6 text-white shadow-[0_24px_60px_-20px_rgba(17,18,20,0.45)]">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5a26]" />
              <span className="text-xs font-extrabold uppercase tracking-widest text-neutral-300">
                {step === 0 ? 'Step 01 · Client Onboarding' : step === 1 ? 'Step 02 · Live Set Logger' : 'Step 03 · Coach Review'}
              </span>
            </div>
            <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[0.68rem] font-bold text-neutral-300">
              Interactive Demo
            </span>
          </div>

          {step === 0 ? (
            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-neutral-400">New Client Account</p>
                  <p className="mt-1 text-base font-bold text-white">Aarav Sharma</p>
                  <p className="text-xs text-neutral-400">@aarav_fit · Upper / Lower 4-Day Split</p>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[0.7rem] font-bold text-emerald-400">
                  Isolated Plan
                </span>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-[0.68rem] font-bold uppercase tracking-wider text-neutral-400">Instant WhatsApp Credentials</p>
                <p className="mt-1.5 font-mono text-xs text-neutral-200">
                  fitntrack.app/login · user: aarav_fit · temp: FNT-9482
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="rounded-lg bg-[#ff5a26] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#e04818]"
                  >
                    {copied ? 'Copied for WhatsApp ✓' : 'Copy Invite Message'}
                  </button>
                  <span className="inline-flex items-center rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-neutral-300">
                    Snapshot v1 Locked
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-neutral-400">Bench Press · Target 3 × 6–8</p>
                  <p className="mt-0.5 text-base font-bold text-white">Click sets to mark complete</p>
                </div>
                <span className="rounded-lg border border-[#ff5a26]/40 bg-[#ff5a26]/15 px-2.5 py-1 text-xs font-extrabold text-[#ff8d6b]">
                  e1RM: 96 kg
                </span>
              </div>

              <div className="space-y-2">
                {setsDone.map((done, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() =>
                      setSetsDone((prev) => prev.map((v, idx) => (idx === i ? !v : v)) as [boolean, boolean, boolean])
                    }
                    className={clsx(
                      'flex w-full items-center justify-between rounded-xl border px-4 py-2.5 text-sm transition-colors',
                      done
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-white'
                        : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:border-white/25',
                    )}
                  >
                    <span className="font-bold">Set {i + 1} · 80 kg × 6 reps · RPE 8</span>
                    <span className={clsx('text-xs font-extrabold', done ? 'text-emerald-400' : 'text-neutral-400')}>
                      {done ? 'Logged ✓' : 'Tap to log'}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-neutral-300">
                <span>{doneCount}/3 sets completed</span>
                <div className="flex gap-2">
                  <span className="rounded-md bg-white/5 px-2.5 py-1">Sleep 7.5h</span>
                  <span className="rounded-md bg-white/5 px-2.5 py-1">Water 3.0L</span>
                  <span className="rounded-md bg-white/5 px-2.5 py-1">9,200 steps</span>
                </div>
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                  <p className="text-[0.65rem] font-bold uppercase tracking-wider text-neutral-400">30d Adherence</p>
                  <p className="mt-1 font-display text-2xl font-black text-emerald-400">91%</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                  <p className="text-[0.65rem] font-bold uppercase tracking-wider text-neutral-400">Monthly Check-in</p>
                  <p className="mt-1 font-display text-2xl font-black text-white">Submitted</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                  <p className="text-[0.65rem] font-bold uppercase tracking-wider text-neutral-400">Plan Drift</p>
                  <p className="mt-1 font-display text-2xl font-black text-[#ff8d6b]">v2 Ready</p>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-xs font-semibold text-neutral-300">
                  &ldquo;Energy felt great this month, squat top set moved up +5 kg.&rdquo;
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setReviewed((v) => !v)}
                    className={clsx(
                      'rounded-lg px-3.5 py-1.5 text-xs font-extrabold transition-colors',
                      reviewed ? 'bg-emerald-500 text-white' : 'bg-[#ff5a26] text-white hover:bg-[#e04818]',
                    )}
                  >
                    {reviewed ? 'Reviewed & Replied ✓' : 'Send Coach Feedback'}
                  </button>
                  <span className="text-xs text-neutral-400">Safe Diff Push: +1 set Incline DB Press</span>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function PortalMatrix({ isSignedIn, role }: { isSignedIn: boolean; role: 'ADMIN' | 'CLIENT' | null }) {
  const [selected, setSelected] = useState<'coach' | 'client'>(role === 'CLIENT' ? 'client' : 'coach');

  const items = selected === 'coach'
    ? [
        { title: 'Today & Quiet Alerts', tag: 'Web + Mobile', desc: 'Live workouts, monthly check-ins, and clients quiet 3+ days.', href: isSignedIn && role === 'ADMIN' ? '/today' : '/login' },
        { title: 'Client Onboarding', tag: 'Instant', desc: 'Instant accounts, WhatsApp handoff, and history restore.', href: isSignedIn && role === 'ADMIN' ? '/clients' : '/login' },
        { title: 'Program Snapshots', tag: 'Safe Diff', desc: 'Reusable master splits with safe structural diff updates.', href: isSignedIn && role === 'ADMIN' ? '/programs' : '/login' },
        { title: 'Monthly Check-in Builder', tag: '6 Types', desc: 'Dynamic forms with scheduled due dates (1–31).', href: isSignedIn && role === 'ADMIN' ? '/checkins' : '/login' },
        { title: '7 / 30 / 90-Day Tracker', tag: 'Analytics', desc: 'Attendance plates, muscle volume bars, and Epley 1RM PRs.', href: isSignedIn && role === 'ADMIN' ? '/tracker' : '/login' },
        { title: '1-on-1 Coaching Chat', tag: 'Direct', desc: 'Direct inbox with unread counts and private coach notes.', href: isSignedIn && role === 'ADMIN' ? '/messages' : '/login' },
      ]
    : [
        { title: 'Daily Client Hub', tag: 'Today', desc: 'Today’s scheduled split, streak, water goal, and habit log.', href: isSignedIn ? '/me' : '/login' },
        { title: 'Set-by-Set Workout Player', tag: 'Live Log', desc: 'Log weight, reps, RPE, YouTube demos, and 15 MB guides.', href: isSignedIn ? '/me/workouts' : '/login' },
        { title: 'Monthly Check-ins', tag: 'Feedback', desc: 'Sliders, numbers, choices, private photos, and coach replies.', href: isSignedIn ? '/me/checkins' : '/login' },
        { title: 'Progress & Measurements', tag: 'Charts', desc: 'Weight trends, 10-point measurements, and private photos.', href: isSignedIn ? '/me/progress' : '/login' },
        { title: 'Coach Messages', tag: '1-on-1', desc: 'Private 1-on-1 thread synced across web and mobile.', href: isSignedIn ? '/me/messages' : '/login' },
        { title: 'Account & Login Control', tag: 'Flexible', desc: 'Sign in with username, email, or phone anytime.', href: isSignedIn ? '/me/profile' : '/login' },
      ];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4 pb-8">
        <div>
          <p className="text-[0.72rem] font-extrabold uppercase tracking-widest text-blue-deep">Dual-Role Architecture</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Switch perspective without switching platforms
          </h2>
        </div>

        <div role="tablist" aria-label="Portal perspective" className="inline-flex rounded-full border border-rule-strong bg-surface p-1 text-xs font-bold shadow-sm">
          <button
            type="button"
            role="tab"
            aria-selected={selected === 'coach'}
            onClick={() => setSelected('coach')}
            className={clsx('rounded-full px-4 py-2 transition-colors', selected === 'coach' ? 'bg-ink text-white' : 'text-ink-2 hover:text-ink')}
          >
            Coach Workspace
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={selected === 'client'}
            onClick={() => setSelected('client')}
            className={clsx('rounded-full px-4 py-2 transition-colors', selected === 'client' ? 'bg-blue text-white' : 'text-ink-2 hover:text-ink')}
          >
            Client Experience
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map((item, idx) => (
          <Link
            key={item.title}
            href={item.href}
            className="group flex flex-col justify-between rounded-2xl border border-rule bg-surface p-5 transition-all hover:-translate-y-0.5 hover:border-blue hover:shadow-[0_12px_30px_-15px_rgba(214,64,20,0.28)]"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-paper font-mono text-xs font-extrabold text-ink-2 group-hover:bg-blue-tint group-hover:text-blue-deep">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span className="rounded-full border border-rule bg-paper px-2.5 py-0.5 text-[0.68rem] font-bold text-ink-3 group-hover:border-blue/30 group-hover:text-blue-deep">
                  {item.tag}
                </span>
              </div>
              <h3 className="mt-4 text-base font-bold text-ink group-hover:text-blue">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{item.desc}</p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-rule pt-3 text-xs font-bold text-ink-3 group-hover:text-blue">
              <span>{selected === 'coach' ? 'Open module' : 'Open client view'}</span>
              <span className="transition-transform group-hover:translate-x-1">→</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
