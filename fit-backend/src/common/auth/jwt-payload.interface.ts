import { Role } from '@prisma/client';

export type TokenType = 'access' | 'refresh';

/** Claims carried by every signed token. */
export interface JwtPayload {
  /** Subject: the user the token acts as */
  sub: string;
  role: Role;
  type: TokenType;
  /**
   * Actor: set only when an admin is impersonating `sub`. Carries the admin's
   * user id so audit trails always point at the real human.
   */
  act?: string;
  /** Refresh-token family id (refresh tokens only) */
  fam?: string;
  /** Unique token id (refresh tokens only) */
  jti?: string;
  iat?: number;
  exp?: number;
}

/** What request.user looks like after JwtAuthGuard runs. */
export interface AuthenticatedUser {
  id: string;
  email: string;
  username: string | null;
  fullName: string;
  role: Role;
  timezone: string;
  /** Present when an admin is acting as this client */
  impersonatedBy?: { id: string; email: string; fullName: string };
}
