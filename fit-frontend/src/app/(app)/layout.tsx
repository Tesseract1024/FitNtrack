'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BrandMark } from '@/components/brand-mark';
import { PwaUpdateBanner } from '@/components/pwa-install';
import { Avatar } from '@/components/ui';
import { useMe } from '@/lib/hooks';
import { get } from '@/lib/api';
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

export default function AppLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const [open, setOpen] = useState(false);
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

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (me.data?.role === 'CLIENT') router.replace('/me');
  }, [me.data?.role, router]);

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    await clearAppCaches();
    qc.clear();
    router.replace('/login');
  }

  const active = (href: string) => (path === href || path.startsWith(href + '/'));

  const rail = (
    <nav aria-label="Main" className="flex h-full flex-col text-neutral-200">
      <div className="mb-8 flex items-center justify-between px-2">
        <Link href="/" className="flex items-center gap-2.5">
          <BrandMark />
          <span className="text-[1.12rem] font-extrabold tracking-tight text-white">Fit N Track</span>
        </Link>
      </div>

      <p className="mb-2 px-3 text-[0.68rem] font-bold uppercase tracking-widest text-neutral-400">Coaching</p>
      <ul className="space-y-1">
        {NAV.map((n) => {
          const isCurrent = active(n.href);
          return (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={isCurrent ? 'page' : undefined}
                className={clsx(
                  'relative flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-[0.9rem] font-semibold',
                  isCurrent
                    ? 'bg-blue text-white shadow-sm'
                    : 'text-neutral-300 hover:bg-white/10 hover:text-white',
                )}
              >
                <span className={clsx(isCurrent ? 'text-white' : 'text-neutral-400')}>
                  <NavIcon name={n.icon} />
                </span>
                <span className="flex-1">{n.label}</span>
                {n.href === '/messages' && unreadCount > 0 ? (
                  <span
                    className={clsx(
                      'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[0.72rem] font-extrabold',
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
                      'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[0.72rem] font-extrabold',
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

      <div className="mt-auto space-y-2 border-t border-white/10 pt-4">
        <Link
          href="/me"
          className="flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-[0.86rem] font-semibold text-neutral-300 hover:bg-white/10 hover:text-white"
        >
          <span className="text-neutral-400">
            <NavIcon name="exercises" />
          </span>
          My Training
        </Link>
        <Link
          href="/settings"
          aria-current={active('/settings') ? 'page' : undefined}
          className={clsx(
            'flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-[0.9rem] font-semibold',
            active('/settings') ? 'bg-blue text-white' : 'text-neutral-300 hover:bg-white/10 hover:text-white',
          )}
        >
          <span className={clsx(active('/settings') ? 'text-white' : 'text-neutral-400')}>
            <NavIcon name="settings" />
          </span>
          Account
        </Link>
        <div className="flex items-center gap-2.5 rounded-[var(--radius-control)] bg-white/5 px-3 py-2.5">
          <Avatar name={me.data?.fullName ?? '·'} size={30} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{me.data?.fullName ?? 'Coach'}</p>
            <p className="truncate text-[0.72rem] font-medium text-neutral-400">Admin Console</p>
          </div>
        </div>
        <button onClick={signOut} className="w-full rounded-[var(--radius-control)] border border-white/15 bg-white/5 py-2 text-xs font-semibold text-neutral-200 hover:bg-white/10 hover:text-white">
          Sign out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-paper lg:pl-[15.75rem]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--radius-control)] focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <aside className="hidden bg-ink px-4 py-6 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-[15.75rem] lg:overflow-y-auto">{rail}</aside>

      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-white/10 bg-ink px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <BrandMark />
          <span className="text-lg font-extrabold tracking-tight text-white">Fit N Track</span>
        </Link>
        <button type="button" className="min-h-[40px] rounded-[var(--radius-control)] border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'Close' : 'Menu'}
        </button>
      </div>
      {open ? <div className="border-b border-white/10 bg-ink px-4 py-4 lg:hidden">{rail}</div> : null}

      <main id="main-content" tabIndex={-1} className="min-w-0 px-5 pt-7 pb-[max(2rem,env(safe-area-inset-bottom))] outline-none sm:px-8 lg:px-10 lg:py-9">
        <div className="mx-auto max-w-[76rem]">
          <PwaUpdateBanner isWorkoutActive={false} />
          {children}
        </div>
      </main>
    </div>
  );
}
