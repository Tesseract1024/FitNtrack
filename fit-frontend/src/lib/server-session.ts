import 'server-only';
import { cookies } from 'next/headers';
import { ACCESS_COOKIE, decodeJwtClaims, REFRESH_COOKIE } from './jwt-claims';

export { ACCESS_COOKIE, PRIVATE_NO_STORE_HEADERS, REFRESH_COOKIE } from './jwt-claims';

const COACH_ACCESS_COOKIE = 'ft_coach_access';
const COACH_REFRESH_COOKIE = 'ft_coach_refresh';

export const API_URL = (process.env.API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

const secure = process.env.NODE_ENV === 'production';

export async function readTokens() {
  const jar = await cookies();
  return {
    access: jar.get(ACCESS_COOKIE)?.value ?? null,
    refresh: jar.get(REFRESH_COOKIE)?.value ?? null,
  };
}

export function readJwtRole(token?: string | null): 'ADMIN' | 'CLIENT' | null {
  return decodeJwtClaims(token)?.role ?? null;
}

export async function writeTokens(pair: TokenPair) {
  const jar = await cookies();
  const base = { httpOnly: true, sameSite: 'lax' as const, secure, path: '/' };
  // The access cookie dies a little before the token does, so we refresh instead of sending a dead token.
  jar.set(ACCESS_COOKIE, pair.accessToken, { ...base, maxAge: Math.max(30, pair.expiresIn - 30) });
  jar.set(REFRESH_COOKIE, pair.refreshToken, { ...base, maxAge: 60 * 60 * 24 * 30 });
}

export async function clearTokens() {
  const jar = await cookies();
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
  jar.delete(COACH_ACCESS_COOKIE);
  jar.delete(COACH_REFRESH_COOKIE);
}

export async function saveCoachTokensBackup(access: string, refresh: string | null) {
  const jar = await cookies();
  const base = { httpOnly: true, sameSite: 'lax' as const, secure, path: '/' };
  jar.set(COACH_ACCESS_COOKIE, access, { ...base, maxAge: 60 * 60 * 24 });
  if (refresh) {
    jar.set(COACH_REFRESH_COOKIE, refresh, { ...base, maxAge: 60 * 60 * 24 * 30 });
  }
}

export async function readCoachTokensBackup() {
  const jar = await cookies();
  return {
    access: jar.get(COACH_ACCESS_COOKIE)?.value ?? null,
    refresh: jar.get(COACH_REFRESH_COOKIE)?.value ?? null,
  };
}

export async function clearCoachTokensBackup() {
  const jar = await cookies();
  jar.delete(COACH_ACCESS_COOKIE);
  jar.delete(COACH_REFRESH_COOKIE);
}

/**
 * Refresh tokens rotate, and presenting an old one revokes the whole session.
 * When several requests notice an expired access token together, they must share
 * one refresh call instead of each spending the same refresh token.
 */
const inflight = new Map<string, Promise<TokenPair | null>>();

export function refreshOnce(refreshToken: string): Promise<TokenPair | null> {
  const existing = inflight.get(refreshToken);
  if (existing) return existing;
  const p = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { data?: TokenPair };
      return json.data ?? null;
    } catch {
      return null;
    }
  })();
  inflight.set(refreshToken, p);
  // keep the result around briefly so late arrivals with the same old token reuse it
  void p.finally(() => setTimeout(() => inflight.delete(refreshToken), 10_000));
  return p;
}
