/**
 * Login identity rules shared by onboarding, sign-in and the profile screen.
 *
 * - The admin creates every client with a username; the starting password is
 *   `<username>#713` (see defaultPasswordFor).
 * - A client signs in with exactly one username, which is one of:
 *     CUSTOM: a name they choose (3-30 chars, must contain a letter)
 *     EMAIL:  their email address
 *     PHONE:  the last 10 digits of their mobile number
 */

/** 3-30 characters: letters, numbers, dot, underscore, hyphen; starts with a letter or number. */
export const USERNAME_RULE = /^[a-z0-9][a-z0-9._-]{2,29}$/;
export const USERNAME_MESSAGE =
  'Username must be 3-30 characters using letters, numbers, dot, underscore or hyphen, and include at least one letter';

/** Custom usernames need a letter so they can never collide with a mobile-number username. */
export function isValidCustomUsername(value: string): boolean {
  return USERNAME_RULE.test(value) && /[a-z]/.test(value);
}

/** Builds a sanitized 3-24 char base username candidate from fullName or email local-part. */
export function buildSuggestedUsernameBase(fullName?: string | null, email?: string | null): string {
  const clean = (raw: string) =>
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .replace(/^[^a-z0-9]+/, '')
      .slice(0, 24);

  const firstToken = clean((fullName ?? '').trim().split(/\s+/)[0] ?? '');
  if (firstToken.length >= 3 && isValidCustomUsername(firstToken)) return firstToken;

  const emailLocal = clean((email ?? '').split('@')[0] ?? '');
  if (emailLocal.length >= 3 && isValidCustomUsername(emailLocal)) return emailLocal;

  const fullCompact = clean((fullName ?? '').replace(/[^a-zA-Z0-9]/g, ''));
  if (fullCompact.length >= 3 && isValidCustomUsername(fullCompact)) return fullCompact;

  return 'client';
}

export const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
export const PASSWORD_MESSAGE =
  'Password must be at least 8 characters and include upper case, lower case and a number';

/** Added to the username to make the starting password: anil -> anil#713 */
export const DEFAULT_PASSWORD_SUFFIX = '#713';

/** The password every new (or reset) client account starts with. */
export function defaultPasswordFor(username: string): string {
  return `${username}${DEFAULT_PASSWORD_SUFFIX}`;
}

/** Last 10 digits of a phone number, or null when there is nothing to compare. */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length < 7) return null;
  return digits.length > 10 ? digits.slice(-10) : digits;
}

const PHONE_SHAPE = /^\+?[0-9 ()-]{7,20}$/;

/** True when a sign-in identifier is written like a phone number. */
export function looksLikePhone(identifier: string): boolean {
  return PHONE_SHAPE.test(identifier) && phoneKey(identifier) !== null;
}
