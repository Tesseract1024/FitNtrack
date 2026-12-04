'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { InstallAppSettingsCard } from '@/components/pwa-install';
import { useToast } from '@/components/toast';
import { Chip, ConfirmSheet, ErrorNote, Field, LoadingRows, PageHeader } from '@/components/ui';
import { errorText, get, patch, post } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import { clearAppCaches } from '@/lib/pwa';
import type { Client, UsernameType } from '@/lib/types';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const USERNAME_RULE = /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/;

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
      <PageHeader title="Profile & Account" note="Update your details, choose how you sign in, or change your password." />

      {profileQ.isLoading ? (
        <div className="panel"><LoadingRows rows={6} /></div>
      ) : profileQ.isError ? (
        <ErrorNote error={profileQ.error} retry={() => profileQ.refetch()} />
      ) : c ? (
        <div className="grid gap-8 lg:grid-cols-2">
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
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="section-title">Change Password</h2>
                  <p className="muted text-xs">Signs out all devices after updating.</p>
                </div>
                {!isImpersonating ? (
                  <button
                    type="button"
                    onClick={() => suggestPwd.mutate()}
                    disabled={suggestPwd.isPending}
                    className="btn btn-quiet btn-sm"
                  >
                    Suggest strong password
                  </button>
                ) : null}
              </div>

              {isImpersonating ? (
                <p className="rounded-[var(--radius-control)] bg-paper p-3 text-sm text-ink-2">
                  Password changes are blocked during impersonation.
                </p>
              ) : (
                <form onSubmit={onChangePassword} className="space-y-3.5">
                  <Field label="Current password">
                    <input className="input" type={showPwd ? 'text' : 'password'} value={curPwd} onChange={(e) => setCurPwd(e.target.value)} required />
                  </Field>
                  <Field
                    label="New password"
                    hint="At least 8 chars with uppercase, lowercase, and a number"
                    error={pwdBad ? 'Must be 8+ chars with uppercase, lowercase, and a number.' : undefined}
                  >
                    <input className="input" type={showPwd ? 'text' : 'password'} value={newPwd} onChange={(e) => setNewPwd(e.target.value)} required />
                  </Field>
                  <Field label="Confirm new password" error={pwdMismatch ? 'Passwords do not match.' : undefined}>
                    <input className="input" type={showPwd ? 'text' : 'password'} value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} required />
                  </Field>

                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-2">
                    <input type="checkbox" checked={showPwd} onChange={(e) => setShowPwd(e.target.checked)} /> Show passwords
                  </label>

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
