export interface DecodedJwtClaims {
  sub: string | null;
  role: 'ADMIN' | 'CLIENT' | null;
  type: 'access' | 'refresh' | null;
  exp: number | null;
}

export const ACCESS_COOKIE = 'fnt_access';
export const REFRESH_COOKIE = 'fnt_refresh';

export const PRIVATE_NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, no-cache, must-revalidate',
  Pragma: 'no-cache',
} as const;

function decodeBase64Url(input: string): string | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    if (!normalized || /[^A-Za-z0-9+/=]/.test(normalized)) return null;
    const pad = normalized.length % 4 ? '='.repeat(4 - (normalized.length % 4)) : '';
    const binary = atob(normalized + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function decodeJwtClaims(token?: string | null): DecodedJwtClaims | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const raw = decodeBase64Url(parts[1]);
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const role = obj.role === 'ADMIN' || obj.role === 'CLIENT' ? obj.role : null;
    const type = obj.type === 'access' || obj.type === 'refresh' ? obj.type : null;
    const exp = typeof obj.exp === 'number' && Number.isFinite(obj.exp) ? obj.exp : null;
    const sub = typeof obj.sub === 'string' && obj.sub.length > 0 ? obj.sub : null;
    return { sub, role, type, exp };
  } catch {
    return null;
  }
}

export function readValidRefreshClaims(
  token?: string | null,
  nowMs: number = Date.now(),
): { role: 'ADMIN' | 'CLIENT'; sub: string | null; exp: number } | null {
  const claims = decodeJwtClaims(token);
  if (!claims || !claims.role) return null;
  if (claims.type && claims.type !== 'refresh') return null;
  if (claims.exp === null || claims.exp * 1000 <= nowMs) return null;
  return { role: claims.role, sub: claims.sub, exp: claims.exp };
}

export function isAccessTokenUnexpired(token?: string | null, nowMs: number = Date.now()): boolean {
  const claims = decodeJwtClaims(token);
  if (!claims) return false;
  if (claims.type && claims.type !== 'access') return false;
  return claims.exp !== null && claims.exp * 1000 > nowMs;
}
