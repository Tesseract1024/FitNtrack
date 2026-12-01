import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role } from '@prisma/client';
import { JwtPayload } from '@/common/auth/jwt-payload.interface';
import { ttlToSeconds } from '@/common/utils/date.util';
import { hashToken, newId } from '@/common/utils/token.util';
import { AppConfigService } from '@/config/app-config.service';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { RequestMeta } from '@/common/decorators/request-meta.decorator';
import { TokenPairResponse } from './dto/auth.dto';

interface IssueOptions {
  userId: string;
  role: Role;
  /** Admin id when issuing an impersonation session */
  actorId?: string;
  meta?: RequestMeta;
}

/**
 * Issues and rotates JWT pairs.
 *
 * Access tokens are stateless and short-lived. Refresh tokens are JWTs too,
 * but every one is recorded (hashed) in `refresh_tokens` so we can rotate
 * them, revoke them and detect reuse. Tokens in one login "family" share a
 * familyId; if a revoked token is presented, the entire family is revoked
 * because someone is holding a stolen copy.
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  async issuePair(
    opts: IssueOptions,
    familyId: string = newId(),
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<TokenPairResponse> {
    const { accessSecret, accessTtl, refreshSecret, refreshTtl, impersonationTtl } = this.config.jwt;
    const isImpersonation = Boolean(opts.actorId);

    const accessPayload: JwtPayload = {
      sub: opts.userId,
      role: opts.role,
      type: 'access',
      ...(opts.actorId ? { act: opts.actorId } : {}),
    };
    const accessExpiresIn = ttlToSeconds(isImpersonation ? impersonationTtl : accessTtl);
    const accessToken = await this.jwt.signAsync(accessPayload, {
      secret: accessSecret,
      expiresIn: accessExpiresIn,
    });

    // Impersonation sessions get a refresh token bounded by the impersonation TTL,
    // so an admin can keep browsing as the client but the session dies within the hour.
    const refreshExpiresIn = ttlToSeconds(isImpersonation ? impersonationTtl : refreshTtl);
    const jti = newId();
    const refreshPayload: JwtPayload = {
      sub: opts.userId,
      role: opts.role,
      type: 'refresh',
      fam: familyId,
      jti,
      ...(opts.actorId ? { act: opts.actorId } : {}),
    };
    const refreshToken = await this.jwt.signAsync(refreshPayload, {
      secret: refreshSecret,
      expiresIn: refreshExpiresIn,
    });

    await db.refreshToken.create({
      data: {
        id: jti,
        userId: opts.userId,
        actorId: opts.actorId,
        familyId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + refreshExpiresIn * 1000),
        userAgent: opts.meta?.userAgent?.slice(0, 512),
        ipAddress: opts.meta?.ipAddress,
      },
    });

    return { accessToken, refreshToken, expiresIn: accessExpiresIn, tokenType: 'Bearer' };
  }

  /**
   * Validates a refresh token, revokes it and returns the next pair.
   * Returns `reuseDetected: true` (after revoking the family) when a stale
   * token was presented.
   */
  async rotate(
    rawToken: string,
    meta?: RequestMeta,
  ): Promise<{ pair: TokenPairResponse; userId: string; actorId?: string } | { reuseDetected: true; userId: string }> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(rawToken, {
        secret: this.config.jwt.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (payload.type !== 'refresh' || !payload.jti || !payload.fam) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const stored = await this.prisma.refreshToken.findUnique({ where: { id: payload.jti } });
    if (!stored || stored.tokenHash !== hashToken(rawToken)) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const now = new Date();
    if (stored.revokedAt || stored.expiresAt < now) {
      // Reuse of a rotated token => compromise. Kill the family.
      await this.revokeFamily(stored.familyId);
      return { reuseDetected: true, userId: stored.userId };
    }

    const user = await this.prisma.user.findFirst({
      where: { id: stored.userId, deletedAt: null, status: 'ACTIVE' },
      select: { id: true, role: true },
    });
    if (!user) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Account is not active');
    }
    if (stored.actorId) {
      const actor = await this.prisma.user.findFirst({
        where: { id: stored.actorId, deletedAt: null, status: 'ACTIVE', role: 'ADMIN' },
        select: { id: true },
      });
      if (!actor) {
        await this.revokeFamily(stored.familyId);
        throw new UnauthorizedException('Impersonating coach account is not active');
      }
    }

    const pair = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null, expiresAt: { gte: now } },
        data: { revokedAt: now },
      });
      if (claimed.count === 0) {
        // Another concurrent request already rotated this token => treat as reuse and kill the family.
        await tx.refreshToken.updateMany({
          where: { familyId: stored.familyId, revokedAt: null },
          data: { revokedAt: now },
        });
        return null;
      }

      const nextPair = await this.issuePair(
        { userId: user.id, role: user.role, actorId: stored.actorId ?? undefined, meta },
        stored.familyId,
        tx,
      );
      const newJti = this.decodeJti(nextPair.refreshToken);
      await tx.refreshToken.update({
        where: { id: stored.id },
        data: { replacedById: newJti },
      });
      return nextPair;
    });

    if (!pair) {
      return { reuseDetected: true, userId: stored.userId };
    }

    return { pair, userId: user.id, actorId: stored.actorId ?? undefined };
  }

  async revokeByRawToken(rawToken: string, userId: string): Promise<void> {
    const jti = this.decodeJti(rawToken);
    if (!jti) return;
    await this.prisma.refreshToken.updateMany({
      where: { id: jti, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: string): Promise<number> {
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return count;
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Housekeeping: drop expired/revoked tokens older than 30 days. */
  async purgeStale(): Promise<number> {
    const cutoff = new Date(Date.now() - 30 * 86_400_000);
    const { count } = await this.prisma.refreshToken.deleteMany({
      where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] },
    });
    return count;
  }

  private decodeJti(token: string): string | undefined {
    const decoded = this.jwt.decode<JwtPayload | null>(token);
    return decoded?.jti;
  }
}
