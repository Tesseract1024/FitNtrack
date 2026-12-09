'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { InstallAppSettingsCard } from '@/components/pwa-install';
import { useToast } from '@/components/toast';
import { Avatar, Chip, ConfirmSheet, ErrorNote, Field, LoadingRows, PageHeader } from '@/components/ui';
import { errorText, get, patch, post } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import { clearAppCaches } from '@/lib/pwa';
import type { Client, UsernameType } from '@/lib/types';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const USERNAME_RULE = /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/;

function getStrength(pw: string): { score: number; label: string; tone: string } {
  if (!pw) return { score: 0, label: '', tone: 'bg-surface-2' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score++;
  if (score <= 1) return { score: 1, label: 'Weak', tone: 'bg-red' };
  if (score === 2) return { score: 2, label: 'Fair', tone: 'bg-yellow' };
  if (score === 3) return { score: 3, label: 'Good', tone: 'bg-blue' };
  return { score: 4, label: 'Strong', tone: 'bg-green' };
}

function PasswordInput({
  value,
  onChange,
  visible,
  onToggleVisible,
  invalid,
  required,
}: {
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  onToggleVisible: () => void;
  invalid?: boolean;
  required?: boolean;
}) {
  return (
    <div className="relative">
      <input
        className="input pr-11"
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid}
        required={required}
      />
      <button
        type="button"
        onClick={onToggleVisible}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-1.5 flex items-center rounded-[var(--radius-control)] px-2 text-ink-3 hover:text-ink"
      >
        {visible ? (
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

export default function ClientProfilePage() {
  const me = useMe();
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();

  const profileQ = useQuery({
    queryKey: ['me-profile'],
    queryFn: () => get<Client>('me/profile'),
  });

  const c = profileQ.data;
  const isImpersonating = !!me.data?.impersonatedBy;
  const isClientRole = me.data?.role === 'CLIENT';

  // Profile form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [goal, setGoal] = useState('');
  const [goalWeightKg, setGoalWeightKg] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState('');
  const [injuriesNotes, setInjuriesNotes] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');

  useEffect(() => {
    if (!c) return;
    setFullName(c.fullName ?? '');
    setPhone(c.phone ?? '');
    setGoal(c.profile?.goal ?? '');
    setGoalWeightKg(c.profile?.goalWeightKg != null ? String(c.profile.goalWeightKg) : '');
    setHeightCm(c.profile?.heightCm != null ? String(c.profile.heightCm) : '');
    setDateOfBirth(c.profile?.dateOfBirth ? c.profile.dateOfBirth.slice(0, 10) : '');
    setGender(c.profile?.gender ?? '');
    setInjuriesNotes(c.profile?.injuriesNotes ?? '');
    setEmergencyContact(c.profile?.emergencyContact ?? '');
  }, [c]);

  const saveProfile = useMutation({
    mutationFn: () =>
      patch<Client>('me/profile', {
        fullName: fullName.trim(),
        phone: phone.trim() ? phone.trim() : null,
        goal: goal.trim() ? goal.trim() : null,
        goalWeightKg: goalWeightKg.trim() !== '' ? Number(goalWeightKg) : null,
        heightCm: heightCm.trim() !== '' ? Number(heightCm) : null,
        dateOfBirth: dateOfBirth || null,
        gender: gender || null,
        injuriesNotes: injuriesNotes.trim() ? injuriesNotes.trim() : null,
        emergencyContact: emergencyContact.trim() ? emergencyContact.trim() : null,
      }),
    onSuccess: () => {
      toast.ok('Profile saved');
      qc.invalidateQueries({ queryKey: ['me-profile'] });
      qc.invalidateQueries({ queryKey: ['me'] });
    },
    onError: toast.error,
  });

  // Username type switcher
  const [uType, setUType] = useState<UsernameType>('CUSTOM');
  const [customUsername, setCustomUsername] = useState('');
  const [uErr, setUErr] = useState<string | null>(null);

  useEffect(() => {
    if (!c) return;
    setUType(c.usernameType);
    if (c.usernameType === 'CUSTOM') setCustomUsername(c.username ?? '');
  }, [c]);

  const saveUsername = useMutation({
    mutationFn: () => {
      if (uType === 'EMAIL') return patch('auth/username', { type: 'EMAIL' });
      if (uType === 'PHONE') return patch('auth/username', { type: 'PHONE' });
      const clean = customUsername.trim().toLowerCase();
      if (!USERNAME_RULE.test(clean) || !/[a-z]/.test(clean)) {
        throw new Error('Use 3–30 characters (letters, numbers, dot, underscore, hyphen) with at least one letter.');
      }
      return patch('auth/username', { type: 'CUSTOM', username: clean });
    },
    onSuccess: () => {
      setUErr(null);
      toast.ok('Sign-in ID updated');
      qc.invalidateQueries({ queryKey: ['me-profile'] });
      qc.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (e) => setUErr(errorText(e)),
  });

  // Password change + suggestion
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [pwdErr, setPwdErr] = useState<string | null>(null);

  const pwdBad = newPwd !== '' && !PASSWORD_RULE.test(newPwd);
  const pwdMismatch = confirmPwd !== '' && confirmPwd !== newPwd;

  const suggestPwd = useMutation({
    mutationFn: () => get<{ password: string }>('auth/password/suggestion'),
    onSuccess: (d) => {
      setNewPwd(d.password);
      setConfirmPwd(d.password);
      setShowPwd(true);
    },
    onError: toast.error,
  });

  const changePwd = useMutation({
    mutationFn: () => post('auth/password/change', { currentPassword: curPwd, newPassword: newPwd }),
    onSuccess: async () => {
      toast.ok('Password changed. Please sign in again.');
      await fetch('/api/auth/logout', { method: 'POST' });
      await clearAppCaches();
      qc.clear();
      router.replace('/login');
    },
    onError: (e) => setPwdErr(errorText(e)),
  });

  // Delete account (clients only, not impersonating)
  const [delOpen, setDelOpen] = useState(false);
  const [delConfirm, setDelConfirm] = useState('');
  const [delErr, setDelErr] = useState<string | null>(null);

  const delAcc = useMutation({
    mutationFn: () => post('me/account/delete', { confirmation: delConfirm.trim() }),
    onSuccess: async () => {
      await fetch('/api/auth/logout', { method: 'POST' });
      await clearAppCaches();
      qc.clear();
      router.replace('/login');
    },
    onError: (e) => setDelErr(errorText(e)),
  });

  function onSaveProfile(e: FormEvent) {
    e.preventDefault();
    saveProfile.mutate();
  }

  function onSaveUsername(e: FormEvent) {
    e.preventDefault();
    setUErr(null);
    saveUsername.mutate();
  }

  function onChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwdErr(null);
    changePwd.mutate();
  }

  return (
    <>
      <PageHeader
        title="Profile & Account"
        note="Update your details, choose how you sign in, or change your password."
        actions={
          <Link href="/me/settings" className="btn btn-quiet">
            Preferences &amp; Settings
          </Link>
        }
      />

      {profileQ.isLoading ? (
        <div className="panel"><LoadingRows rows={6} /></div>
      ) : profileQ.isError ? (
        <ErrorNote error={profileQ.error} retry={() => profileQ.refetch()} />
      ) : c ? (
        <>
          {/* Profile Summary Banner */}
          <section className="panel mb-6 flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="flex min-w-0 items-center gap-4">
              <Avatar name={c.fullName} size={60} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl font-extrabold tracking-tight">{c.fullName}</h2>
                  <Chip tone="green">Active</Chip>
                  {c.usingDefaultPassword ? <Chip tone="yellow">Default password</Chip> : null}
                </div>
                <p className="muted mt-1 break-all text-sm">
                  {c.username ? `@${c.username}` : 'Athlete'} · {c.email}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              {c.profile?.heightCm != null ? (
                <div className="rounded-[var(--radius-control)] border border-rule bg-surface-2/60 px-3.5 py-2 text-sm">
                  <span className="faint block text-[0.7rem] font-semibold uppercase tracking-wider">Height</span>
                  <span className="font-bold text-ink">{c.profile.heightCm} cm</span>
                </div>
              ) : null}
              {c.profile?.startingWeightKg != null ? (
                <div className="rounded-[var(--radius-control)] border border-rule bg-surface-2/60 px-3.5 py-2 text-sm">
                  <span className="faint block text-[0.7rem] font-semibold uppercase tracking-wider">Start</span>
                  <span className="font-bold text-ink">{c.profile.startingWeightKg} kg</span>
                </div>
              ) : null}
              {c.profile?.goalWeightKg != null ? (
                <div className="rounded-[var(--radius-control)] border border-rule bg-surface-2/60 px-3.5 py-2 text-sm">
                  <span className="faint block text-[0.7rem] font-semibold uppercase tracking-wider">Goal</span>
                  <span className="font-bold text-ink">{c.profile.goalWeightKg} kg</span>
                </div>
              ) : null}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
          {/* Personal & Goal Details */}
          <section className="panel p-6">
            <h2 className="section-title mb-1">Personal Details</h2>
            <p className="muted mb-5 text-sm">Your coach sees these profile metrics.</p>
            <form onSubmit={onSaveProfile} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name">
                  <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required maxLength={120} />
                </Field>
                <Field label="Mobile number" hint={c.usernameType === 'PHONE' ? 'Changing this also updates your login mobile number' : undefined}>
                  <input className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Height (cm)">
                  <input className="input" inputMode="decimal" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} placeholder="175" />
                </Field>
                <Field label="Goal weight (kg)">
                  <input className="input" inputMode="decimal" value={goalWeightKg} onChange={(e) => setGoalWeightKg(e.target.value)} placeholder="70" />
                </Field>
                <Field label="Date of birth">
                  <input className="input" type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} />
                </Field>
                <Field label="Gender">
                  <select className="input" value={gender} onChange={(e) => setGender(e.target.value)}>
                    <option value="">Not set</option>
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                    <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
                  </select>
                </Field>
              </div>

              {(c.profile?.startingWeightKg != null || c.profile?.startedAt || c.profile?.targetDate) ? (
                <div className="rounded-[var(--radius-control)] border border-rule bg-paper px-3.5 py-2.5 text-xs text-ink-2">
                  <span className="font-bold text-ink">Coach-managed baseline:</span>{' '}
                  {[
                    c.profile.startingWeightKg != null ? `Start ${c.profile.startingWeightKg} kg` : null,
                    c.profile.startedAt ? `Started ${c.profile.startedAt.slice(0, 10)}` : null,
                    c.profile.targetDate ? `Target date ${c.profile.targetDate.slice(0, 10)}` : null,
                  ].filter(Boolean).join(' · ')}
                </div>
              ) : null}

              <Field label="Training goal">
                <input className="input" value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={250} placeholder="Lose 5 kg, build strength…" />
              </Field>

              <Field label="Injuries or notes">
                <textarea className="input" value={injuriesNotes} onChange={(e) => setInjuriesNotes(e.target.value)} maxLength={1000} />
              </Field>

              <Field label="Emergency contact">
                <input className="input" value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} maxLength={120} />
              </Field>

              <div className="flex justify-end pt-2">
                <button type="submit" className="btn btn-primary" disabled={saveProfile.isPending || !fullName.trim()}>
                  {saveProfile.isPending ? 'Saving…' : 'Save Details'}
                </button>
              </div>
            </form>
          </section>

          <div className="space-y-8">
            {/* Sign-in Identifier Selector */}
            <section className="panel p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="section-title">How You Sign In</h2>
                  <p className="muted text-sm">Currently signing in with: <strong className="text-ink">{c.username ?? c.email}</strong></p>
                </div>
                {c.usingDefaultPassword ? <Chip tone="yellow">Default password</Chip> : null}
              </div>

              {isImpersonating ? (
                <p className="rounded-[var(--radius-control)] bg-paper p-3 text-sm text-ink-2">
                  Sign-in ID and password changes are locked while viewing as a client.
                </p>
              ) : (
                <form onSubmit={onSaveUsername} className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      ['CUSTOM', 'Custom ID'],
                      ['EMAIL', 'Email'],
                      ['PHONE', 'Mobile'],
                    ] as const).map(([t, label]) => (
                      <button
                        key={t}
                        type="button"
                        disabled={t === 'PHONE' && !c.phone}
                        onClick={() => setUType(t)}
                        className={clsx(
                          'btn btn-sm',
                          uType === t ? 'btn-primary' : 'btn-quiet',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {uType === 'EMAIL' ? (
                    <p className="rounded-[var(--radius-control)] bg-paper px-3 py-2 text-sm font-medium text-ink">
                      Email: <strong>{c.email}</strong>
                    </p>
                  ) : uType === 'PHONE' ? (
                    <p className="rounded-[var(--radius-control)] bg-paper px-3 py-2 text-sm font-medium text-ink">
                      {c.phone ? <>Mobile: <strong>{c.phone}</strong></> : 'Add a mobile number above first.'}
                    </p>
                  ) : (
                    <Field label="Custom username" hint="3–30 characters: letters, numbers, dot, underscore, hyphen">
                      <input
                        className="input"
                        value={customUsername}
                        onChange={(e) => setCustomUsername(e.target.value)}
                        placeholder="e.g. rohit_fit"
                        maxLength={30}
                      />
                    </Field>
                  )}

                  {uErr ? <p role="alert" className="text-xs font-semibold text-red">{uErr}</p> : null}
                  <div className="flex justify-end">
                    <button type="submit" className="btn btn-quiet btn-sm" disabled={saveUsername.isPending}>
                      {saveUsername.isPending ? 'Updating…' : 'Update Sign-in ID'}
                    </button>
                  </div>
                </form>
              )}
            </section>

            {/* Change Password */}
            <section className="panel p-6">
              <div className="mb-3">
                <h2 className="section-title">Change Password</h2>
                <p className="muted text-xs">Signs out all devices after updating.</p>
              </div>

              {isImpersonating ? (
                <p className="rounded-[var(--radius-control)] bg-paper p-3 text-sm text-ink-2">
                  Password changes are blocked during impersonation.
                </p>
              ) : (
                <form onSubmit={onChangePassword} className="space-y-3.5">
                  <Field label="Current password">
                    <PasswordInput
                      value={curPwd}
                      onChange={setCurPwd}
                      visible={showPwd}
                      onToggleVisible={() => setShowPwd((v) => !v)}
                      required
                    />
                  </Field>
                  <Field
                    label="New password"
                    error={pwdBad ? 'Must be 8+ chars with uppercase, lowercase, and a number.' : undefined}
                  >
                    <PasswordInput
                      value={newPwd}
                      onChange={setNewPwd}
                      visible={showPwd}
                      onToggleVisible={() => setShowPwd((v) => !v)}
                      invalid={pwdBad}
                      required
                    />
                  </Field>

                  <div className="rounded-[var(--radius-control)] border border-rule bg-surface-2/35 p-3.5">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => suggestPwd.mutate()}
                          disabled={suggestPwd.isPending}
                          className="btn btn-quiet btn-sm"
                        >
                          {suggestPwd.isPending ? 'Generating…' : 'Suggest strong password'}
                        </button>
                        {newPwd ? (
                          <button
                            type="button"
                            className="btn btn-text btn-sm"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(newPwd);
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
                      {getStrength(newPwd).label ? (
                        <span className="text-xs font-bold text-ink">{getStrength(newPwd).label}</span>
                      ) : null}
                    </div>
                    <div className="mb-2.5 grid grid-cols-4 gap-1.5" aria-hidden="true">
                      {[1, 2, 3, 4].map((step) => (
                        <span
                          key={step}
                          className={`h-1.5 rounded-full transition-colors ${
                            getStrength(newPwd).score >= step ? getStrength(newPwd).tone : 'bg-rule-strong'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      <span className={newPwd.length >= 8 ? 'font-semibold text-green' : 'faint'}>
                        {newPwd.length >= 8 ? '✓' : '○'} 8+ chars
                      </span>
                      <span className={/[a-z]/.test(newPwd) && /[A-Z]/.test(newPwd) ? 'font-semibold text-green' : 'faint'}>
                        {/[a-z]/.test(newPwd) && /[A-Z]/.test(newPwd) ? '✓' : '○'} Upper &amp; lower
                      </span>
                      <span className={/\d/.test(newPwd) ? 'font-semibold text-green' : 'faint'}>
                        {/\d/.test(newPwd) ? '✓' : '○'} Number
                      </span>
                    </div>
                  </div>

                  <Field label="Confirm new password" error={pwdMismatch ? 'Passwords do not match.' : undefined}>
                    <PasswordInput
                      value={confirmPwd}
                      onChange={setConfirmPwd}
                      visible={showPwd}
                      onToggleVisible={() => setShowPwd((v) => !v)}
                      invalid={pwdMismatch}
                      required
                    />
                  </Field>

                  {pwdErr ? <p role="alert" className="text-xs font-semibold text-red">{pwdErr}</p> : null}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={changePwd.isPending || !curPwd || !PASSWORD_RULE.test(newPwd) || newPwd !== confirmPwd}
                    >
                      {changePwd.isPending ? 'Updating…' : 'Update Password'}
                    </button>
                  </div>
                </form>
              )}
            </section>

            {/* Home Screen App Installation */}
            <InstallAppSettingsCard />

            {/* Delete Account (Client only) */}
            {isClientRole && !isImpersonating ? (
              <section className="panel border-red/20 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-red">Delete my account</h2>
                    <p className="text-xs text-ink-2">Signs you out and closes your login. Your coach retains training history.</p>
                  </div>
                  <button type="button" onClick={() => { setDelErr(null); setDelConfirm(''); setDelOpen(true); }} className="btn btn-danger btn-sm">
                    Delete account
                  </button>
                </div>
              </section>
            ) : null}
          </div>
        </div>
        </>
      ) : null}

      <ConfirmSheet
        open={delOpen}
        onClose={() => {
          setDelOpen(false);
          setDelConfirm('');
          setDelErr(null);
        }}
        title="Delete your account?"
        confirmLabel="Delete my account"
        danger
        busy={delAcc.isPending}
        onConfirm={() => {
          if (delConfirm.trim() !== 'DELETE') {
            setDelErr('Type DELETE to confirm');
            return;
          }
          setDelErr(null);
          delAcc.mutate();
        }}
        body={
          <div className="space-y-3">
            <p className="text-sm">
              Your account will be closed and you will be signed out immediately. Your coach keeps your training history and can restore your account later if needed.
            </p>
            <Field label="Type DELETE to confirm" error={delErr ?? undefined}>
              <input
                className="input"
                type="text"
                placeholder="DELETE"
                autoCapitalize="characters"
                autoComplete="off"
                value={delConfirm}
                onChange={(e) => setDelConfirm(e.target.value)}
              />
            </Field>
          </div>
        }
      />
    </>
  );
}
