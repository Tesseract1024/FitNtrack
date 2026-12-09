'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BrandMark } from '@/components/brand-mark';
import { PwaUpdateBanner } from '@/components/pwa-install';
import { Avatar, ConfirmSheet } from '@/components/ui';
import { useMe } from '@/lib/hooks';
import { get } from '@/lib/api';
import { applyThemePreferences, readCachedThemePreferences, type UserSettings } from '@/lib/preferences';
import { clearAppCaches } from '@/lib/pwa';

function NavIcon({ name }: { name: string }) {
  const props = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (name) {
    case 'today':
      return <svg {...props}><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>;
    case 'tracker':
      return <svg {...props}><path d="M3 3v18h18" /><path d="M7 15l4-4 4 3 5-7" /></svg>;
    case 'clients':
      return <svg {...props}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
    case 'messages':
      return <svg {...props}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>;
    case 'checkins':
      return <svg {...props}><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>;
    case 'programs':
      return <svg {...props}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4" /><path d="M8 2v4" /><path d="M3 10h18" /></svg>;
    case 'exercises':
      return <svg {...props}><path d="M6.5 6.5h11" /><path d="M6.5 17.5h11" /><path d="M6 20V4" /><path d="M18 20V4" /><path d="M3 15V9" /><path d="M21 15V9" /></svg>;
    case 'notifications':
      return <svg {...props}><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>;
    case 'more':
      return <svg {...props}><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="5" cy="12" r="1" /></svg>;
    default:
      return <svg {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>;
  }
}

const NAV = [
  { href: '/today', label: 'Today', icon: 'today' },
  { href: '/tracker', label: 'Tracker', icon: 'tracker' },
  { href: '/clients', label: 'Clients', icon: 'clients' },
  { href: '/messages', label: 'Messages', icon: 'messages' },
  { href: '/notifications', label: 'Notifications', icon: 'notifications' },
  { href: '/checkins', label: 'Check-ins', icon: 'checkins' },
  { href: '/programs', label: 'Programs', icon: 'programs' },
  { href: '/exercises', label: 'Exercises', icon: 'exercises' },
];

const COACH_BOTTOM_NAV = [
  { href: '/today', label: 'Today', icon: 'today' },
  { href: '/clients', label: 'Clients', icon: 'clients' },
  { href: '/programs', label: 'Programs', icon: 'programs' },
  { href: '/messages', label: 'Messages', icon: 'messages' },
];

export default function AppLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const unread = useQuery({
    queryKey: ['messages-unread'],
    queryFn: () => get<{ count: number }>('admin/messages/unread-count'),
    enabled: me.data?.role === 'ADMIN',
    refetchInterval: 30_000,
  });
  const unreadNotifs = useQuery({
    queryKey: ['coach-notifications-unread'],
    queryFn: () => get<{ count: number }>('me/notifications/unread-count'),
    enabled: me.data?.role === 'ADMIN',
    refetchInterval: 30_000,
  });
  const unreadCount = unread.data?.count ?? 0;
  const unreadNotifCount = unreadNotifs.data?.count ?? 0;

  const settings = useQuery({
    queryKey: ['my-settings'],
    queryFn: () => get<UserSettings>('me/settings'),
    enabled: me.data?.role === 'ADMIN',
  });

  useEffect(() => {
    const cached = readCachedThemePreferences();
    if (cached) applyThemePreferences(cached);
  }, []);

  useEffect(() => {
    if (!settings.data) return;
    applyThemePreferences({
      theme: settings.data.theme,
      compactMode: settings.data.compactMode,
    });
  }, [settings.data]);

  useEffect(() => setMobileOpen(false), [path]);
  useEffect(() => {
    if (me.data?.role === 'CLIENT') router.replace('/me');
  }, [me.data?.role, router]);

  async function signOut() {
    setSigningOut(true);
    await fetch('/api/auth/logout', { method: 'POST' });
    await clearAppCaches();
    qc.clear();
    router.replace('/login');
  }

  const active = (href: string) => (path === href || path.startsWith(href + '/'));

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
          <Link href="/today" className="flex min-w-0 items-center gap-2">
            <BrandMark />
            <span className="truncate text-base font-extrabold tracking-tight text-ink">Fit N Track</span>
          </Link>
        </div>
        <div className="flex items-center gap-1">
          <Link href="/messages" aria-label="Messages" className="relative inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface">
            <NavIcon name="messages" />
            {unreadCount > 0 ? (
              <span className="absolute right-1.5 top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-blue px-1 text-[0.62rem] font-extrabold text-white">
                {unreadCount}
              </span>
            ) : null}
          </Link>
          <Link href="/notifications" aria-label="Notifications" className="relative inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface">
            <NavIcon name="notifications" />
            {unreadNotifCount > 0 ? (
              <span className="absolute right-1.5 top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-blue px-1 text-[0.62rem] font-extrabold text-white">
                {unreadNotifCount}
              </span>
            ) : null}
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
          'fixed inset-y-0 left-0 z-50 overflow-y-auto overflow-x-hidden bg-[#111214] px-2.5 pb-[calc(1.25rem+var(--safe-area-bottom))] pl-[calc(0.625rem+var(--safe-area-left))] pt-[calc(1.25rem+var(--safe-area-top))] transition-[transform,width] duration-300 ease-out lg:z-30 lg:translate-x-0 lg:px-2.5 lg:py-6',
          mobileOpen ? 'w-[16rem] translate-x-0 shadow-2xl lg:shadow-none' : 'w-[16rem] -translate-x-full',
          desktopOpen ? 'lg:w-[15.75rem]' : 'lg:w-[3.75rem]',
        )}
      >
        <nav aria-label="Main" className="flex min-h-full flex-col text-neutral-200">
          <div className="relative mb-6 flex h-10 items-center overflow-hidden">
            <Link href="/" className={clsx('flex items-center overflow-hidden pr-10', labelReveal)}>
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
            Coaching
          </p>

          <ul className="space-y-1">
            {NAV.map((n) => {
              const isCurrent = active(n.href);
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    title={n.label}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={(e) => {
                      if (n.href === '/programs' && path !== '/programs' && typeof window !== 'undefined') {
                        try {
                          if (window.localStorage.getItem('fitntrack:program-draft:new')) {
                            e.preventDefault();
                            router.push('/programs/new');
                          }
                        } catch {
                          // Ignore storage access errors.
                        }
                      }
                    }}
                    className={clsx(
                      'relative flex h-10 items-center overflow-hidden rounded-[var(--radius-control)] text-[0.9rem] font-semibold transition-colors',
                      isCurrent
                        ? 'bg-blue text-white shadow-sm'
                        : 'text-neutral-300 hover:bg-white/10 hover:text-white',
                    )}
                  >
                    <span className={clsx('flex h-10 w-10 shrink-0 items-center justify-center', isCurrent ? 'text-white' : 'text-neutral-400')}>
                      <NavIcon name={n.icon} />
                    </span>
                    <span className={clsx('flex-1 truncate pr-3', labelReveal)}>{n.label}</span>
                    {n.href === '/messages' && unreadCount > 0 ? (
                      <span
                        className={clsx(
                          'mr-2.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[0.72rem] font-extrabold transition-opacity duration-200',
                          mobileOpen ? 'opacity-100' : 'opacity-0',
                          desktopOpen ? 'lg:opacity-100' : 'lg:opacity-0',
                          isCurrent ? 'bg-white text-blue-deep' : 'bg-blue text-white',
                        )}
                        aria-label={`${unreadCount} unread`}
                      >
                        {unreadCount}
                      </span>
                    ) : null}
                    {n.href === '/notifications' && unreadNotifCount > 0 ? (
                      <span
                        className={clsx(
                          'mr-2.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[0.72rem] font-extrabold transition-opacity duration-200',
                          mobileOpen ? 'opacity-100' : 'opacity-0',
                          desktopOpen ? 'lg:opacity-100' : 'lg:opacity-0',
                          isCurrent ? 'bg-white text-blue-deep' : 'bg-blue text-white',
                        )}
                        aria-label={`${unreadNotifCount} unread notifications`}
                      >
                        {unreadNotifCount}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="mt-auto space-y-1.5 border-t border-white/10 pt-4">
            <Link
              href="/settings"
              title="Settings"
              aria-current={active('/settings') ? 'page' : undefined}
              className={clsx(
                'flex h-10 items-center overflow-hidden rounded-[var(--radius-control)] text-[0.9rem] font-semibold transition-colors',
                active('/settings') ? 'bg-blue text-white' : 'text-neutral-300 hover:bg-white/10 hover:text-white',
              )}
            >
              <span className={clsx('flex h-10 w-10 shrink-0 items-center justify-center', active('/settings') ? 'text-white' : 'text-neutral-400')}>
                <NavIcon name="settings" />
              </span>
              <span className={clsx('pr-3', labelReveal)}>Settings</span>
            </Link>
            <Link
              href="/profile"
              title="Profile"
              aria-current={active('/profile') ? 'page' : undefined}
              className={clsx(
                'flex h-12 items-center overflow-hidden rounded-[var(--radius-control)] transition-colors',
                active('/profile')
                  ? 'bg-blue text-white shadow-sm'
                  : 'bg-white/5 hover:bg-white/10',
              )}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center">
                <Avatar name={me.data?.fullName ?? '·'} size={30} />
              </div>
              <div className={clsx('min-w-0 flex-1 pr-2.5', labelReveal)}>
                <p className="truncate text-sm font-semibold text-white">{me.data?.fullName ?? 'Coach'}</p>
                <p className={clsx('truncate text-[0.72rem] font-medium', active('/profile') ? 'text-white/80' : 'text-neutral-400')}>
                  Profile &amp; account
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
          <PwaUpdateBanner isWorkoutActive={false} />
          {children}
        </div>
      </main>

      {/* Mobile / iOS Bottom Tab Navigation for Coach/Admin */}
      <nav
        aria-label="Mobile tabs"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-rule-strong bg-surface/95 pb-[var(--safe-area-bottom)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] backdrop-blur-xl lg:hidden"
      >
        <ul className="grid grid-cols-5">
          {COACH_BOTTOM_NAV.map((n) => {
            const isCurrent = active(n.href);
            const badge = n.href === '/messages' ? unreadCount : 0;
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={isCurrent ? 'page' : undefined}
                  onClick={(e) => {
                    if (n.href === '/programs' && path !== '/programs' && typeof window !== 'undefined') {
                      try {
                        if (window.localStorage.getItem('fitntrack:program-draft:new')) {
                          e.preventDefault();
                          router.push('/programs/new');
                        }
                      } catch {
                        // Ignore storage access errors.
                      }
                    }
                  }}
                  className={clsx(
                    'relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[0.68rem] font-bold',
                    isCurrent ? 'text-blue' : 'text-ink-2',
                  )}
                >
                  {isCurrent ? <span aria-hidden className="absolute top-0 h-[2.5px] w-8 rounded-b-full bg-blue" /> : null}
                  <span className="relative">
                    <NavIcon name={n.icon} />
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
          <li>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="More navigation options"
              aria-expanded={mobileOpen}
              className={clsx(
                'relative flex min-h-[54px] w-full flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[0.68rem] font-bold',
                mobileOpen || !COACH_BOTTOM_NAV.some((n) => active(n.href)) ? 'text-blue' : 'text-ink-2',
              )}
            >
              {mobileOpen || !COACH_BOTTOM_NAV.some((n) => active(n.href)) ? (
                <span aria-hidden className="absolute top-0 h-[2.5px] w-8 rounded-b-full bg-blue" />
              ) : null}
              <span className="relative">
                <NavIcon name="more" />
                {unreadNotifCount > 0 ? (
                  <span className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-blue px-1 text-[0.62rem] font-extrabold text-white">
                    {unreadNotifCount}
                  </span>
                ) : null}
              </span>
              <span className="truncate">More</span>
            </button>
          </li>
        </ul>
      </nav>

      <ConfirmSheet
        open={confirmSignOut}
        onClose={() => {
          if (!signingOut) setConfirmSignOut(false);
        }}
        title="Sign out?"
        body="You'll need to sign in again to access your coaching console."
        confirmLabel="Sign out"
        danger
        busy={signingOut}
        onConfirm={signOut}
      />
    </div>
  );
}
