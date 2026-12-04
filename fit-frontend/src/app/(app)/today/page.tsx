'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { WeekPips } from '@/components/chart';
import { Avatar, Chip, Empty, ErrorNote, LoadingRows, PageHeader, Plate, type Tone } from '@/components/ui';
import { get } from '@/lib/api';
import { fmtLongDay, relativeTime } from '@/lib/format';
import type { ActivityEvent, Overview, RosterRow } from '@/lib/types';

function tone(r: RosterRow): Tone {
  if (r.daysSinceActivity === null || r.daysSinceActivity >= 3) return 'red';
  if ((!r.loggedToday && !r.checkedInToday) || r.pendingCheckins > 0) return 'yellow';
  return 'green';
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

function StatCard({
  label,
  value,
  sub,
  tone: t,
}: {
  label: string;
  value: number | string;
  sub: string;
  tone?: Tone;
}) {
  return (
    <div className="panel flex flex-col justify-between p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-ink-3">{label}</span>
        {t ? <Plate tone={t} className="!h-3.5" /> : null}
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-3xl font-bold tracking-tight text-ink">{value}</span>
        <span className="text-xs font-semibold text-ink-2">{sub}</span>
      </div>
    </div>
  );
}

function NeedsYou({ o }: { o: Overview }) {
  const items: { key: string; href: string; tone: Tone; text: string }[] = [];
  if (o.reviewQueue > 0) items.push({ key: 'review', href: '/checkins', tone: 'yellow', text: `${plural(o.reviewQueue, 'check-in')} waiting for your review` });
  for (const p of o.painAlerts ?? []) {
    items.push({
      key: `pain-${p.id}`,
      href: `/clients/${p.clientId}?tab=progress`,
      tone: 'red',
      text: `${p.clientName} reported ${p.bodyArea} discomfort (${p.severity}/10)${p.exerciseName ? ` · ${p.exerciseName}` : ''}`,
    });
  }
  for (const a of o.plateauAlerts ?? []) {
    items.push({
      key: `plateau-${a.clientId}-${a.kind}`,
      href: `/clients/${a.clientId}`,
      tone: a.kind === 'pain' ? 'red' : 'yellow',
      text: `${a.fullName}: ${a.reason}`,
    });
  }
  for (const c of o.needsAttention) items.push({ key: c.id, href: `/clients/${c.id}`, tone: 'red', text: `${c.fullName} has been quiet ${c.daysSinceActivity === null ? 'since joining' : `for ${plural(c.daysSinceActivity, 'day')}`}` });
  if (o.clients.withoutProgram > 0) items.push({ key: 'noprog', href: '/clients', tone: 'yellow', text: `${plural(o.clients.withoutProgram, 'client')} without a program` });
  if (o.clients.invited > 0) items.push({ key: 'invited', href: '/clients', tone: 'blue', text: `${plural(o.clients.invited, 'client')} without a login yet` });

  return (
    <div className="mb-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="section-title">Needs your attention</h2>
        {items.length > 0 ? <Chip tone="yellow">{items.length} open</Chip> : null}
      </div>
      {items.length === 0 ? (
        <div className="panel flex items-center gap-3 px-4 py-3.5 text-sm font-medium text-ink-2">
          <Plate tone="green" className="!h-4" />
          Nothing needs your attention right now. Everyone is on track.
        </div>
      ) : (
        <ul className="panel divide-y divide-rule overflow-hidden">
          {items.map((i) => (
            <li key={i.key}>
              <Link href={i.href} className="flex items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-ink hover:bg-paper">
                <span className="flex items-center gap-3">
                  <Plate tone={i.tone} className="!h-5" />
                  {i.text}
                </span>
                <span className="text-xs font-bold text-blue">Open →</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const ICON: Record<ActivityEvent['type'], Tone> = {
  workout_completed: 'blue', checkin_submitted: 'green', daily_log: 'none', photo_uploaded: 'yellow', login: 'none',
};

export default function TodayPage() {
  const overview = useQuery({ queryKey: ['overview'], queryFn: () => get<Overview>('admin/dashboard/overview'), refetchInterval: 60_000 });
  const feed = useQuery({ queryKey: ['activity'], queryFn: () => get<ActivityEvent[]>('admin/dashboard/activity', { limit: 25 }), refetchInterval: 60_000 });
  const [feedFilter, setFeedFilter] = useState<'all' | 'workout' | 'checkin' | 'log'>('all');
  const o = overview.data;

  const filteredFeed = (feed.data ?? []).filter((e) => {
    if (feedFilter === 'all') return true;
    if (feedFilter === 'workout') return e.type === 'workout_completed';
    if (feedFilter === 'checkin') return e.type === 'checkin_submitted';
    return e.type === 'daily_log' || e.type === 'photo_uploaded';
  });

  return (
    <>
      <PageHeader
        title="Today"
        note={o ? <span className="font-semibold text-ink">{fmtLongDay(o.date)}</span> : 'Loading your coaching overview…'}
        actions={
          <>
            <Link href="/checkins" className="btn btn-quiet">Review check-ins</Link>
            <Link href="/clients?add=1" className="btn btn-primary">+ Add client</Link>
          </>
        }
      />

      {o ? (
        <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            label="Trained today"
            tone={o.today.workoutsCompleted > 0 ? 'green' : undefined}
            value={o.today.workoutsCompleted}
            sub={`of ${o.clients.active} active`}
          />
          <StatCard
            label="Monthly check-ins"
            tone={o.checkins.pendingThisPeriod === 0 && o.checkins.totalClientsWithForms > 0 ? 'green' : o.checkins.submittedThisPeriod > 0 ? 'blue' : undefined}
            value={o.checkins.totalClientsWithForms > 0 ? `${o.checkins.submittedThisPeriod}/${o.checkins.totalClientsWithForms}` : o.today.checkinsSubmitted}
            sub={o.checkins.totalClientsWithForms > 0
              ? (o.checkins.pendingThisPeriod > 0 ? `${o.checkins.pendingThisPeriod} pending · ${o.checkins.submittedToday} today` : 'all done this period')
              : 'no active forms'}
          />
          <StatCard
            label="Waiting review"
            tone={o.reviewQueue > 0 ? 'yellow' : 'green'}
            value={o.reviewQueue}
            sub={o.reviewQueue > 0 ? 'needs feedback' : 'all caught up'}
          />
          <StatCard
            label="Last 7 days"
            tone="blue"
            value={o.week.workoutsCompleted}
            sub="completed workouts"
          />
        </div>
      ) : null}

      {overview.isError ? <ErrorNote error={overview.error} retry={() => overview.refetch()} /> : null}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="roster">
          {o ? <NeedsYou o={o} /> : null}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="roster" className="section-title">Active Roster</h2>
            <Link href="/clients" className="btn btn-text text-xs">Manage all clients →</Link>
          </div>
          <div className="panel overflow-x-auto">
            {overview.isLoading ? (
              <LoadingRows />
            ) : o && o.roster.length === 0 ? (
              <Empty title="No active clients yet" action={<Link href="/clients?add=1" className="btn btn-primary">Add your first client</Link>}>
                Clients you add appear here, with their training and check-ins.
              </Empty>
            ) : o ? (
              <table className="ledger">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Last active</th>
                    <th>Check-in</th>
                    <th>Daily log</th>
                    <th>Last 7 days</th>
                    <th className="num">To review</th>
                  </tr>
                </thead>
                <tbody>
                  {o.roster.map((r) => (
                    <tr key={r.id} className="row-link">
                      <td>
                        <Link href={`/clients/${r.id}`} className="flex items-center gap-3 after:absolute after:inset-0 after:content-['']">
                          <Plate tone={tone(r)} />
                          <Avatar name={r.fullName} size={32} />
                          <span>
                            <span className="block font-semibold leading-tight text-ink">{r.fullName}</span>
                            <span className="faint block text-xs">{r.programName ?? 'No program assigned'}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="whitespace-nowrap text-sm text-ink-2">{relativeTime(r.lastActivityAt)}</td>
                      <td className="whitespace-nowrap text-sm">
                        {r.checkedInThisPeriod ? (
                          <Chip tone="green">{r.checkedInToday ? 'Checked in today' : 'Submitted'}</Chip>
                        ) : r.pendingCheckins > 0 ? (
                          <Chip tone="yellow">{r.pendingCheckins} due</Chip>
                        ) : (
                          <span className="faint text-xs font-medium">None</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-sm">
                        {r.loggedToday ? (
                          <Chip tone="blue">Logged</Chip>
                        ) : (
                          <span className="faint text-xs font-medium">Nothing yet</span>
                        )}
                      </td>
                      <td><WeekPips done={r.workoutsThisWeek} /></td>
                      <td className="num">{r.unreviewedCheckins > 0 ? <Chip tone="yellow">{r.unreviewedCheckins}</Chip> : <span className="faint">0</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
          <p className="faint mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-medium">
            <span className="inline-flex items-center gap-1.5"><Plate tone="green" className="!h-3" /> Active today &amp; caught up</span>
            <span className="inline-flex items-center gap-1.5"><Plate tone="yellow" className="!h-3" /> Check-in due or no log today</span>
            <span className="inline-flex items-center gap-1.5"><Plate tone="red" className="!h-3" /> Quiet for 3 days or more</span>
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <Link href="/tracker" className="panel block p-4 transition-colors hover:border-blue/40 hover:bg-surface">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-3">Analytics</p>
              <p className="mt-1 font-bold text-ink">Client Tracker</p>
              <p className="faint mt-0.5 text-xs">1RM trends, adherence &amp; plateaus</p>
            </Link>
            <Link href="/programs" className="panel block p-4 transition-colors hover:border-blue/40 hover:bg-surface">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-3">Programming</p>
              <p className="mt-1 font-bold text-ink">Workout Programs</p>
              <p className="faint mt-0.5 text-xs">Build splits &amp; assign templates</p>
            </Link>
            <Link href="/messages" className="panel block p-4 transition-colors hover:border-blue/40 hover:bg-surface">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-3">Coaching</p>
              <p className="mt-1 font-bold text-ink">Client Messages</p>
              <p className="faint mt-0.5 text-xs">Reply to logs &amp; check-ins</p>
            </Link>
          </div>
        </section>

        <section aria-labelledby="feed">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="feed" className="section-title">Recent activity</h2>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter recent activity">
              {([
                { id: 'all', label: 'All' },
                { id: 'workout', label: 'Workouts' },
                { id: 'checkin', label: 'Check-ins' },
                { id: 'log', label: 'Logs' },
              ] as const).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={feedFilter === f.id}
                  onClick={() => setFeedFilter(f.id)}
                  className={`btn btn-sm !min-h-7 !px-2.5 !py-1 text-xs ${feedFilter === f.id ? 'btn-primary' : 'btn-quiet'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <div className="panel max-h-[27rem] overflow-y-auto p-4">
            {feed.isLoading ? (
              <LoadingRows rows={6} />
            ) : feed.isError ? (
              <ErrorNote error={feed.error} retry={() => feed.refetch()} />
            ) : filteredFeed.length === 0 ? (
              <p className="muted py-6 text-center text-sm">
                {feedFilter === 'all' ? 'When clients train, check in or log, it shows up here.' : 'No activity in this filter yet.'}
              </p>
            ) : (
              <ol className="divide-y divide-rule">
                {filteredFeed.map((e, i) => (
                  <li key={`${e.type}-${e.entityId}-${i}`} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                    <Plate tone={ICON[e.type]} className="mt-0.5 !h-5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.9rem] leading-snug text-ink">
                        <Link href={`/clients/${e.client.id}`} className="font-bold hover:text-blue hover:underline">{e.client.fullName}</Link>{' '}
                        <span className="muted">{e.summary}</span>
                      </p>
                      <p className="faint mt-1 text-xs font-medium">{relativeTime(e.at)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
