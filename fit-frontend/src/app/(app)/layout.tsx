'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Avatar } from '@/components/ui';
import { useMe } from '@/lib/hooks';
import { get } from '@/lib/api';

const NAV = [
  { href: '/', label: 'Today' },
  { href: '/tracker', label: 'Tracker' },
  { href: '/clients', label: 'Clients' },
  { href: '/messages', label: 'Messages' },
  { href: '/checkins', label: 'Check-ins' },
  { href: '/programs', label: 'Programs' },
  { href: '/exercises', label: 'Exercises' },
];

function Mark() {
  // Two plates on a bar: the only decoration in the product.
  return (
    <svg width="26" height="20" viewBox="0 0 26 20" aria-hidden>
      <rect x="0" y="5" width="5" height="10" rx="1.5" fill="var(--color-red)" />
      <rect x="6" y="2" width="5" height="16" rx="1.5" fill="var(--color-blue)" />
      <rect x="11" y="9" width="5" height="2" fill="var(--color-ink)" />
      <rect x="15" y="2" width="5" height="16" rx="1.5" fill="var(--color-blue)" />
      <rect x="21" y="5" width="5" height="10" rx="1.5" fill="var(--color-red)" />
    </svg>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const [open, setOpen] = useState(false);
  const unread = useQuery({ queryKey: ['messages-unread'], queryFn: () => get<{ count: number }>('admin/messages/unread-count'), refetchInterval: 30_000 });
  const unreadCount = unread.data?.count ?? 0;

  useEffect(() => setOpen(false), [path]);

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    qc.clear();
    router.replace('/login');
  }

  const active = (href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));

  const rail = (
    <nav aria-label="Main" className="flex h-full flex-col">
      <Link href="/" className="mb-9 flex items-center gap-2.5 px-3">
        <Mark />
        <span className="text-[1.3rem] font-bold leading-none" style={{ fontStretch: '75%' }}>Fit N Track</span>
      </Link>
      <ul className="space-y-0.5">
        {NAV.map((n) => (
          <li key={n.href}>
            <Link
              href={n.href}
              aria-current={active(n.href) ? 'page' : undefined}
              className={clsx(
                'relative block rounded-[var(--radius-control)] px-3 py-2 font-semibold',
                active(n.href) ? 'bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-rule)]' : 'text-ink-2 hover:text-ink',
              )}
            >
              {active(n.href) ? <span className="plate plate-blue absolute -left-3 top-1/2 -translate-y-1/2" /> : null}
              {n.label}
              {n.href === '/messages' && unreadCount > 0 ? (
                <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue px-1.5 align-middle text-[0.72rem] font-bold text-white" aria-label={`${unreadCount} unread`}>
                  {unreadCount}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-auto space-y-1 border-t border-rule pt-4">
        <Link href="/settings" className={clsx('block rounded-[var(--radius-control)] px-3 py-2 font-semibold', active('/settings') ? 'text-ink' : 'text-ink-2 hover:text-ink')}>
          Account
        </Link>
        <div className="flex items-center gap-2.5 px-3 py-2">
          <Avatar name={me.data?.fullName ?? '·'} size={28} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{me.data?.fullName ?? ' '}</p>
          </div>
        </div>
        <button onClick={signOut} className="btn btn-text w-full justify-start px-3 text-ink-2">Sign out</button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-screen border-r border-rule px-5 py-7 lg:block">{rail}</aside>

      <div className="flex items-center justify-between border-b border-rule bg-paper px-4 py-3 lg:hidden">
        <Link href="/" className="flex items-center gap-2"><Mark /><span className="text-lg font-bold" style={{ fontStretch: '75%' }}>Fit N Track</span></Link>
        <button className="btn btn-quiet btn-sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>Menu</button>
      </div>
      {open ? <div className="border-b border-rule bg-paper px-5 py-5 lg:hidden">{rail}</div> : null}

      <main className="min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-10">
        <div className="mx-auto max-w-[72rem]">{children}</div>
      </main>
    </div>
  );
}
