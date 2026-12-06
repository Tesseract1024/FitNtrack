'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BrandMark } from '@/components/brand-mark';
import { ClientPwaBanner, PwaInstallGuideSheet, PwaUpdateBanner } from '@/components/pwa-install';
import { Avatar } from '@/components/ui';
import { get } from '@/lib/api';
import { todayISO } from '@/lib/format';
import { useMe } from '@/lib/hooks';
import { clearAppCaches } from '@/lib/pwa';
import type { DueCheckin, TodayWorkout } from '@/lib/types';

function ClientIcon({ name }: { name: string }) {
  const props = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (name) {
    case 'home':
      return <svg {...props}><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>;
    case 'workouts':
      return <svg {...props}><path d="M6.5 6.5h11" /><path d="M6.5 17.5h11" /><path d="M6 20V4" /><path d="M18 20V4" /><path d="M3 15V9" /><path d="M21 15V9" /></svg>;
    case 'calendar':
      return <svg {...props}><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>;
    case 'checkins':
      return <svg {...props}><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>;
    case 'progress':
      return <svg {...props}><path d="M3 3v18h18" /><path d="M7 15l4-4 4 3 5-7" /></svg>;
    case 'messages':
      return <svg {...props}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>;
    case 'notifications':
      return <svg {...props}><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>;
    default:
      return <svg {...props}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>;
  }
}

const CLIENT_NAV = [
  { href: '/me', label: 'Home', icon: 'home', exact: true },
  { href: '/me/workouts', label: 'Workouts', icon: 'workouts' },
  { href: '/me/calendar', label: 'Calendar', icon: 'calendar' },
  { href: '/me/checkins', label: 'Check-ins', icon: 'checkins' },
  { href: '/me/progress', label: 'Progress', icon: 'progress' },
  { href: '/me/messages', label: 'Messages', icon: 'messages' },
  { href: '/me/notifications', label: 'Notifications', icon: 'notifications' },
  { href: '/me/profile', label: 'Profile', icon: 'profile' },
];

const BOTTOM_NAV_HREFS = ['/me', '/me/workouts', '/me/calendar', '/me/checkins', '/me/messages'];
const ADMIN_BOTTOM_NAV_HREFS = ['/me', '/me/workouts', '/me/calendar', '/me/checkins', '/me/progress'];

export default function ClientLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const today = todayISO();
  const [open, setOpen] = useState(false);
  const [dismissPwd, setDismissPwd] = useState(false);
  const [exitingImpersonation, setExitingImpersonation] = useState(false);
  const canUseClientMessages = Boolean(me.data && (me.data.role === 'CLIENT' || me.data.impersonatedBy));
  const hideClientMessages = me.data?.role === 'ADMIN' && !me.data.impersonatedBy;
  const visibleNav = hideClientMessages ? CLIENT_NAV.filter((n) => n.href !== '/me/messages') : CLIENT_NAV;
  const bottomHrefs = hideClientMessages ? ADMIN_BOTTOM_NAV_HREFS : BOTTOM_NAV_HREFS;
  const bottomNav = bottomHrefs
    .map((href) => visibleNav.find((n) => n.href === href))
    .filter((n): n is (typeof CLIENT_NAV)[number] => Boolean(n));

  const unreadMsgs = useQuery({
    queryKey: ['me-messages-unread'],
    queryFn: () => get<{ count: number }>('me/messages/unread-count'),
    refetchInterval: 30_000,
    enabled: canUseClientMessages,
  });
  const unreadNotifs = useQuery({
    queryKey: ['me-notifications-unread'],
    queryFn: () => get<{ count: number }>('me/notifications/unread-count'),
    refetchInterval: 30_000,
  });
  const dueCheckins = useQuery({
    queryKey: ['me-checkins-due'],
    queryFn: () => get<DueCheckin[]>('me/checkins/due'),
    refetchInterval: 60_000,
  });
  const todayWorkout = useQuery({
    queryKey: ['me-today', today],
    queryFn: () => get<TodayWorkout>('me/workouts/today', { date: today }),
    staleTime: 30_000,
  });

  const msgCount = unreadMsgs.data?.count ?? 0;
  const notifCount = unreadNotifs.data?.count ?? 0;
  const dueCount = (dueCheckins.data ?? []).filter((d) => !d.submission).length;
  const isWorkoutActive = todayWorkout.data?.session?.status === 'IN_PROGRESS';

  useEffect(() => setOpen(false), [path]);
  useEffect(() => setDismissPwd(false), [me.data?.id]);

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    await clearAppCaches();
    qc.clear();
    router.replace('/login');
  }

  async function exitImpersonation() {
    if (exitingImpersonation) return;
    setExitingImpersonation(true);
    try {
      const res = await fetch('/api/auth/exit-impersonation', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientId: me.data?.id }),
      });
      const json = await res.json().catch(() => null);
      await clearAppCaches();
      qc.clear();
      if (!res.ok) {
        router.replace('/login?expired=1');
        return;
      }
      const returnTo = typeof json?.data?.returnTo === 'string' ? json.data.returnTo : '/today';
      router.replace(returnTo);
      router.refresh();
    } finally {
      setExitingImpersonation(false);
    }
  }

  const active = (href: string, exact?: boolean) => (exact ? path === href : path === href || path.startsWith(href + '/'));

  const rail = (
    <nav aria-label="Client navigation" className="flex h-full flex-col text-neutral-200">
      <div className="mb-8 flex items-center justify-between px-2">
        <Link href="/" className="flex items-center gap-2.5">
          <BrandMark />
          <span className="text-[1.12rem] font-extrabold tracking-tight text-white">Fit N Track</span>
        </Link>
      </div>

      <p className="mb-2 px-3 text-[0.68rem] font-bold uppercase tracking-widest text-neutral-400">Training</p>
      <ul className="space-y-1">
        {visibleNav.map((n) => {
          const isCurrent = active(n.href, n.exact);
          const badge =
            n.href === '/me/messages' ? msgCount : n.href === '/me/notifications' ? notifCount : n.href === '/me/checkins' ? dueCount : 0;
          return (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={isCurrent ? 'page' : undefined}
                className={clsx(
                  'relative flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-[0.9rem] font-semibold',
                  isCurrent ? 'bg-blue text-white shadow-sm' : 'text-neutral-300 hover:bg-white/10 hover:text-white',
                )}
              >
                <span className={clsx(isCurrent ? 'text-white' : 'text-neutral-400')}>
                  <ClientIcon name={n.icon} />
                </span>
                <span className="flex-1">{n.label}</span>
                {badge > 0 ? (
                  <span
                    className={clsx(
                      'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[0.72rem] font-extrabold',
                      isCurrent ? 'bg-white text-blue-deep' : n.href === '/me/checkins' ? 'bg-amber-400 text-ink' : 'bg-blue text-white',
                    )}
                  >
                    {badge}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="mt-auto space-y-2 border-t border-white/10 pt-4">
        {me.data?.impersonatedBy ? (
          <button
            type="button"
            disabled={exitingImpersonation}
            onClick={exitImpersonation}
            className="block w-full rounded-[var(--radius-control)] border border-white/20 bg-white/10 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-60"
          >
            {exitingImpersonation ? 'Returning…' : '← Back to Coach Console'}
          </button>
        ) : me.data?.role === 'ADMIN' ? (
          <Link href="/today" className="block w-full rounded-[var(--radius-control)] border border-white/20 bg-white/10 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-white/15">
            ← Back to Coach Console
          </Link>
        ) : null}
        <div className="flex items-center gap-2.5 rounded-[var(--radius-control)] bg-white/5 px-3 py-2.5">
          <Avatar name={me.data?.fullName ?? '·'} size={30} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{me.data?.fullName ?? 'Athlete'}</p>
            <p className="truncate text-[0.72rem] font-medium text-neutral-400">
              {me.data?.username ? `@${me.data.username}` : 'Client Hub'}
            </p>
          </div>
        </div>
        <button onClick={signOut} className="w-full rounded-[var(--radius-control)] border border-white/15 bg-white/5 py-2 text-xs font-semibold text-neutral-200 hover:bg-white/10 hover:text-white">
          Sign out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-[100dvh] bg-paper lg:pl-[15.75rem]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--radius-control)] focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <aside className="hidden bg-ink px-4 py-6 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-[15.75rem] lg:overflow-y-auto">{rail}</aside>

      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-white/10 bg-ink px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white lg:hidden">
        <Link href="/me" className="flex items-center gap-2">
          <BrandMark />
          <span className="text-lg font-extrabold tracking-tight text-white">Fit N Track</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/me/profile" aria-label="Profile & App Settings" className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10">
            <Avatar name={me.data?.fullName ?? '·'} size={30} />
          </Link>
          <button
            type="button"
            className="inline-flex min-h-[40px] items-center rounded-[var(--radius-control)] border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? 'Close' : 'Menu'}
          </button>
        </div>
      </div>
      {open ? <div className="border-b border-white/10 bg-ink px-4 py-4 lg:hidden">{rail}</div> : null}

      <main id="main-content" tabIndex={-1} className="min-w-0 px-4 pt-5 pb-[calc(5.75rem+env(safe-area-inset-bottom))] outline-none sm:px-8 lg:px-10 lg:py-9">
        <div className="mx-auto max-w-[76rem]">
          {me.data?.impersonatedBy ? (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-amber-300 bg-yellow-tint px-4 py-2.5 text-sm font-semibold text-amber-900">
              <span>Viewing as {me.data.fullName} (impersonated by {me.data.impersonatedBy.fullName})</span>
              <button
                type="button"
                disabled={exitingImpersonation}
                onClick={exitImpersonation}
                className="btn btn-primary btn-sm"
              >
                {exitingImpersonation ? 'Returning…' : '← Return to Coach'}
              </button>
            </div>
          ) : null}

          <PwaUpdateBanner isWorkoutActive={isWorkoutActive} />
          <ClientPwaBanner
            authenticated={me.isSuccess && me.data?.role === 'CLIENT'}
            userId={me.data?.id}
            isWorkoutActive={isWorkoutActive}
          />

          {me.data?.usingDefaultPassword && !dismissPwd && path !== '/me/profile' ? (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-blue/25 bg-blue-tint px-4 py-3 text-sm">
              <div className="flex items-center gap-2.5">
                <span className="plate plate-blue !h-4" />
                <span className="font-medium text-ink">
                  You&apos;re still using the default starting password. Change it anytime for better account security.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Link href="/me/profile" className="btn btn-primary btn-sm">Change password</Link>
                <button type="button" onClick={() => setDismissPwd(true)} className="btn btn-quiet btn-sm">Not now</button>
              </div>
            </div>
          ) : null}

          {children}
        </div>
      </main>

      {/* Mobile / iOS Bottom Tab Navigation */}
      <nav
        aria-label="Mobile tabs"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-rule-strong bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
      >
        <ul className="grid grid-cols-5">
          {bottomNav.map((n) => {
            const isCurrent = active(n.href, n.exact);
            const badge = n.href === '/me/messages' ? msgCount : n.href === '/me/checkins' ? dueCount : 0;
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={clsx(
                    'relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[0.68rem] font-bold',
                    isCurrent ? 'text-blue' : 'text-ink-2',
                  )}
                >
                  {isCurrent ? <span aria-hidden className="absolute top-0 h-[2.5px] w-8 rounded-b-full bg-blue" /> : null}
                  <span className="relative">
                    <ClientIcon name={n.icon} />
                    {badge > 0 ? (
                      <span className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-blue px-1 text-[0.62rem] font-extrabold text-white">
                        {badge}
                      </span>
                    ) : null}
                  </span>
                  <span className="truncate">{n.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <PwaInstallGuideSheet />
    </div>
  );
}
