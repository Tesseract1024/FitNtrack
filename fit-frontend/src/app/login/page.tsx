'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState, type FormEvent } from 'react';
import { BrandMark } from '@/components/brand-mark';
import { Field } from '@/components/ui';
import { errorText, post } from '@/lib/api';
import { clearAppCaches } from '@/lib/pwa';

function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const resolvedEmail = (emailRef.current?.value ?? email).trim().toLowerCase();
    if (!resolvedEmail) {
      setError('Please enter your account email.');
      return;
    }
    setEmail(resolvedEmail);
    setBusy(true);
    setError(null);
    try {
      await post('auth/password/forgot', { email: resolvedEmail });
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
          ref={emailRef}
          name="email"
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
      <button className="btn btn-primary w-full" disabled={busy}>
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
  const identifierRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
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
    const resolvedIdentifier = (identifierRef.current?.value ?? identifier).trim();
    const resolvedPassword = passwordRef.current?.value ?? password;
    if (!resolvedIdentifier || !resolvedPassword) {
      setError('Please enter your account ID and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ identifier: resolvedIdentifier, password: resolvedPassword }),
      });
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
        <input ref={identifierRef} name="identifier" className="input" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
      </Field>
      <Field label="Password">
        <div className="relative w-full" style={{ position: 'relative' }}>
          <input
            ref={passwordRef}
            name="password"
            className="input pr-11"
            style={{ paddingRight: '2.75rem' }}
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-pressed={showPassword}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            title={showPassword ? 'Hide password' : 'Show password'}
            style={{ position: 'absolute', right: '0.5rem', top: '50%', transform: 'translateY(-50%)' }}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
              showPassword
                ? 'bg-blue-tint text-blue hover:bg-blue/15'
                : 'text-ink-3 hover:bg-surface-2 hover:text-ink'
            }`}
          >
            {showPassword ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
                <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
                <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
                <path d="m2 2 20 20" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            )}
          </button>
        </div>
      </Field>
      {error ? <p role="alert" className="text-sm text-red">{error}</p> : null}
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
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
