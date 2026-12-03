'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { BrandMark } from '@/components/brand-mark';
import { Field } from '@/components/ui';
import { clearAppCaches } from '@/lib/pwa';

function LoginForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier, password }) });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.message ?? 'Could not sign in. Try again.');
        return;
      }
      const role = json?.data?.role as 'ADMIN' | 'CLIENT' | undefined;
      const next = params.get('next');
      const fallback = role === 'CLIENT' ? '/me' : '/today';
      const safeNext =
        next &&
        next.startsWith('/') &&
        !next.startsWith('//') &&
        (role === 'CLIENT' ? next.startsWith('/me') : !next.startsWith('/me'))
          ? next
          : fallback;
      // Always clear any previous account's in-memory queries and SW runtime cache before navigating.
      qc.clear();
      await clearAppCaches();
      router.replace(safeNext);
      router.refresh();
    } catch {
      setError('Cannot reach the server. Check your connection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {params.get('expired') ? <p className="rounded-[var(--radius-control)] bg-yellow-tint px-3 py-2 text-sm">Your session ended. Sign in to continue.</p> : null}
      <Field label="Username, email or mobile number">
        <input className="input" autoComplete="username" autoFocus value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
      </Field>
      <Field label="Password">
        <span className="relative block">
          <input
            className="input pr-[4.5rem]"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button
            type="button"
            className="btn btn-text absolute right-1 top-1/2 -translate-y-1/2 text-[0.85rem]"
            onClick={() => setShowPassword((v) => !v)}
            aria-pressed={showPassword}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </span>
      </Field>
      {error ? <p role="alert" className="text-sm text-red">{error}</p> : null}
      <button className="btn btn-primary w-full" disabled={busy || !identifier || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="grid min-h-[100dvh] bg-paper pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden overflow-hidden bg-[#121317] p-12 text-white lg:flex lg:flex-col lg:justify-between xl:p-16">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <img
            src="/icons/hero-athlete.jpg"
            alt=""
            className="h-full w-full object-cover object-center opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#121317] via-[#121317]/45 to-[#121317]/75" />
        </div>

        <div className="relative flex items-center">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark dark />
            <span className="text-xl font-extrabold tracking-tight text-white">Fit N Track</span>
          </Link>
        </div>

        <div className="relative max-w-md">
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#ff6b3d]">
            Coach &amp; Client Portal
          </p>
          <h2 className="font-display mt-3 text-4xl font-black uppercase leading-[0.98] tracking-tight text-white xl:text-5xl">
            Train Smarter.
            <span className="block text-[#ff5a26]">Track Everything.</span>
          </h2>
        </div>
      </section>

      <section className="flex items-center justify-center bg-surface px-6 py-12 sm:px-10">
        <div className="w-full max-w-sm">
          <Link href="/" className="btn btn-text mb-6 -ml-1 text-sm text-ink-2">← Back to home</Link>
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <BrandMark />
            <span className="text-xl font-extrabold tracking-tight text-ink">Fit N Track</span>
          </div>
          <h1 className="page-title mb-1.5">Sign in</h1>
          <p className="muted mb-7 text-sm">Enter your coach or client account ID and password.</p>
          <Suspense><LoginForm /></Suspense>
        </div>
      </section>
    </div>
  );
}
