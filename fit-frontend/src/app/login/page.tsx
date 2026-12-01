'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { BrandMark } from '@/components/brand-mark';
import { Field } from '@/components/ui';
import { errorText, post } from '@/lib/api';
import { clearAppCaches } from '@/lib/pwa';

function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('auth/password/forgot', { email: email.trim().toLowerCase() });
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <p className="rounded-[var(--radius-control)] bg-mint-tint px-3.5 py-2.5 text-sm text-ink">
          If an account exists for <span className="font-medium">{email.trim().toLowerCase()}</span>, a password reset link has been sent.
        </p>
        <div className="flex flex-col gap-2">
          <Link href="/reset-password" className="btn btn-primary w-full text-center">
            I have a reset token
          </Link>
          <button type="button" className="btn btn-text w-full" onClick={onBack}>
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="text-sm text-muted">
        Enter your account email and we will send you a password reset link.
      </p>
      <Field label="Email">
        <input
          className="input"
          type="email"
          autoComplete="email"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </Field>
      {error ? <p role="alert" className="text-sm text-red">{error}</p> : null}
      <button className="btn btn-primary w-full" disabled={busy || !email.trim()}>
        {busy ? 'Sending…' : 'Send reset link'}
      </button>
      <div className="flex items-center justify-between pt-1 text-sm">
        <button type="button" className="btn btn-text px-0" onClick={onBack}>
          Back to sign in
        </button>
        <Link href="/reset-password" className="btn btn-text px-0">
          Have a token?
        </Link>
      </div>
    </form>
  );
}

function LoginForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (mode === 'forgot') {
    return <ForgotPasswordForm onBack={() => setMode('login')} />;
  }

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
      <div className="flex justify-end">
        <button type="button" className="btn btn-text px-0 text-sm" onClick={() => { setError(null); setMode('forgot'); }}>
          Forgot password?
        </button>
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="grid min-h-[100dvh] bg-paper pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-between xl:p-16">
        <div
          aria-hidden
          className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#d64014]/25 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-[#0f766e]/25 blur-3xl"
        />

        <div className="relative flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-xl font-extrabold tracking-tight text-white">Fit N Track</span>
          </Link>
          <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-neutral-300">
            Web + Mobile Sync
          </span>
        </div>

        <div className="relative max-w-lg">
          <h2 className="font-display text-[2.85rem] leading-[1.04] text-white">
            One login for coaching operations and daily training.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-neutral-300">
            Coaches manage rosters, snapshot programs, and monthly check-ins. Clients log sets, track daily habits, and message their coach from anywhere.
          </p>

          <div className="mt-8 rounded-2xl border border-white/12 bg-white/[0.04] p-5 backdrop-blur-sm">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 text-xs">
              <span className="font-bold uppercase tracking-wider text-[#ff9d7e]">Role-Aware Access</span>
              <span className="text-neutral-400">Private &amp; Encrypted</span>
            </div>
            <div className="mt-3.5 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                <p className="font-bold text-white">Coach Console</p>
                <p className="mt-1 text-neutral-300">Roster pulse, plan diffs &amp; monthly reviews</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                <p className="font-bold text-emerald-300">Client Hub</p>
                <p className="mt-1 text-neutral-300">Workout player, daily log &amp; coach chat</p>
              </div>
            </div>
          </div>
        </div>

        <p className="relative text-xs font-semibold tracking-wide text-neutral-400">
          Sign in with your custom username, email, or 10-digit mobile number.
        </p>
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
