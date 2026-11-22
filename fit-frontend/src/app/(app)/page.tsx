'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { WeekPips } from '@/components/chart';
import { Empty, ErrorNote, Figure, LoadingRows, PageHeader, Plate, type Tone } from '@/components/ui';
import { get } from '@/lib/api';
import { fmtLongDay, relativeTime } from '@/lib/format';
import type { ActivityEvent, Overview, RosterRow } from '@/lib/types';

function tone(r: RosterRow): Tone {
  if (r.daysSinceActivity === null || r.daysSinceActivity >= 3) return 'red';
  if (!r.checkedInToday && !r.loggedToday) return 'yellow';
  return 'green';
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;


function NeedsYou({ o }: { o: Overview }) {
  const items: { key: string; href: string; tone: Tone; text: string }[] = [];
  if (o.reviewQueue > 0) items.push({ key: 'review', href: '/checkins', tone: 'yellow', text: `${plural(o.reviewQueue, 'check-in')} waiting for your review` });
  for (const c of o.needsAttention) items.push({ key: c.id, href: `/clients/${c.id}`, tone: 'red', text: `${c.fullName} has been quiet ${c.daysSinceActivity === null ? 'since joining' : `for ${plural(c.daysSinceActivity, 'day')}`}` });
  if (o.clients.withoutProgram > 0) items.push({ key: 'noprog', href: '/clients', tone: 'yellow', text: `${plural(o.clients.withoutProgram, 'client')} without a program` });
  if (o.clients.invited > 0) items.push({ key: 'invited', href: '/clients', tone: 'blue', text: `${plural(o.clients.invited, 'client')} without a login yet` });
  return (
    <div className="mb-8">
      <h2 className="section-title mb-3">Needs you</h2>
      {items.length === 0 ? (
        <p className="muted flex items-center gap-2.5 text-sm"><Plate tone="green" className="!h-4" />Nothing needs you right now.</p>
      ) : (
        <ul className="panel divide-y divide-rule">
          {items.map((i) => (
            <li key={i.key}>
              <Link href={i.href} className="flex items-center gap-3 px-4 py-3 font-medium hover:bg-paper">
                <Plate tone={i.tone} className="!h-5" />
                {i.text}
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
  const o = overview.data;

  return (
    <>
      <PageHeader
        title="Today"
        note={o ? <span className="font-semibold text-ink">{fmtLongDay(o.date)}</span> : 'Loading your clients…'}
        actions={<Link href="/clients?add=1" className="btn btn-primary">Add a client</Link>}
      />


      {o ? (
        <div className="panel mb-10 grid grid-cols-2 lg:grid-cols-4 [&>*]:px-5 [&>*]:py-4 [&>*:not(:first-child)]:lg:border-l [&>*]:border-rule">
          <Figure label="Trained today" tone={o.today.workoutsCompleted > 0 ? 'green' : undefined} value={<>{o.today.workoutsCompleted}<span className="faint ml-1 text-sm font-semibold">of {o.clients.active} clients</span></>} />
          <Figure label="Checked in today" tone={o.today.checkinsSubmitted > 0 ? 'green' : undefined} value={<>{o.today.checkinsSubmitted}<span className="faint ml-1 text-sm font-semibold">{o.today.checkinsPending > 0 ? `${o.today.checkinsPending} pending` : 'none pending'}</span></>} />
          <Figure label="Waiting for review" tone={o.reviewQueue > 0 ? 'yellow' : undefined} value={o.reviewQueue} />
          <Figure label="Workouts, last 7 days" value={o.week.workoutsCompleted} />
        </div>
      ) : null}

      {overview.isError ? <ErrorNote error={overview.error} retry={() => overview.refetch()} /> : null}

      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="roster">
          {o ? <NeedsYou o={o} /> : null}
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="roster" className="section-title">Clients</h2>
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
                    <th>Today</th>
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
                          <span>
                            <span className="block font-semibold leading-tight">{r.fullName}</span>
                            <span className="faint block text-[0.82rem]">{r.programName ?? 'No program assigned'}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="whitespace-nowrap">{relativeTime(r.lastActivityAt)}</td>
                      <td className="whitespace-nowrap text-sm">
                        {r.checkedInToday ? 'Checked in' : r.loggedToday ? 'Logged' : <span className="faint">Nothing yet</span>}
                      </td>
                      <td><WeekPips done={r.workoutsThisWeek} /></td>
                      <td className="num">{r.unreviewedCheckins > 0 ? <span className="chip chip-yellow">{r.unreviewedCheckins}</span> : <span className="faint">0</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
          <p className="faint mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8rem]">
            <span className="inline-flex items-center gap-1.5"><Plate tone="green" className="!h-3" /> Active today</span>
            <span className="inline-flex items-center gap-1.5"><Plate tone="yellow" className="!h-3" /> No check-in or log yet</span>
            <span className="inline-flex items-center gap-1.5"><Plate tone="red" className="!h-3" /> Quiet for 3 days or more</span>
          </p>
        </section>

        <section aria-labelledby="feed">
          <h2 id="feed" className="section-title mb-3">Recent activity</h2>
          {feed.isLoading ? (
            <LoadingRows rows={6} />
          ) : feed.isError ? (
            <ErrorNote error={feed.error} retry={() => feed.refetch()} />
          ) : feed.data && feed.data.length === 0 ? (
            <p className="muted text-sm">When clients train, check in or log, it shows up here.</p>
          ) : (
            <ol className="relative space-y-0">
              {feed.data?.map((e, i) => (
                <li key={`${e.type}-${e.entityId}-${i}`} className="flex gap-3 border-b border-rule py-3 first:pt-0 last:border-0">
                  <Plate tone={ICON[e.type]} className="mt-0.5 !h-5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.92rem] leading-snug">
                      <Link href={`/clients/${e.client.id}`} className="font-semibold hover:underline">{e.client.fullName}</Link>{' '}
                      <span className="muted">{e.summary}</span>
                    </p>
                    <p className="faint mt-0.5 text-[0.8rem]">{relativeTime(e.at)}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}
