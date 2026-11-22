'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { Field } from '@/components/ui';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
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
      const next = params.get('next');
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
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
      <Field label="Username or email">
        <input className="input" autoComplete="username" autoFocus value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
      </Field>
      <Field label="Password">
        <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      {error ? <p role="alert" className="text-sm text-red">{error}</p> : null}
      <button className="btn btn-primary w-full" disabled={busy || !identifier || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-ink p-14 text-white lg:flex lg:flex-col lg:justify-between">
        <div>
          <p className="text-[1.5rem] font-bold" style={{ fontStretch: '75%' }}>Fit N Track</p>
        </div>
        <div className="max-w-md">
          <p className="text-[2.6rem] font-bold leading-[1.02]" style={{ fontStretch: '72%' }}>Every client, every session, one clear picture.</p>
          <p className="mt-4 text-[#b8c1d3]">Check who trained, who checked in, and who has gone quiet, then get on with coaching.</p>
        </div>
        {/* A loaded bar, drawn to scale: 25, 20, 15, 10, 5 */}
        <svg viewBox="0 0 360 120" className="w-full max-w-md" aria-hidden>
          <rect x="0" y="56" width="360" height="8" rx="2" fill="#8a94a8" />
          {[
            { x: 40, h: 110, c: '#c0352b' }, { x: 62, h: 100, c: '#2b50c4' }, { x: 82, h: 84, c: '#d9a514' },
            { x: 100, h: 64, c: '#2c7a4d' }, { x: 114, h: 44, c: '#f3f4f1' },
          ].map((p) => <rect key={p.x} x={p.x} y={60 - p.h / 2} width={p.x === 114 ? 10 : 16} height={p.h} rx="3" fill={p.c} />)}
        </svg>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <h1 className="page-title mb-1">Sign in</h1>
          <p className="muted mb-7">Coach access only. Clients sign in from the Fit N Track app.</p>
          <Suspense><LoginForm /></Suspense>
        </div>
      </section>
    </div>
  );
}
