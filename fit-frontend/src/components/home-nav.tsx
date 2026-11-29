'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BrandMark } from '@/components/brand-mark';

interface HomeNavProps {
  isSignedIn: boolean;
  role: 'ADMIN' | 'CLIENT' | null;
  homeDest: string;
  homeLabel: string;
}

export function HomeNav({ isSignedIn, role, homeDest, homeLabel }: HomeNavProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const links = [
    { href: '#studio', label: 'Studio' },
    { href: '#bento', label: 'Capabilities' },
    { href: '#portals', label: 'Portals' },
    { href: '#modules', label: 'Directory' },
  ];

  return (
    <div className="sticky top-0 z-50 px-4 pt-3 sm:px-6">
      <header
        className={clsx(
          'mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 rounded-full border px-4 transition-[background-color,border-color,box-shadow] duration-200 sm:px-5',
          scrolled
            ? 'border-rule-strong bg-white/92 shadow-[0_12px_36px_-14px_rgba(17,18,20,0.18)] backdrop-blur-xl'
            : 'border-rule bg-white/75 shadow-[0_6px_24px_-14px_rgba(17,18,20,0.1)] backdrop-blur-md',
        )}
      >
        {/* Brand */}
        <div className="flex items-center gap-3.5">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-[1.05rem] font-extrabold tracking-tight text-ink">
              Fit N Track
            </span>
          </Link>
        </div>

        {/* Center Anchor Navigation */}
        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {links.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-full px-3.5 py-1.5 text-[0.83rem] font-semibold text-ink-2 hover:bg-paper hover:text-ink"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          {isSignedIn ? (
            <span className="hidden rounded-full bg-blue-tint px-2.5 py-1 text-[0.72rem] font-bold text-blue-deep sm:inline-flex">
              {role === 'CLIENT' ? 'Client Session' : 'Coach Session'}
            </span>
          ) : (
            <Link
              href="/login"
              className="hidden rounded-full px-3.5 py-1.5 text-[0.83rem] font-semibold text-ink-2 hover:bg-paper hover:text-ink sm:inline-flex"
            >
              Sign in
            </Link>
          )}

          <Link
            href={homeDest}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-[0.8rem] font-bold text-white hover:bg-blue"
          >
            <span>{homeLabel}</span>
            <span aria-hidden>→</span>
          </Link>

          <button
            type="button"
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((o) => !o)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-rule bg-paper text-ink md:hidden"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              {mobileOpen ? (
                <>
                  <path d="M18 6L6 18" />
                  <path d="M6 6l12 12" />
                </>
              ) : (
                <>
                  <path d="M4 8h16" />
                  <path d="M4 16h16" />
                </>
              )}
            </svg>
          </button>
        </div>
      </header>

      {/* Compact Mobile Drawer */}
      {mobileOpen ? (
        <div className="mx-auto mt-2 max-w-6xl rounded-2xl border border-rule-strong bg-white p-3 shadow-xl md:hidden">
          <nav className="flex flex-col gap-1 text-sm font-semibold text-ink">
            {links.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-xl px-3 py-2 hover:bg-paper"
              >
                {item.label}
              </a>
            ))}
            <Link
              href={homeDest}
              onClick={() => setMobileOpen(false)}
              className="btn btn-primary mt-2 w-full rounded-xl"
            >
              {isSignedIn ? `${homeLabel} →` : 'Sign in (Coach or Client) →'}
            </Link>
          </nav>
        </div>
      ) : null}
    </div>
  );
}
