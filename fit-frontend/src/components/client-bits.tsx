'use client';

import { useState } from 'react';
import type { LoginDetails, UserStatus } from '@/lib/types';

export const statusTone = (s: UserStatus) => (s === 'ACTIVE' ? 'green' : s === 'INVITED' ? 'yellow' : 'red');
export const statusLabel = (s: UserStatus) => (s === 'ACTIVE' ? 'Active' : s === 'INVITED' ? 'No login yet' : 'Suspended');

/** Same rule as the backend: 3-30 of a-z 0-9 . _ - , starts with a letter or number, has a letter. */
/** Starting password = username + this. Must match DEFAULT_PASSWORD_SUFFIX in the backend. */
export const DEFAULT_PASSWORD_SUFFIX = '#713';
export const defaultPassword = (username: string) => `${username}${DEFAULT_PASSWORD_SUFFIX}`;

export const USERNAME_RULE = /^[a-z0-9][a-z0-9._-]{2,29}$/;
export const usernameProblem = (u: string): string | null => {
  if (!u) return null;
  if (u.length < 3) return 'At least 3 characters.';
  if (u.length > 30) return 'At most 30 characters.';
  if (!USERNAME_RULE.test(u)) return 'Use letters, numbers, dot, underscore or hyphen. Start with a letter or number.';
  if (!/[a-z]/.test(u)) return 'Include at least one letter.';
  return null;
};

/** A starting username from the client's name: "Anil Kumar" becomes "anil". */
export const suggestUsername = (fullName: string): string =>
  (fullName.trim().split(/\s+/)[0] ?? '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 30);

export function LoginDetailsPanel({ login, name, intro }: { login: LoginDetails; name: string; intro: string }) {
  const [copied, setCopied] = useState(false);
  const first = name.split(' ')[0];
  const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : '';
  const msg =
    `Hi ${first}, here is your Fit N Track login.\n` +
    (loginUrl ? `Open in Safari / Browser: ${loginUrl}\n` : '') +
    `Username: ${login.username}\n` +
    `Password: ${login.password}\n` +
    'You can add Fit N Track to your iPhone Home Screen and change your username or password after signing in.';
  return (
    <div className="space-y-4">
      <p className="text-sm">{intro}</p>
      <dl className="panel divide-y divide-rule">
        <div className="flex items-baseline justify-between gap-4 px-4 py-3">
          <dt className="label">Username</dt>
          <dd className="select-all break-all text-right text-lg font-semibold">{login.username}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 px-4 py-3">
          <dt className="label">Password</dt>
          <dd className="select-all break-all text-right text-lg font-semibold">{login.password}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary"
          onClick={async () => {
            await navigator.clipboard.writeText(msg).catch(() => undefined);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? 'Copied' : 'Copy login details'}
        </button>
        <a className="btn btn-quiet" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(msg)}`}>
          Send on WhatsApp
        </a>
      </div>
    </div>
  );
}
