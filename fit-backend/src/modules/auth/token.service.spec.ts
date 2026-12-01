import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { hashToken } from '@/common/utils/token.util';
import { TokenService } from './token.service';

describe('TokenService.rotate (atomic refresh rotation)', () => {
  const config = {
    jwt: {
      accessSecret: 'access-secret-test',
      accessTtl: '15m',
      refreshSecret: 'refresh-secret-test',
      refreshTtl: '30d',
      impersonationTtl: '1h',
    },
  };

  function makeHarness(initialRow?: Partial<{
    id: string;
    userId: string;
    actorId: string | null;
    familyId: string;
    tokenHash: string;
    expiresAt: Date;
    revokedAt: Date | null;
    replacedById: string | null;
  }>) {
    const jwt = new JwtService();
    const rows = new Map<string, any>();
    if (initialRow?.id) {
      rows.set(initialRow.id, {
        userId: 'u1',
        actorId: null,
        familyId: 'fam-1',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        replacedById: null,
        ...initialRow,
      });
    }

    const refreshTokenDelegate = {
      findUnique: jest.fn(async ({ where }: any) => rows.get(where.id) ?? null),
      create: jest.fn(async ({ data }: any) => {
        rows.set(data.id, { ...data, revokedAt: null, replacedById: null });
        return rows.get(data.id);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = rows.get(where.id);
        if (!cur) throw new Error('Not found');
        Object.assign(cur, data);
        return cur;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const r of rows.values()) {
          if (where.id && r.id !== where.id) continue;
          if (where.familyId && r.familyId !== where.familyId) continue;
          if (where.revokedAt === null && r.revokedAt !== null) continue;
          if (where.expiresAt?.gte && r.expiresAt < where.expiresAt.gte) continue;
          Object.assign(r, data);
          count++;
        }
        return { count };
      }),
    };

    let txQueue: Promise<unknown> = Promise.resolve();
    const prisma = {
      refreshToken: refreshTokenDelegate,
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: 'u1', role: Role.CLIENT }),
      },
      $transaction: jest.fn((fn: any) => {
        const next = txQueue.then(() => fn({ refreshToken: refreshTokenDelegate }));
        txQueue = next.catch(() => undefined);
        return next;
      }),
    };

    const service = new TokenService(jwt, prisma as never, config as never);
    return { service, jwt, prisma, rows, refreshTokenDelegate };
  }

  it('atomically revokes the old token, issues a new pair in the same family, and records replacedById', async () => {
    const { service, jwt, rows, refreshTokenDelegate } = makeHarness();
    const initial = await service.issuePair({ userId: 'u1', role: Role.CLIENT }, 'fam-1');
    const oldPayload = jwt.decode(initial.refreshToken) as { jti: string };

    const res = await service.rotate(initial.refreshToken, { ipAddress: '127.0.0.1', userAgent: 'jest' });

    expect('pair' in res).toBe(true);
    if (!('pair' in res)) return;

    const newPayload = jwt.decode(res.pair.refreshToken) as { jti: string; fam: string };
    expect(newPayload.fam).toBe('fam-1');
    expect(newPayload.jti).not.toBe(oldPayload.jti);
    expect(rows.get(oldPayload.jti).revokedAt).toBeInstanceOf(Date);
    expect(rows.get(oldPayload.jti).replacedById).toBe(newPayload.jti);
    expect(rows.get(newPayload.jti).revokedAt).toBeNull();
    expect(refreshTokenDelegate.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: oldPayload.jti, revokedAt: null }),
      }),
    );
  });

  it('allows only one concurrent rotate() call to succeed and revokes the family on the losing race', async () => {
    const { service, jwt, rows } = makeHarness();
    const initial = await service.issuePair({ userId: 'u1', role: Role.CLIENT }, 'fam-race');
    const oldPayload = jwt.decode(initial.refreshToken) as { jti: string };

    // Both calls pass initial findUnique before either commits the atomic updateMany
    const [r1, r2] = await Promise.all([
      service.rotate(initial.refreshToken),
      service.rotate(initial.refreshToken),
    ]);

    const successes = [r1, r2].filter((r) => 'pair' in r);
    const reuses = [r1, r2].filter((r) => 'reuseDetected' in r && r.reuseDetected);
    expect(successes).toHaveLength(1);
    expect(reuses).toHaveLength(1);

    // Losing concurrent call revoked the entire family (including the newly issued token)
    for (const row of rows.values()) {
      expect(row.revokedAt).toBeInstanceOf(Date);
    }
    expect(rows.get(oldPayload.jti).revokedAt).toBeInstanceOf(Date);
  });

  it('revokes the family and returns reuseDetected when presenting an already-revoked token', async () => {
    const { service, jwt, rows, prisma } = makeHarness();
    const initial = await service.issuePair({ userId: 'u1', role: Role.CLIENT }, 'fam-stale');
    const oldPayload = jwt.decode(initial.refreshToken) as { jti: string };
    rows.get(oldPayload.jti).revokedAt = new Date();

    const res = await service.rotate(initial.refreshToken);
    expect(res).toEqual({ reuseDetected: true, userId: 'u1' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('revokes the family and throws UnauthorizedException if the user is inactive or deleted', async () => {
    const { service, jwt, rows, prisma } = makeHarness();
    const initial = await service.issuePair({ userId: 'u1', role: Role.CLIENT }, 'fam-inactive');
    const oldPayload = jwt.decode(initial.refreshToken) as { jti: string };
    expect(rows.get(oldPayload.jti).tokenHash).toBe(hashToken(initial.refreshToken));

    prisma.user.findFirst.mockResolvedValueOnce(null);
    await expect(service.rotate(initial.refreshToken)).rejects.toThrow(UnauthorizedException);
    expect(rows.get(oldPayload.jti).revokedAt).toBeInstanceOf(Date);
  });

  it('revokes the family and throws UnauthorizedException if the impersonating actor is inactive or non-admin', async () => {
    const { service, jwt, rows, prisma } = makeHarness();
    const initial = await service.issuePair({ userId: 'u1', role: Role.CLIENT, actorId: 'admin-1' }, 'fam-imp');
    const oldPayload = jwt.decode(initial.refreshToken) as { jti: string };

    prisma.user.findFirst
      .mockResolvedValueOnce({ id: 'u1', role: Role.CLIENT })
      .mockResolvedValueOnce(null);

    await expect(service.rotate(initial.refreshToken)).rejects.toThrow(UnauthorizedException);
    expect(rows.get(oldPayload.jti).revokedAt).toBeInstanceOf(Date);
  });
});
