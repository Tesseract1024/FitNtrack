import { createHash, randomBytes, randomUUID } from 'node:crypto';

/** URL-safe random secret for invitation / reset / refresh tokens. */
export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** We only ever store hashes of opaque tokens, never the token itself. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newId(): string {
  return randomUUID();
}
