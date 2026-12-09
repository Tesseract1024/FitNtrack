'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorNote, Field, LoadingRows, PageHeader } from '@/components/ui';
import { useToast } from '@/components/toast';
import { errorText, get, patch } from '@/lib/api';
import { applyThemePreferences, type ThemePreference, type UserSettings } from '@/lib/preferences';

const TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
  'Australia/Sydney',
];

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-semibold text-ink">{label}</p>
        <p className="muted text-xs">{hint}</p>
      </div>
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 accent-[var(--color-blue)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

export default function SettingsPage() {
  const qc = useQueryClient();
  const toast = useToast();

  const q = useQuery({
    queryKey: ['my-settings'],
    queryFn: () => get<UserSettings>('me/settings'),
  });

  const [form, setForm] = useState<UserSettings | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (q.data && !dirty) {
      setForm(q.data);
    }
  }, [q.data, dirty]);

  const save = useMutation({
    mutationFn: (payload: UserSettings) => patch<UserSettings>('me/settings', payload),
    onSuccess: (updated) => {
      setForm(updated);
      setDirty(false);
      applyThemePreferences({ theme: updated.theme, compactMode: updated.compactMode });
      qc.setQueryData(['my-settings'], updated);
      qc.invalidateQueries({ queryKey: ['me'] });
      toast.ok('Settings saved');
    },
    onError: (err) => toast.error(errorText(err)),
  });

  const updateField = <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    setForm((prev) => {
      if (!prev) return prev;
      const next = { ...prev, [key]: value };
      if (key === 'theme' || key === 'compactMode') {
        applyThemePreferences({ theme: next.theme, compactMode: next.compactMode });
      }
      return next;
    });
    setDirty(true);
  };

  if (q.isError) {
    return (
      <>
        <PageHeader title="Settings" note="Customize appearance, notifications, and coaching defaults." />
        <ErrorNote error={q.error} retry={() => q.refetch()} />
      </>
    );
  }

  if (q.isLoading || !form) {
    return (
      <>
        <PageHeader title="Settings" note="Customize appearance, notifications, and coaching defaults." />
        <div className="panel p-6"><LoadingRows rows={6} /></div>
      </>
    );
  }

  const timezoneOptions = TIMEZONES.includes(form.timezone) ? TIMEZONES : [form.timezone, ...TIMEZONES];

  return (
    <div className="pb-20">
      <PageHeader
        title="Settings"
        note="Customize appearance, notifications, and coaching defaults."
        actions={
          <Link href="/profile" className="btn btn-quiet">
            Profile &amp; password
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Appearance & Theme */}
        <section className="panel p-6">
          <h2 className="section-title mb-1">Appearance &amp; Theme</h2>
          <p className="muted mb-5 text-sm">Choose how Fit N Track looks on this device and across your sessions.</p>

          <div className="mb-5 grid grid-cols-3 gap-3">
            {(
              [
                { id: 'light', title: 'Light', desc: 'Warm studio paper' },
                { id: 'dark', title: 'Dark', desc: 'Low-glare carbon' },
                { id: 'system', title: 'System', desc: 'Match OS theme' },
              ] as { id: ThemePreference; title: string; desc: string }[]
            ).map((opt) => {
              const selected = form.theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateField('theme', opt.id)}
                  className={`rounded-[var(--radius-control)] border p-3 text-left transition-colors ${
                    selected
                      ? 'border-blue bg-blue-tint text-ink'
                      : 'border-rule bg-surface-2/40 hover:border-rule-strong'
                  }`}
                >
                  <p className="text-sm font-bold">{opt.title}</p>
                  <p className="muted mt-0.5 text-xs">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          <div className="divide-y divide-rule border-t border-rule">
            <ToggleRow
              label="Compact layout"
              hint="Tighter typography and spacing so more client rows fit on screen."
              checked={form.compactMode}
              onChange={(v) => updateField('compactMode', v)}
            />
            <ToggleRow
              label="Auto-save program drafts"
              hint="Keep unfinished new-program drafts saved locally when switching tabs."
              checked={form.autoSaveDrafts}
              onChange={(v) => updateField('autoSaveDrafts', v)}
            />
          </div>
        </section>

        {/* Notifications */}
        <section className="panel p-6">
          <h2 className="section-title mb-1">Notifications</h2>
          <p className="muted mb-4 text-sm">Control which client updates trigger notifications and quiet hours.</p>

          <div className="divide-y divide-rule">
            <ToggleRow
              label="Check-in submissions"
              hint="Notify when a client submits a weekly or monthly check-in."
              checked={form.notifyCheckins}
              onChange={(v) => updateField('notifyCheckins', v)}
            />
            <ToggleRow
              label="Workout activity"
              hint="Notify when clients finish or skip scheduled workouts."
              checked={form.notifyWorkouts}
              onChange={(v) => updateField('notifyWorkouts', v)}
            />
            <ToggleRow
              label="Direct messages"
              hint="Notify on new messages from clients."
              checked={form.notifyMessages}
              onChange={(v) => updateField('notifyMessages', v)}
            />
            <ToggleRow
              label="Health &amp; Fitness Check alerts"
              hint="Alert immediately when a client flags a health question or needs clearance."
              checked={form.notifyHealthAlerts}
              onChange={(v) => updateField('notifyHealthAlerts', v)}
            />
            <ToggleRow
              label="Weekly summary digest"
              hint="Receive a weekly recap of compliance and pending reviews."
              checked={form.notifyWeeklyDigest}
              onChange={(v) => updateField('notifyWeeklyDigest', v)}
            />
            <ToggleRow
              label="Quiet hours"
              hint="Pause non-urgent alerts during your off-hours."
              checked={form.quietHoursEnabled}
              onChange={(v) => updateField('quietHoursEnabled', v)}
            />
          </div>

          {form.quietHoursEnabled ? (
            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-rule pt-4">
              <Field label="Quiet from">
                <input
                  type="time"
                  className="input"
                  value={form.quietHoursStart}
                  onChange={(e) => updateField('quietHoursStart', e.target.value)}
                />
              </Field>
              <Field label="Quiet until">
                <input
                  type="time"
                  className="input"
                  value={form.quietHoursEnd}
                  onChange={(e) => updateField('quietHoursEnd', e.target.value)}
                />
              </Field>
            </div>
          ) : null}
        </section>

        {/* Coaching & Workspace Defaults */}
        <section className="panel p-6 lg:col-span-2">
          <h2 className="section-title mb-1">Coaching &amp; Workspace Defaults</h2>
          <p className="muted mb-5 text-sm">Regional time zone, measurement units, and default training settings.</p>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Time zone">
              <select
                className="input"
                value={form.timezone}
                onChange={(e) => updateField('timezone', e.target.value)}
              >
                {timezoneOptions.map((tz) => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </select>
            </Field>

            <Field label="Measurement units">
              <select
                className="input"
                value={form.units}
                onChange={(e) => updateField('units', e.target.value as 'metric' | 'imperial')}
              >
                <option value="metric">Metric (kg, cm)</option>
                <option value="imperial">Imperial (lbs, in)</option>
              </select>
            </Field>

            <Field label="Default check-in cadence">
              <select
                className="input"
                value={form.defaultCheckinFrequency}
                onChange={(e) => updateField('defaultCheckinFrequency', e.target.value as 'WEEKLY' | 'MONTHLY')}
              >
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
            </Field>

            <Field label="Default rest timer (sec)">
              <input
                type="number"
                inputMode="numeric"
                min={15}
                max={600}
                className="input"
                value={form.defaultRestSeconds}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (!Number.isNaN(n)) updateField('defaultRestSeconds', Math.min(600, Math.max(15, n)));
                }}
              />
            </Field>
          </div>
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-[calc(3.4rem+var(--safe-area-bottom))] z-30 border-t border-rule bg-paper/95 px-4 py-2.5 backdrop-blur lg:bottom-0 lg:left-[15.75rem] lg:px-5 lg:py-3">
        <div className="mx-auto flex max-w-[72rem] items-center justify-between gap-3 lg:px-7">
          <p className="text-sm">
            {dirty ? <span className="font-medium text-ink">You have unsaved settings changes.</span> : <span className="faint">All settings synced</span>}
          </p>
          <div className="flex gap-2">
            {dirty && q.data ? (
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  setForm(q.data);
                  setDirty(false);
                  applyThemePreferences({ theme: q.data.theme, compactMode: q.data.compactMode });
                }}
              >
                Reset
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-primary"
              disabled={!dirty || save.isPending}
              onClick={() => save.mutate(form)}
            >
              {save.isPending ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
