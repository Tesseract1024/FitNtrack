'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Field, PageHeader } from '@/components/ui';
import { useToast } from '@/components/toast';
import { errorText, post } from '@/lib/api';
import { useMe } from '@/lib/hooks';

const RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

export default function SettingsPage() {
  const me = useMe();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const bad = next !== '' && !RULE.test(next);
  const mismatch = again !== '' && again !== next;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await post('auth/password/change', { currentPassword: cur, newPassword: next });
      // The backend signs out every session after a password change, including this one.
      toast.ok('Password changed. Sign in again with the new one.');
      await fetch('/api/auth/logout', { method: 'POST' });
      qc.clear();
      router.replace('/login');
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title="Account" />
      <section className="mb-12 max-w-md">
        <h2 className="section-title mb-3">You</h2>
        <dl className="grid grid-cols-[7rem_1fr] gap-y-2 text-sm">
          <dt className="muted">Name</dt><dd className="font-semibold">{me.data?.fullName}</dd>
          <dt className="muted">Email</dt><dd className="font-semibold">{me.data?.email}</dd>
          <dt className="muted">Username</dt><dd className="font-semibold">{me.data?.username}</dd>
          <dt className="muted">Time zone</dt><dd className="font-semibold">{me.data?.timezone}</dd>
        </dl>
      </section>
      <section className="max-w-md">
        <h2 className="section-title mb-1">Change password</h2>
        <p className="muted mb-4 text-sm">You will be signed out everywhere, including your phone, and need to sign in again.</p>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
          <Field label="New password" hint="At least 8 characters, with upper case, lower case and a number" error={bad ? 'Needs 8 or more characters with upper case, lower case and a number.' : undefined}>
            <input className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} aria-invalid={bad} />
          </Field>
          <Field label="Repeat new password" error={mismatch ? 'The two passwords do not match.' : undefined}><input className="input" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} aria-invalid={mismatch} /></Field>
          {err ? <p role="alert" className="text-sm text-red">{err}</p> : null}
          <button className="btn btn-primary" disabled={busy || !cur || !RULE.test(next) || next !== again}>{busy ? 'Changing…' : 'Change password'}</button>
        </form>
      </section>
    </>
  );
}
