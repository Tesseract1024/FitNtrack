'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BrandMark } from '@/components/brand-mark';
import { ClientPwaBanner, PwaInstallGuideSheet, PwaUpdateBanner } from '@/components/pwa-install';
import { Avatar, ConfirmSheet } from '@/components/ui';
import { get } from '@/lib/api';
import { todayISO } from '@/lib/format';
import { useMe } from '@/lib/hooks';
import { applyThemePreferences, readCachedThemePreferences, type UserSettings } from '@/lib/preferences';
import { clearAppCaches } from '@/lib/pwa';
import type { DueCheckin, HealthScreeningStatusResponse, TodayWorkout } from '@/lib/types';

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
    case 'settings':
      return <svg {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>;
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
];

const BOTTOM_NAV_HREFS = ['/me', '/me/workouts', '/me/calendar', '/me/checkins', '/me/messages'];
const ADMIN_BOTTOM_NAV_HREFS = ['/me', '/me/workouts', '/me/calendar', '/me/checkins', '/me/progress'];

export default function ClientLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const today = todayISO();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [pendingNavHref, setPendingNavHref] = useState<string | null>(null);
  const [dismissPwd, setDismissPwd] = useState(false);
  const [exitingImpersonation, setExitingImpersonation] = useState(false);
  const canUseClientMessages = Boolean(me.data && (me.data.role === 'CLIENT' || me.data.impersonatedBy));
  const hideClientMessages = me.data?.role === 'ADMIN' && !me.data.impersonatedBy;
  const visibleNav = hideClientMessages ? CLIENT_NAV.filter((n) => n.href !== '/me/messages') : CLIENT_NAV;
  const bottomHrefs = hideClientMessages ? ADMIN_BOTTOM_NAV_HREFS : BOTTOM_NAV_HREFS;
  const bottomNav = bottomHrefs
    .map((href) => visibleNav.find((n) => n.href === href))
    .filter((n): n is (typeof CLIENT_NAV)[number] => Boolean(n));

  const needsScreeningGate = Boolean(me.data && me.data.role === 'CLIENT' && !me.data.impersonatedBy);
  const screeningQ = useQuery({
    queryKey: ['me-health-screening-status'],
    queryFn: () => get<HealthScreeningStatusResponse>('me/health-screening/status'),
    enabled: needsScreeningGate,
    staleTime: 30_000,
  });
  const screeningChecking = needsScreeningGate && screeningQ.isLoading;
  const screeningCleared = !needsScreeningGate || Boolean(screeningQ.data?.canAccessDashboard);

  const unreadMsgs = useQuery({
    queryKey: ['me-messages-unread'],
    queryFn: () => get<{ count: number }>('me/messages/unread-count'),
    refetchInterval: 30_000,
    enabled: canUseClientMessages && screeningCleared,
  });
  const unreadNotifs = useQuery({
    queryKey: ['me-notifications-unread'],
    queryFn: () => get<{ count: number }>('me/notifications/unread-count'),
    refetchInterval: 30_000,
    enabled: Boolean(me.data),
  });

  const clientSettings = useQuery({
    queryKey: ['my-settings'],
    queryFn: () => get<UserSettings>('me/settings'),
    enabled: Boolean(me.data),
  });

  useEffect(() => {
    const cached = readCachedThemePreferences();
    if (cached) applyThemePreferences(cached);
  }, []);

  useEffect(() => {
    if (!clientSettings.data) return;
    applyThemePreferences({
      theme: clientSettings.data.theme,
      compactMode: clientSettings.data.compactMode,
    });
  }, [clientSettings.data]);
  const dueCheckins = useQuery({
    queryKey: ['me-checkins-due'],
    queryFn: () => get<DueCheckin[]>('me/checkins/due'),
    refetchInterval: 60_000,
    enabled: screeningCleared,
  });
  const todayWorkout = useQuery({
    queryKey: ['me-today', today],
    queryFn: () => get<TodayWorkout>('me/workouts/today', { date: today }),
    staleTime: 30_000,
    enabled: screeningCleared,
  });

  const msgCount = unreadMsgs.data?.count ?? 0;
  const notifCount = unreadNotifs.data?.count ?? 0;
  const dueCount = (dueCheckins.data ?? []).filter((d) => !d.submission).length;
  const isWorkoutActive =
    todayWorkout.data?.session?.status === 'IN_PROGRESS' ||
    (typeof window !== 'undefined' && Boolean((window as { __fitntrackActiveWorkout?: boolean }).__fitntrackActiveWorkout));

  const guardNavClick = (e: { preventDefault: () => void }, href: string) => {
    if (path.startsWith('/me/workouts') && href !== '/me/workouts' && isWorkoutActive) {
      e.preventDefault();
      setPendingNavHref(href);
    }
  };

  useEffect(() => setMobileOpen(false), [path]);
  useEffect(() => setDismissPwd(false), [me.data?.id]);
  useEffect(() => {
    if (needsScreeningGate && !screeningChecking && !screeningCleared && path !== '/me/health-check') {
      router.replace('/me/health-check');
    }
  }, [needsScreeningGate, screeningChecking, screeningCleared, path, router]);

  async function signOut() {
    setSigningOut(true);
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

  const handleToggle = () => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setDesktopOpen((d) => !d);
    } else {
      setMobileOpen((m) => !m);
    }
  };

  const labelReveal = clsx(
    'whitespace-nowrap transition-opacity duration-200 ease-out',
    mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
    desktopOpen ? 'lg:pointer-events-auto lg:opacity-100' : 'lg:pointer-events-none lg:opacity-0',
  );

  return (
    <div
      className={clsx(
        'min-h-[100dvh] bg-paper pl-0 transition-[padding] duration-300 ease-out',
        desktopOpen ? 'lg:pl-[15.75rem]' : 'lg:pl-[3.75rem]',
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--radius-control)] focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Mobile / iOS standalone top bar with safe-area top inset */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-rule bg-paper/95 px-3.5 pb-2.5 pt-[calc(0.625rem+var(--safe-area-top))] pl-[calc(0.875rem+var(--safe-area-left))] pr-[calc(0.875rem+var(--safe-area-right))] backdrop-blur-xl lg:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-rule bg-surface text-ink hover:bg-surface-2"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <Link href="/me" className="flex min-w-0 items-center gap-2" onClick={(e) => guardNavClick(e, '/me')}>
            <BrandMark />
            <span className="truncate text-base font-extrabold tracking-tight text-ink">Fit N Track</span>
          </Link>
        </div>
        <div className="flex items-center gap-1.5">
          <Link
            href="/me/notifications"
            aria-label="Notifications"
            onClick={(e) => guardNavClick(e, '/me/notifications')}
            className="relative inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface"
          >
            <ClientIcon name="notifications" />
            {notifCount > 0 ? (
              <span className="absolute right-1.5 top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-blue px-1 text-[0.62rem] font-extrabold text-white">
                {notifCount}
              </span>
            ) : null}
          </Link>
          <Link
            href="/me/profile"
            aria-label="Profile"
            onClick={(e) => guardNavClick(e, '/me/profile')}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] hover:bg-surface"
          >
            <Avatar name={me.data?.fullName ?? '·'} size={30} />
          </Link>
        </div>
      </header>

      {/* Mobile & tablet backdrop when sidebar is expanded */}
      <div
        className={clsx(
          'fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] transition-opacity duration-300 ease-out lg:hidden',
          mobileOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      {/* Slide-out drawer on mobile, collapsible sidebar on desktop */}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-50 overflow-y-auto overflow-x-hidden bg-ink px-2.5 pb-[calc(1.25rem+var(--safe-area-bottom))] pl-[calc(0.625rem+var(--safe-area-left))] pt-[calc(1.25rem+var(--safe-area-top))] transition-[transform,width] duration-300 ease-out lg:z-30 lg:translate-x-0 lg:px-2.5 lg:py-6',
          mobileOpen ? 'w-[16rem] translate-x-0 shadow-2xl lg:shadow-none' : 'w-[16rem] -translate-x-full',
          desktopOpen ? 'lg:w-[15.75rem]' : 'lg:w-[3.75rem]',
        )}
      >
        <nav aria-label="Client navigation" className="flex min-h-full flex-col text-neutral-200">
          <div className="relative mb-6 flex h-10 items-center overflow-hidden">
            <Link href="/me" className={clsx('flex items-center overflow-hidden pr-10', labelReveal)}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center">
                <BrandMark />
              </span>
              <span className="whitespace-nowrap text-[1.12rem] font-extrabold tracking-tight text-white">Fit N Track</span>
            </Link>
            <button
              type="button"
              onClick={handleToggle}
              aria-label="Toggle navigation"
              aria-expanded={mobileOpen || desktopOpen}
              className="absolute right-0 top-0 flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <span className={clsx(mobileOpen ? 'hidden' : 'flex', desktopOpen ? 'lg:hidden' : 'lg:flex', 'items-center justify-center')}>
                <BrandMark />
              </span>
              <svg
                className={clsx(mobileOpen ? 'block' : 'hidden', desktopOpen ? 'lg:block' : 'lg:hidden')}
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
          </div>

          <p className={clsx('mb-2 flex h-5 items-center px-3 text-[0.68rem] font-bold uppercase tracking-widest text-neutral-400', labelReveal)}>
            Training
          </p>

          <ul className="space-y-1">
            {visibleNav.map((n) => {
              const isCurrent = active(n.href, n.exact);
              const badge =
                n.href === '/me/messages' ? msgCount : n.href === '/me/notifications' ? notifCount : n.href === '/me/checkins' ? dueCount : 0;
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    title={n.label}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={(e) => guardNavClick(e, n.href)}
                    className={clsx(
                      'relative flex h-10 items-center overflow-hidden rounded-[var(--radius-control)] text-[0.9rem] font-semibold transition-colors',
                      isCurrent ? 'bg-blue text-white shadow-sm' : 'text-neutral-300 hover:bg-white/10 hover:text-white',
                    )}
                  >
                    <span className={clsx('flex h-10 w-10 shrink-0 items-center justify-center', isCurrent ? 'text-white' : 'text-neutral-400')}>
                      <ClientIcon name={n.icon} />
                    </span>
                    <span className={clsx('flex-1 truncate pr-3', labelReveal)}>{n.label}</span>
                    {badge > 0 ? (
                      <span
                        className={clsx(
                          'mr-2.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[0.72rem] font-extrabold transition-opacity duration-200',
                          mobileOpen ? 'opacity-100' : 'opacity-0',
                          desktopOpen ? 'lg:opacity-100' : 'lg:opacity-0',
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

          <div className="mt-auto space-y-1.5 border-t border-white/10 pt-4">
            {me.data?.impersonatedBy ? (
              <button
                type="button"
                disabled={exitingImpersonation}
                onClick={exitImpersonation}
                title="Back to Coach Portal"
                className="flex h-10 w-full items-center overflow-hidden rounded-[var(--radius-control)] border border-white/20 bg-white/10 text-xs font-semibold text-white transition-colors hover:bg-white/15 disabled:opacity-60"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="19" y1="12" x2="5" y2="12" />
                    <polyline points="12 19 5 12 12 5" />
                  </svg>
                </span>
                <span className={clsx('truncate pr-3', labelReveal)}>{exitingImpersonation ? 'Returning…' : 'Back to Coach Portal'}</span>
              </button>
            ) : me.data?.role === 'ADMIN' ? (
              <Link
                href="/today"
                title="Back to Coach Portal"
                className="flex h-10 w-full items-center overflow-hidden rounded-[var(--radius-control)] border border-white/20 bg-white/10 text-xs font-semibold text-white transition-colors hover:bg-white/15"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="19" y1="12" x2="5" y2="12" />
                    <polyline points="12 19 5 12 12 5" />
                  </svg>
                </span>
                <span className={clsx('truncate pr-3', labelReveal)}>Back to Coach Portal</span>
              </Link>
            ) : null}
            <Link
              href="/me/settings"
              title="Settings"
              aria-current={active('/me/settings') ? 'page' : undefined}
              onClick={(e) => guardNavClick(e, '/me/settings')}
              className={clsx(
                'flex h-10 items-center overflow-hidden rounded-[var(--radius-control)] text-[0.9rem] font-semibold transition-colors',
                active('/me/settings') ? 'bg-blue text-white' : 'text-neutral-300 hover:bg-white/10 hover:text-white',
              )}
            >
              <span className={clsx('flex h-10 w-10 shrink-0 items-center justify-center', active('/me/settings') ? 'text-white' : 'text-neutral-400')}>
                <ClientIcon name="settings" />
              </span>
              <span className={clsx('pr-3', labelReveal)}>Settings</span>
            </Link>
            <Link
              href="/me/profile"
              title="Profile"
              aria-current={active('/me/profile') ? 'page' : undefined}
              onClick={(e) => guardNavClick(e, '/me/profile')}
              className={clsx(
                'flex h-12 items-center overflow-hidden rounded-[var(--radius-control)] transition-colors',
                active('/me/profile')
                  ? 'bg-blue text-white shadow-sm'
                  : 'bg-white/5 hover:bg-white/10',
              )}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center">
                <Avatar name={me.data?.fullName ?? '·'} size={30} />
              </div>
              <div className={clsx('min-w-0 flex-1 pr-2.5', labelReveal)}>
                <p className="truncate text-sm font-semibold text-white">{me.data?.fullName ?? 'Athlete'}</p>
                <p className={clsx('truncate text-[0.72rem] font-medium', active('/me/profile') ? 'text-white/80' : 'text-neutral-400')}>
                  {me.data?.username ? `@${me.data.username}` : 'Profile'}
                </p>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => setConfirmSignOut(true)}
              title="Sign out"
              aria-label="Sign out"
              className="flex h-10 w-full items-center overflow-hidden rounded-[var(--radius-control)] border border-white/15 bg-white/5 text-xs font-semibold text-neutral-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center text-neutral-300">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </span>
              <span className={clsx('pr-3', labelReveal)}>Sign out</span>
            </button>
          </div>
        </nav>
      </aside>

      <main id="main-content" tabIndex={-1} className="min-w-0 px-3.5 pt-4 pb-[calc(5.75rem+var(--safe-area-bottom))] pl-[calc(0.875rem+var(--safe-area-left))] pr-[calc(0.875rem+var(--safe-area-right))] outline-none sm:px-8 sm:pt-7 lg:px-10 lg:py-9">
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

          {needsScreeningGate && (screeningChecking || (!screeningCleared && path !== '/me/health-check')) ? (
            <div className="mx-auto max-w-xl py-12 text-center text-sm font-medium text-ink-2">
              Checking your Health &amp; Fitness Check status…
            </div>
          ) : (
            children
          )}
        </div>
      </main>

      {/* Mobile / iOS Bottom Tab Navigation */}
      <nav
        aria-label="Mobile tabs"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-rule-strong bg-surface/95 pb-[var(--safe-area-bottom)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] backdrop-blur-xl lg:hidden"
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
                  onClick={(e) => guardNavClick(e, n.href)}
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

      <ConfirmSheet
        open={confirmSignOut}
        onClose={() => {
          if (!signingOut) setConfirmSignOut(false);
        }}
        title="Sign out?"
        body="You'll need to sign in again to access your training."
        confirmLabel="Sign out"
        danger
        busy={signingOut}
        onConfirm={signOut}
      />

      <ConfirmSheet
        open={Boolean(pendingNavHref)}
        onClose={() => setPendingNavHref(null)}
        title="Leave active workout?"
        body="You have a workout in progress. Your logged sets are saved, and you can resume anytime from Workouts. Are you sure you want to switch tabs?"
        confirmLabel="Leave workout"
        onConfirm={() => {
          const dest = pendingNavHref;
          setPendingNavHref(null);
          if (dest) router.push(dest);
        }}
      />
    </div>
  );
}
