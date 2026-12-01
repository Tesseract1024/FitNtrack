'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { BrandMark } from '@/components/brand-mark';
import { Field } from '@/components/ui';
import { errorText, post } from '@/lib/api';

function ResetPasswordForm() {
  const params = useSearchParams();
  const initialToken = params.get('token') ?? '';
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await post('auth/password/reset', { token: token.trim(), newPassword });
      setDone(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-4">
        <p className="rounded-[var(--radius-control)] bg-mint-tint px-3.5 py-2.5 text-sm text-ink">
          Your password has been reset. You can now sign in with your new password.
        </p>
        <Link href="/login" className="btn btn-primary w-full text-center">
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {!initialToken ? (
        <Field label="Reset token">
          <input
            className="input font-mono text-sm"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste token from your reset email"
            required
          />
        </Field>
      ) : null}
      <Field label="New password">
        <span className="relative block">
          <input
            className="input pr-[4.5rem]"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            minLength={8}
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
      <Field label="Confirm new password">
        <input
          className="input"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          minLength={8}
          required
        />
      </Field>
      {error ? <p role="alert" className="text-sm text-red">{error}</p> : null}
      <button
        className="btn btn-primary w-full"
        disabled={busy || !token.trim() || !newPassword || !confirmPassword}
      >
        {busy ? 'Resetting…' : 'Reset password'}
      </button>
      <div className="pt-1 text-center text-sm">
        <Link href="/login" className="btn btn-text">
          Back to sign in
        </Link>
      </div>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center bg-paper px-6 py-12 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="mb-8">
        <Link href="/" className="inline-flex items-center gap-2.5 text-ink">
          <BrandMark />
        </Link>
      </div>
      <div className="mb-6">
        <h1 className="font-display text-[1.85rem] font-extrabold leading-tight tracking-[-0.03em]">
          Reset password
        </h1>
        <p className="mt-1.5 text-[0.92rem] text-muted">
          Choose a new password for your Fit N Track account.
        </p>
      </div>
      <Suspense>
        <ResetPasswordForm />
      </Suspense>
    </main>
  );
}
