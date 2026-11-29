'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { get } from '@/lib/api';
import { fmtDay } from '@/lib/format';
import type { DueCheckin, Overview, TodayWorkout } from '@/lib/types';

type ToolTab = 'epley' | 'checkin' | 'snapshot';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function LiveCoachOverviewCard() {
  const q = useQuery({
    queryKey: ['home-coach-overview'],
    queryFn: () => get<Overview>('admin/dashboard/overview'),
    retry: false,
  });

  if (q.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-5 w-40 animate-pulse rounded bg-surface-2" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-surface-2" />
          ))}
        </div>
      </div>
    );
  }

  if (q.isError || !q.data) {
    return (
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <span className="chip chip-blue">Coach Session</span>
          <h2 className="mt-2 text-lg font-bold text-ink">Continue inside your Coach Console</h2>
          <p className="mt-1 text-sm text-ink-2">Open Today &amp; Roster to inspect live client training, monthly check-ins, and messages.</p>
        </div>
        <Link href="/today" className="btn btn-primary shrink-0">Open Today Console →</Link>
      </div>
    );
  }

  const o = q.data;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="chip chip-green">Live Overview</span>
          <h2 className="mt-2 text-xl font-bold text-ink">Today&apos;s Roster Snapshot</h2>
        </div>
        <Link href="/today" className="btn btn-primary btn-sm">Open Today Console →</Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-rule bg-paper p-3.5">
          <p className="text-[0.68rem] font-bold uppercase tracking-wider text-ink-3">Active clients</p>
          <p className="mt-1.5 text-2xl font-extrabold text-ink">{o.clients.active}</p>
          <p className="text-xs text-ink-2">{o.today.workoutsCompleted} trained today</p>
        </div>
        <div className="rounded-xl border border-rule bg-paper p-3.5">
          <p className="text-[0.68rem] font-bold uppercase tracking-wider text-ink-3">Monthly check-ins</p>
          <p className="mt-1.5 text-2xl font-extrabold text-blue">
            {o.checkins.totalClientsWithForms > 0 ? `${o.checkins.submittedThisPeriod}/${o.checkins.totalClientsWithForms}` : o.today.checkinsSubmitted}
          </p>
          <p className="text-xs text-ink-2">{o.checkins.pendingThisPeriod} pending this period</p>
        </div>
        <div className="rounded-xl border border-rule bg-paper p-3.5">
          <p className="text-[0.68rem] font-bold uppercase tracking-wider text-ink-3">Waiting review</p>
          <p className="mt-1.5 text-2xl font-extrabold text-ink">{o.reviewQueue}</p>
          <p className="text-xs text-ink-2">{o.reviewQueue > 0 ? 'Needs coach reply' : 'All caught up'}</p>
        </div>
        <div className="rounded-xl border border-rule bg-paper p-3.5">
          <p className="text-[0.68rem] font-bold uppercase tracking-wider text-ink-3">7-day sessions</p>
          <p className="mt-1.5 text-2xl font-extrabold text-green">{o.week.workoutsCompleted}</p>
          <p className="text-xs text-ink-2">Completed workouts</p>
        </div>
      </div>

      {o.needsAttention.length > 0 ? (
        <div className="rounded-xl border border-[#fde68a] bg-yellow-tint px-4 py-3 text-xs font-semibold text-yellow">
          {o.needsAttention.length} {o.needsAttention.length === 1 ? 'client has' : 'clients have'} been quiet 3+ days — inspect details in <Link href="/today" className="underline">Today Console</Link>.
        </div>
      ) : null}
    </div>
  );
}

function LiveClientOverviewCard() {
  const workout = useQuery({
    queryKey: ['home-client-workout'],
    queryFn: () => get<TodayWorkout>('me/workouts/today'),
    retry: false,
  });
  const due = useQuery({
    queryKey: ['home-client-checkins'],
    queryFn: () => get<DueCheckin[]>('me/checkins/due'),
    retry: false,
  });

  if (workout.isLoading || due.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-5 w-44 animate-pulse rounded bg-surface-2" />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="h-24 animate-pulse rounded-xl bg-surface-2" />
          <div className="h-24 animate-pulse rounded-xl bg-surface-2" />
        </div>
      </div>
    );
  }

  const w = workout.data;
  const dueList = due.data ?? [];
  const pendingCount = dueList.filter((d) => !d.submission).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="chip chip-blue">Live Client Hub</span>
          <h2 className="mt-2 text-xl font-bold text-ink">Your Scheduled Training &amp; Check-ins</h2>
        </div>
        <Link href="/me" className="btn btn-primary btn-sm">Open Client Hub →</Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/me/workouts" className="rounded-xl border border-rule bg-paper p-4 hover:border-blue">
          <p className="text-[0.68rem] font-bold uppercase tracking-wider text-ink-3">Today&apos;s Workout</p>
          <p className="mt-1.5 text-lg font-extrabold text-ink">
            {w?.programDay?.isRestDay ? 'Rest Day' : w?.programDay?.name ?? 'No workout scheduled'}
          </p>
          <p className="mt-1 text-xs font-semibold text-blue">
            {w?.session?.status === 'COMPLETED' ? 'Completed ✓' : w?.programDay && !w.programDay.isRestDay ? `${w.programDay.exercises.length} exercises queued →` : 'View full split →'}
          </p>
        </Link>

        <Link href="/me/checkins" className="rounded-xl border border-rule bg-paper p-4 hover:border-blue">
          <p className="text-[0.68rem] font-bold uppercase tracking-wider text-ink-3">Monthly Check-ins</p>
          <p className="mt-1.5 text-lg font-extrabold text-ink">
            {pendingCount > 0 ? `${pendingCount} check-in due` : dueList.length > 0 ? 'All submitted ✓' : 'No active forms'}
          </p>
          <p className="mt-1 text-xs font-semibold text-ink-2">
            {dueList[0] ? `Current period: ${fmtDay(dueList[0].forDate)}` : 'Manage forms & coach replies →'}
          </p>
        </Link>
      </div>
    </div>
  );
}

/** Genuine interactive engineering tools (no fake roster people) when signed out. */
function InteractiveStudioTools() {
  const [tab, setTab] = useState<ToolTab>('epley');

  // Tool 1: Live Epley 1RM calculator (exact formula used by backend exercise history)
  const [weight, setWeight] = useState(80);
  const [reps, setReps] = useState(6);
  const e1rm = useMemo(() => {
    if (reps <= 1) return weight;
    return Math.round(weight * (1 + reps / 30) * 10) / 10;
  }, [weight, reps]);

  // Tool 2: Monthly Check-in Period Clamping Explorer (matches checkin-period.util.ts)
  const [dueDay, setDueDay] = useState(31);
  const [monthIdx, setMonthIdx] = useState(1); // Feb
  const resolvedDay = useMemo(() => Math.min(dueDay, daysInMonth(2026, monthIdx)), [dueDay, monthIdx]);

  // Tool 3: Program Snapshot Isolation Toggle
  const [tailored, setTailored] = useState(true);
  const [acknowledgeOverwrite, setAcknowledgeOverwrite] = useState(false);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4">
        <div>
          <span className="chip chip-blue">Interactive Preview</span>
          <h2 className="mt-1.5 text-lg font-bold text-ink">Training &amp; Check-in Calculators</h2>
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
                'rounded-full px-3 py-1.5 transition-colors',
                tab === id ? 'bg-ink text-white' : 'text-ink-2 hover:text-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'epley' ? (
        <div className="grid gap-5 sm:grid-cols-[1.1fr_0.9fr] sm:items-center">
          <div className="space-y-4">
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

          <div className="rounded-2xl border border-rule bg-paper p-4">
            <p className="text-[0.68rem] font-bold uppercase tracking-widest text-ink-3">Estimated 1RM</p>
            <p className="mt-1 text-3xl font-extrabold text-blue">{e1rm} <span className="text-sm font-bold text-ink-2">kg</span></p>
            <div className="mt-3 space-y-1.5 border-t border-rule pt-3 text-xs font-semibold">
              {[
                ['90% Heavy Single', Math.round(e1rm * 0.9 * 2) / 2],
                ['80% Working Sets', Math.round(e1rm * 0.8 * 2) / 2],
                ['70% Volume Work', Math.round(e1rm * 0.7 * 2) / 2],
              ].map(([lbl, kg]) => (
                <div key={String(lbl)} className="flex justify-between">
                  <span className="text-ink-2">{lbl}</span>
                  <span className="font-bold text-ink">{kg} kg</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'checkin' ? (
        <div className="grid gap-5 sm:grid-cols-[1.1fr_0.9fr] sm:items-center">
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
                      'rounded-lg border py-1.5',
                      monthIdx === idx ? 'border-ink bg-ink text-white' : 'border-rule bg-surface text-ink-2 hover:bg-paper',
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-rule bg-paper p-4">
            <p className="text-[0.68rem] font-bold uppercase tracking-widest text-ink-3">Resolved Period Key</p>
            <p className="mt-1 text-2xl font-extrabold text-ink">
              2026-{String(monthIdx + 1).padStart(2, '0')}-{String(resolvedDay).padStart(2, '0')}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-ink-2">
              {resolvedDay < dueDay
                ? `Clamped cleanly from day ${dueDay} to ${MONTHS[monthIdx]}’s final day (${resolvedDay}) so monthly check-ins are never skipped.`
                : `Active check-in window opens on ${MONTHS[monthIdx]} ${resolvedDay}, 2026 and stays open until next cycle.`}
            </p>
          </div>
        </div>
      ) : null}

      {tab === 'snapshot' ? (
        <div className="grid gap-5 sm:grid-cols-[1.1fr_0.9fr] sm:items-center">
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

          <div
            className={clsx(
              'rounded-2xl border p-4 text-xs',
              tailored && !acknowledgeOverwrite
                ? 'border-[#fde68a] bg-yellow-tint text-yellow'
                : 'border-[#99f6e4] bg-green-tint text-green',
            )}
          >
            <p className="font-extrabold uppercase tracking-wider">Update Status</p>
            <p className="mt-1.5 text-base font-bold text-ink">
              {tailored && !acknowledgeOverwrite ? 'Tailored Plan Protected' : 'Ready to Sync Updates'}
            </p>
            <p className="mt-1 leading-relaxed text-ink-2">
              {tailored && !acknowledgeOverwrite
                ? 'This client has custom edits, so their plan stays intact unless the coach confirms an overwrite.'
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
    <div className="mx-auto mt-10 grid max-w-6xl gap-5 lg:grid-cols-[1.45fr_0.85fr]">
      <div className="panel p-5 sm:p-6">
        {isSignedIn ? (
          role === 'CLIENT' ? <LiveClientOverviewCard /> : <LiveCoachOverviewCard />
        ) : (
          <InteractiveStudioTools />
        )}
      </div>

      {/* Private Access Card */}
      <div className="flex flex-col justify-between rounded-2xl bg-ink p-6 text-white shadow-[0_20px_50px_-20px_rgba(17,18,20,0.45)]">
        <div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[0.7rem] font-bold uppercase tracking-wider text-neutral-200">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Private Portal
            </span>
            <span className="text-[0.7rem] font-semibold text-neutral-400">Web &amp; Mobile</span>
          </div>

          <h2 className="mt-4 text-xl font-bold text-white">Direct Coach &amp; Client Access</h2>
          <p className="mt-2 text-xs leading-relaxed text-neutral-300">
            Accounts are issued directly by your coach. Sign in anytime using your custom username, email address, or 10-digit mobile number.
          </p>

          <ul className="mt-4 space-y-2 border-t border-white/10 pt-4 text-xs font-medium text-neutral-200">
            <li className="flex items-center justify-between">
              <span className="text-neutral-400">Account Security</span>
              <span className="font-semibold text-white">Private Encrypted Sessions</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="text-neutral-400">Platforms</span>
              <span className="font-semibold text-white">Web Portal + Mobile App</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="text-neutral-400">Check-ins</span>
              <span className="font-semibold text-[#ff9f80]">Monthly Forms</span>
            </li>
          </ul>
        </div>

        <div className="mt-6 flex flex-wrap gap-2.5">
          <Link href={homeDest} className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-blue px-4 text-xs font-bold text-white hover:bg-blue-deep">
            {isSignedIn ? (role === 'CLIENT' ? 'Open Client Hub →' : 'Open Coach Console →') : 'Sign In with Account ID →'}
          </Link>
        </div>
      </div>
    </div>
  );
}

export function PortalMatrix({ isSignedIn, role }: { isSignedIn: boolean; role: 'ADMIN' | 'CLIENT' | null }) {
  const [selected, setSelected] = useState<'coach' | 'client'>(role === 'CLIENT' ? 'client' : 'coach');

  const items = selected === 'coach'
    ? [
        { title: 'Today & Quiet Alerts', desc: 'Tracks workouts today, monthly check-ins pending/submitted, unreviewed queue, and clients quiet 3+ days.', href: isSignedIn && role === 'ADMIN' ? '/today' : '/login' },
        { title: 'Client Onboarding', desc: 'Instant account creation with shareable credentials, WhatsApp handoff, and full history restoration.', href: isSignedIn && role === 'ADMIN' ? '/clients' : '/login' },
        { title: 'Program Snapshots', desc: 'Create reusable master splits, compare line-by-line structural diffs, and push updates safely without breaking tailored plans.', href: isSignedIn && role === 'ADMIN' ? '/programs' : '/login' },
        { title: 'Monthly Check-in Builder', desc: 'Design 6-type dynamic check-in forms, choose monthly due dates (1–31), and reply inside the review sheet.', href: isSignedIn && role === 'ADMIN' ? '/checkins' : '/login' },
        { title: '7 / 30 / 90-Day Tracker', desc: 'Review day-by-day attendance plates, muscle group volume bars, body weight trends, and Epley 1RM PR comparisons.', href: isSignedIn && role === 'ADMIN' ? '/tracker' : '/login' },
        { title: '1-on-1 Coaching Chat', desc: 'Direct message inbox with live unread counts and inline private coach notes per client profile.', href: isSignedIn && role === 'ADMIN' ? '/messages' : '/login' },
      ]
    : [
        { title: 'Daily Client Hub', desc: 'See today’s scheduled training day, current streak, interactive water goal, and quick daily log form.', href: isSignedIn ? '/me' : '/login' },
        { title: 'Set-by-Set Workout Player', desc: 'Log weight, reps, RPE, and warmup sets with rest timers, YouTube demos, and attached 15 MB PDF / Excel guides.', href: isSignedIn ? '/me/workouts' : '/login' },
        { title: 'Monthly Check-ins', desc: 'Complete monthly check-ins with scale sliders, numbers, choices, or private photo uploads and read coach replies.', href: isSignedIn ? '/me/checkins' : '/login' },
        { title: 'Progress & Measurements', desc: 'Track body weight trends, 10-point circumference measurements, and private progress photos.', href: isSignedIn ? '/me/progress' : '/login' },
        { title: 'Coach Messages', desc: 'Dedicated private chat thread synced in real time across web and mobile.', href: isSignedIn ? '/me/messages' : '/login' },
        { title: 'Account & Login Control', desc: 'Switch login identifier between username, email, or phone number and update passwords anytime.', href: isSignedIn ? '/me/profile' : '/login' },
      ];

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule bg-surface-2 px-6 py-5">
        <div>
          <p className="text-[0.72rem] font-extrabold uppercase tracking-widest text-blue-deep">Dual-Role Architecture</p>
          <h2 className="mt-1 text-2xl font-bold text-ink">Switch perspective without switching platforms</h2>
        </div>

        <div role="tablist" aria-label="Portal perspective" className="inline-flex rounded-full border border-rule-strong bg-white p-1 text-xs font-bold">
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

      <div className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <Link
            key={item.title}
            href={item.href}
            className="group flex flex-col justify-between rounded-xl border border-rule bg-paper p-5 hover:border-blue hover:bg-white"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-ink group-hover:text-blue">{item.title}</h3>
                <span className="text-xs font-bold text-ink-3 group-hover:text-blue">→</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ink-2">{item.desc}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
