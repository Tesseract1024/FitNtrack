'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Avatar, Field, PageHeader } from '@/components/ui';
import { useToast } from '@/components/toast';
import { errorText, patch, post } from '@/lib/api';
import { useMe } from '@/lib/hooks';

const RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

export default function ProfilePage() {
  const me = useMe();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();

  const [fullName, setFullName] = useState('');
  const [savingName, setSavingName] = useState(false);

  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (me.data?.fullName) setFullName(me.data.fullName);
  }, [me.data?.fullName]);

  const bad = next !== '' && !RULE.test(next);
  const mismatch = again !== '' && again !== next;

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSavingName(true);
    try {
      await patch('me/profile', { fullName: fullName.trim() });
      await qc.invalidateQueries({ queryKey: ['me'] });
      toast.ok('Profile updated');
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSavingName(false);
    }
  }

  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await post('auth/password/change', { currentPassword: cur, newPassword: next });
      // The backend signs out every session after a password change, including this one.
      toast.ok('Password changed. Sign in again with the new one.');
      await fetch('/api/auth/logout', { method: 'POST' });
      qc.clear();
      router.replace('/login');
    } catch (error) {
      setErr(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const nameChanged = Boolean(me.data && fullName.trim() && fullName.trim() !== me.data.fullName);

  return (
    <>
      <PageHeader title="Profile" note="Your coach identity, account details, and password security." />

      <div className="grid gap-8 lg:grid-cols-2">
        <section className="panel p-6">
          <div className="mb-6 flex items-center gap-4">
            <Avatar name={me.data?.fullName ?? '·'} size={52} />
            <div>
              <h2 className="text-lg font-bold">{me.data?.fullName ?? 'Coach'}</h2>
              <p className="muted text-sm">{me.data?.email}</p>
            </div>
          </div>

          <dl className="mb-6 grid grid-cols-[7rem_1fr] gap-y-2.5 border-y border-rule py-4 text-sm">
            <dt className="muted">Email</dt><dd className="font-semibold">{me.data?.email}</dd>
            <dt className="muted">Username</dt><dd className="font-semibold">{me.data?.username}</dd>
            <dt className="muted">Time zone</dt><dd className="font-semibold">{me.data?.timezone}</dd>
          </dl>

          <form onSubmit={saveProfile} className="space-y-4">
            <Field label="Display name">
              <input
                className="input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                maxLength={120}
                required
              />
            </Field>
            <button className="btn btn-primary" disabled={savingName || !nameChanged}>
              {savingName ? 'Saving…' : 'Save profile'}
            </button>
          </form>
        </section>

        <section className="panel p-6">
          <h2 className="section-title mb-1">Change password</h2>
          <p className="muted mb-5 text-sm">
            You will be signed out everywhere, including your phone, and need to sign in again.
          </p>
          <form onSubmit={submitPassword} className="space-y-4">
            <Field label="Current password">
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={cur}
                onChange={(e) => setCur(e.target.value)}
              />
            </Field>
            <Field
              label="New password"
              hint="At least 8 characters, with upper case, lower case and a number"
              error={bad ? 'Needs 8 or more characters with upper case, lower case and a number.' : undefined}
            >
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                aria-invalid={bad}
              />
            </Field>
            <Field
              label="Repeat new password"
              error={mismatch ? 'The two passwords do not match.' : undefined}
            >
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={again}
                onChange={(e) => setAgain(e.target.value)}
                aria-invalid={mismatch}
              />
            </Field>
            {err ? <p role="alert" className="text-sm text-red">{err}</p> : null}
            <button className="btn btn-primary" disabled={busy || !cur || !RULE.test(next) || next !== again}>
              {busy ? 'Changing…' : 'Change password'}
            </button>
          </form>
        </section>
      </div>
    </>
  );
}
