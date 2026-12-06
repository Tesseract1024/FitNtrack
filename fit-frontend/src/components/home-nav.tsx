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
    { href: '#studio', label: 'Start', accent: true },
    { href: '#workflow', label: 'Training' },
    { href: '#bento', label: 'Capabilities' },
    { href: '#portals', label: 'Portals' },
    { href: '#modules', label: 'Directory' },
  ];

  return (
    <div
      className={clsx(
        'sticky top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-200',
        scrolled
          ? 'border-b border-white/10 bg-[#121317]/90 backdrop-blur-xl'
          : 'border-b border-transparent bg-transparent',
      )}
    >
      <header className="mx-auto flex h-16 w-full max-w-[90rem] items-center justify-between gap-3 px-4 sm:h-18 sm:gap-4 sm:px-8 lg:px-14">
        {/* Brand */}
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <BrandMark dark />
          <span className="text-[1rem] font-extrabold tracking-tight text-white sm:text-[1.05rem]">
            Fit N Track
          </span>
        </Link>

        {/* Center / Right Uppercase Navigation */}
        <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
          {links.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className={clsx(
                'text-[0.73rem] font-bold uppercase tracking-[0.14em] transition-colors',
                item.accent ? 'text-[#ff6b3d] hover:text-white' : 'text-neutral-300 hover:text-white',
              )}
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Right Action (Single Sign In / Portal CTA) */}
        <div className="flex items-center gap-2.5">
          {isSignedIn ? (
            <span className="hidden rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[0.7rem] font-bold uppercase tracking-wider text-emerald-300 sm:inline-flex">
              {role === 'CLIENT' ? 'Client' : 'Coach'}
            </span>
          ) : null}

          <Link
            href={homeDest}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md bg-blue px-3 text-[0.68rem] font-extrabold uppercase tracking-wider text-white transition-colors hover:bg-blue-deep sm:px-4 sm:text-[0.73rem]"
          >
            <span>{homeLabel}</span>
            <span aria-hidden>→</span>
          </Link>

          <button
            type="button"
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((o) => !o)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-white/5 text-white md:hidden"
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
        <div className="mx-4 mb-3 rounded-xl border border-white/10 bg-[#1a1c22] p-3 shadow-2xl md:hidden">
          <nav className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-neutral-200">
            {links.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 hover:bg-white/5 hover:text-white"
              >
                {item.label}
              </a>
            ))}
            <Link
              href={homeDest}
              onClick={() => setMobileOpen(false)}
              className="mt-2 inline-flex h-10 w-full items-center justify-center rounded-md bg-blue text-xs font-extrabold uppercase tracking-wider text-white hover:bg-blue-deep"
            >
              {isSignedIn ? `${homeLabel} →` : 'Sign In →'}
            </Link>
          </nav>
        </div>
      ) : null}
    </div>
  );
}
