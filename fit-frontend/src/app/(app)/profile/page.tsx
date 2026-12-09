'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Avatar, Chip, Field, PageHeader } from '@/components/ui';
import { useToast } from '@/components/toast';
import { errorText, patch, post } from '@/lib/api';
import { useMe } from '@/lib/hooks';

const RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

function generateStrongPassword(length = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*_-+=';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return pool[buf[0] % pool.length];
  };
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function getStrength(pw: string): { score: number; label: string; tone: string } {
  if (!pw) return { score: 0, label: '', tone: 'bg-surface-2' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw) && pw.length >= 12) score++;
  if (score <= 1) return { score: 1, label: 'Weak', tone: 'bg-red' };
  if (score === 2) return { score: 2, label: 'Fair', tone: 'bg-yellow' };
  if (score === 3) return { score: 3, label: 'Good', tone: 'bg-blue' };
  return { score: 4, label: 'Strong', tone: 'bg-green' };
}

function PasswordInput({
  value,
  onChange,
  autoComplete,
  invalid,
  visible,
  onToggleVisible,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  invalid?: boolean;
  visible?: boolean;
  onToggleVisible?: () => void;
  placeholder?: string;
}) {
  const [localVisible, setLocalVisible] = useState(false);
  const shown = visible ?? localVisible;
  const toggle = onToggleVisible ?? (() => setLocalVisible((v) => !v));
  return (
    <div className="relative">
      <input
        className="input pr-11"
        type={shown ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={shown ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-1.5 flex items-center rounded-[var(--radius-control)] px-2 text-ink-3 hover:text-ink"
      >
        {shown ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
            <line x1="1" y1="1" x2="23" y2="23" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  );
}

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
  const [showNew, setShowNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (me.data?.fullName) setFullName(me.data.fullName);
  }, [me.data?.fullName]);

  const bad = next !== '' && !RULE.test(next);
  const mismatch = again !== '' && again !== next;
  const strength = getStrength(next);
  const hasLen = next.length >= 8;
  const hasCase = /[a-z]/.test(next) && /[A-Z]/.test(next);
  const hasNum = /\d/.test(next);

  async function handleGeneratePassword() {
    const generated = generateStrongPassword();
    setNext(generated);
    setAgain(generated);
    setShowNew(true);
    try {
      await navigator.clipboard.writeText(generated);
      toast.ok('Strong password generated and copied to clipboard');
    } catch {
      toast.ok('Strong password generated');
    }
  }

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
      <PageHeader
        title="Profile"
        note="Your coach identity, account details, and password security."
        actions={
          <Link href="/settings" className="btn btn-quiet">
            Preferences &amp; Settings
          </Link>
        }
      />

      {/* Profile Header Banner */}
      <section className="panel mb-6 flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="flex items-center gap-4">
          <Avatar name={me.data?.fullName ?? '·'} size={60} />
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-extrabold tracking-tight">{me.data?.fullName ?? 'Coach'}</h2>
              <Chip tone="blue">Admin Portal</Chip>
              <Chip tone="green">Active</Chip>
            </div>
            <p className="muted mt-1 text-sm">
              @{me.data?.username ?? 'coach'} · {me.data?.email}
            </p>
          </div>
        </div>
        <div className="rounded-[var(--radius-control)] border border-rule bg-surface-2/60 px-4 py-2.5 text-sm">
          <span className="faint block text-xs font-semibold uppercase tracking-wider">Time zone</span>
          <span className="font-semibold text-ink">{me.data?.timezone ?? 'Asia/Kolkata'}</span>
        </div>
      </section>

      <div className="grid items-stretch gap-6 lg:grid-cols-2">
        {/* Left: Identity & Account */}
        <section className="panel flex flex-col justify-between p-6">
          <div>
            <h2 className="section-title mb-1">Account details</h2>
            <p className="muted mb-5 text-sm">Manage how your name appears to clients across web and mobile.</p>

            <dl className="mb-6 divide-y divide-rule rounded-[var(--radius-control)] border border-rule bg-surface-2/35 px-4 text-sm">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="muted shrink-0">Email</dt>
                <dd className="min-w-0 break-all text-right font-semibold text-ink">{me.data?.email}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="muted">Username</dt>
                <dd className="font-semibold text-ink">{me.data?.username}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="muted">Time zone</dt>
                <dd className="flex items-center gap-2 font-semibold text-ink">
                  <span>{me.data?.timezone}</span>
                  <Link href="/settings" className="text-xs font-semibold text-blue hover:underline">Change</Link>
                </dd>
              </div>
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
          </div>

          <div className="mt-6 rounded-[var(--radius-control)] border border-rule bg-surface-2/40 p-4 text-xs leading-relaxed">
            <p className="font-semibold text-ink">Account security tip</p>
            <p className="muted mt-1">
              Use a unique password you don&apos;t reuse elsewhere. Updating your password signs out all active web and phone sessions automatically.
            </p>
          </div>
        </section>

        {/* Right: Password & Security */}
        <section className="panel p-6">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="section-title mb-1">Password &amp; security</h2>
              <p className="muted text-sm">
                You will be signed out everywhere, including your phone, and need to sign in again.
              </p>
            </div>
          </div>

          <form onSubmit={submitPassword} className="space-y-4">
            <Field label="Current password">
              <PasswordInput
                autoComplete="current-password"
                value={cur}
                onChange={setCur}
                placeholder="Enter your current password"
              />
            </Field>

            <Field
              label="New password"
              error={bad ? 'Needs 8 or more characters with upper case, lower case and a number.' : undefined}
            >
              <PasswordInput
                autoComplete="new-password"
                value={next}
                onChange={setNext}
                invalid={bad}
                visible={showNew}
                onToggleVisible={() => setShowNew((v) => !v)}
                placeholder="Create a strong new password"
              />
            </Field>

            {/* Live strength meter & generator toolbar */}
            <div className="rounded-[var(--radius-control)] border border-rule bg-surface-2/35 p-3.5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-quiet btn-sm"
                    onClick={handleGeneratePassword}
                  >
                    Generate strong password
                  </button>
                  {next ? (
                    <button
                      type="button"
                      className="btn btn-text btn-sm"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(next);
                          toast.ok('Password copied');
                        } catch {
                          toast.error('Could not copy to clipboard');
                        }
                      }}
                    >
                      Copy
                    </button>
                  ) : null}
                </div>
                {strength.label ? (
                  <span className="text-xs font-bold text-ink">{strength.label}</span>
                ) : null}
              </div>

              <div className="mb-2.5 grid grid-cols-4 gap-1.5" aria-hidden="true">
                {[1, 2, 3, 4].map((step) => (
                  <span
                    key={step}
                    className={`h-1.5 rounded-full transition-colors ${
                      strength.score >= step ? strength.tone : 'bg-rule-strong'
                    }`}
                  />
                ))}
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span className={hasLen ? 'font-semibold text-green' : 'faint'}>
                  {hasLen ? '✓' : '○'} 8+ characters
                </span>
                <span className={hasCase ? 'font-semibold text-green' : 'faint'}>
                  {hasCase ? '✓' : '○'} Upper &amp; lower case
                </span>
                <span className={hasNum ? 'font-semibold text-green' : 'faint'}>
                  {hasNum ? '✓' : '○'} At least one number
                </span>
              </div>
            </div>

            <Field
              label="Repeat new password"
              error={mismatch ? 'The two passwords do not match.' : undefined}
            >
              <PasswordInput
                autoComplete="new-password"
                value={again}
                onChange={setAgain}
                invalid={mismatch}
                visible={showNew}
                onToggleVisible={() => setShowNew((v) => !v)}
                placeholder="Re-enter your new password"
              />
            </Field>

            {err ? <p role="alert" className="text-sm text-red">{err}</p> : null}

            <div className="pt-1">
              <button className="btn btn-primary w-full sm:w-auto" disabled={busy || !cur || !RULE.test(next) || next !== again}>
                {busy ? 'Changing…' : 'Change password'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
}
