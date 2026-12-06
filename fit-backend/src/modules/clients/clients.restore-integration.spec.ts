import { ExecutionContext, ForbiddenException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role, UsernameType, UserStatus } from '@prisma/client';
import { RolesGuard } from '@/common/guards/roles.guard';
import { hashToken } from '@/common/utils/token.util';
import { CheckinsService } from '../checkins/checkins.service';
import { AuthService } from '../auth/auth.service';
import { TokenService } from '../auth/token.service';
import { AdminTrackingController } from '../tracking/tracking.controller';
import { AdminWorkoutsController } from '../workouts/workouts.controller';
import { AdminClientsController } from './admin-clients.controller';
import { RestoreClientDto } from './dto/client.dto';

describe('Deleted Clients Security, Inspection & Auth Integration', () => {
  const reflector = new Reflector();
  const rolesGuard = new RolesGuard(reflector);
  const validationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  function guardCanActivate(handler: (...args: never[]) => unknown, role: Role): boolean {
    const ctx = {
      getHandler: () => handler,
      getClass: () => AdminClientsController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: 'u1', role } }),
      }),
    } as unknown as ExecutionContext;
    return rolesGuard.canActivate(ctx);
  }

  it('enforces Role.ADMIN via RolesGuard on deleted listing and restore endpoints (rejects CLIENT with 403)', () => {
    expect(() => guardCanActivate(AdminClientsController.prototype.listDeleted as never, Role.CLIENT)).toThrow(ForbiddenException);
    expect(() => guardCanActivate(AdminClientsController.prototype.restore as never, Role.CLIENT)).toThrow(ForbiddenException);
    expect(guardCanActivate(AdminClientsController.prototype.listDeleted as never, Role.ADMIN)).toBe(true);
    expect(guardCanActivate(AdminClientsController.prototype.restore as never, Role.ADMIN)).toBe(true);
  });

  it('rejects invalid usernames via RestoreClientDto validation', async () => {
    for (const badUsername of ['ab', '12345', 'has space', '-bad']) {
      await expect(
        validationPipe.transform({ username: badUsername }, { type: 'body', metatype: RestoreClientDto }),
      ).rejects.toBeDefined();
    }
    const valid = (await validationPipe.transform(
      { username: '  Priya_K ', resetPassword: true },
      { type: 'body', metatype: RestoreClientDto },
    )) as RestoreClientDto;
    expect(valid.username).toBe('priya_k');
    expect(valid.resetPassword).toBe(true);
  });

  it('passes includeDeleted=true ONLY on read-only workout & tracking endpoints and blocks POST measurements', async () => {
    const clientsMock = {
      getById: jest.fn().mockResolvedValue({ id: 'c1', timezone: 'UTC' }),
      assertClient: jest.fn().mockResolvedValue(undefined),
    };
    const workoutsMock = {
      currentProgram: jest.fn().mockResolvedValue(null),
      schedule: jest.fn().mockResolvedValue([]),
      listSessions: jest.fn().mockResolvedValue([]),
      exerciseHistory: jest.fn().mockResolvedValue({}),
    };
    const trackingMock = {
      listDailyLogs: jest.fn().mockResolvedValue([]),
      listMeasurements: jest.fn().mockResolvedValue([]),
      listPhotos: jest.fn().mockResolvedValue([]),
      weightTrend: jest.fn().mockResolvedValue({}),
      createMeasurement: jest.fn(),
    };
    const checkinsMock = { metrics: jest.fn().mockResolvedValue([]) };

    const wc = new AdminWorkoutsController(workoutsMock as never, clientsMock as never);
    const tc = new AdminTrackingController(trackingMock as never, checkinsMock as never, clientsMock as never);

    await wc.program('c1');
    await wc.schedule('c1', {});
    await wc.sessions('c1', {});
    await wc.history('c1', 'e1');
    await tc.dailyLogs('c1', {});
    await tc.measurements('c1', {});
    await tc.photos('c1', {});
    await tc.weight('c1', {});
    await tc.metrics('c1', {});

    expect(clientsMock.assertClient).toHaveBeenCalledWith('c1', { includeDeleted: true });
    expect(clientsMock.getById).toHaveBeenCalledWith('c1', { includeDeleted: true });

    // POST measurement keeps default (deletedAt: null) enforcement
    clientsMock.assertClient.mockRejectedValueOnce(new NotFoundException('Client not found'));
    await expect(tc.createMeasurement('c1', {} as never)).rejects.toThrow(NotFoundException);
    expect(clientsMock.assertClient).toHaveBeenLastCalledWith('c1');
    expect(trackingMock.createMeasurement).not.toHaveBeenCalled();
  });

  it('excludes deleted clients from the normal check-in queue while allowing explicit deleted clientId history', async () => {
    const prisma = {
      checkinSubmission: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn(),
      },
      $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
    };
    const cs = new CheckinsService(prisma as never, {} as never, {} as never, {} as never);

    // Queue (no clientId) -> must exclude deletedAt != null
    await cs.listSubmissions({ page: 1, pageSize: 20, skip: 0, take: 20 } as never);
    expect(prisma.checkinSubmission.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { client: { role: Role.CLIENT, deletedAt: null } } }),
    );

    // Explicit deleted clientId -> read-only history allowed
    await cs.listSubmissions({ clientId: 'c1', page: 1, pageSize: 20, skip: 0, take: 20 } as never);
    expect(prisma.checkinSubmission.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { clientId: 'c1', client: { role: Role.CLIENT } } }),
    );

    // Mutating review on deleted client submission -> rejected
    prisma.checkinSubmission.findUnique.mockResolvedValue({ id: 's1', clientId: 'c1', client: { deletedAt: new Date() } });
    await expect(cs.review('s1', { coachReply: 'hi' }, { id: 'a1' } as never)).rejects.toThrow(NotFoundException);
  });

  it('blocks login before restore, preserves old revoked refresh tokens, and allows login after restore', async () => {
    const meta = { ipAddress: '127.0.0.1', userAgent: 'jest' };
    const jwt = new JwtService({});
    const config = {
      jwt: {
        accessSecret: 'test-access-secret',
        refreshSecret: 'test-refresh-secret',
        accessTtl: '15m',
        refreshTtl: '30d',
        impersonationTtl: '1h',
      },
    };
    let dbDeletedAt: Date | null = new Date();
    let dbStatus: UserStatus = UserStatus.SUSPENDED;
    const revokedTokens = new Set<string>(['old-jti']);

    let oldRefreshJwt = '';
    const prisma = {
      user: {
        findFirst: jest.fn(({ where }: { where: { deletedAt?: unknown } }) => {
          if (where.deletedAt === null && dbDeletedAt !== null) return Promise.resolve(null);
          return Promise.resolve({
            id: 'c1',
            email: 'anil@example.com',
            username: dbDeletedAt ? null : 'anil',
            usernameType: UsernameType.CUSTOM,
            usingDefaultPassword: false,
            fullName: 'Anil',
            role: Role.CLIENT,
            status: dbStatus,
            timezone: 'UTC',
            avatarPath: null,
            passwordHash: 'hash',
            deletedAt: dbDeletedAt,
          });
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      refreshToken: {
        create: jest.fn().mockResolvedValue({ id: 'new-jti' }),
        findUnique: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve({
            id: where.id,
            userId: 'c1',
            familyId: 'fam1',
            tokenHash: hashToken(oldRefreshJwt),
            expiresAt: new Date(Date.now() + 86_400_000),
            revokedAt: revokedTokens.has(where.id) ? new Date() : null,
          }),
        ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const passwords = { verify: jest.fn().mockResolvedValue(true), hash: jest.fn() };
    const tokenService = new TokenService(jwt, prisma as never, config as never);
    const authService = new AuthService(
      prisma as never,
      passwords as never,
      tokenService,
      { isConfigured: false } as never,
      { log: jest.fn() } as never,
      config as never,
    );

    // 1. Deleted client cannot log in
    await expect(authService.login({ identifier: 'anil@example.com', password: 'pw' }, meta)).rejects.toThrow();

    // 2. Restore flips account active and un-deleted
    dbDeletedAt = null;
    dbStatus = UserStatus.ACTIVE;

    // 3. Previously revoked refresh token remains rejected even after restoration
    oldRefreshJwt = await jwt.signAsync(
      { sub: 'c1', role: Role.CLIENT, type: 'refresh', fam: 'fam1', jti: 'old-jti' },
      { secret: config.jwt.refreshSecret, expiresIn: 3600 },
    );
    await expect(authService.refresh(oldRefreshJwt, meta)).rejects.toThrow();
    expect(prisma.refreshToken.updateMany).toHaveBeenCalled();

    // 4. Fresh login succeeds and issues a valid new session
    const session = await authService.login({ identifier: 'anil', password: 'pw' }, meta);
    expect(session.user.id).toBe('c1');
    expect(session.tokens.accessToken).toBeTruthy();
    expect(prisma.refreshToken.create).toHaveBeenCalledTimes(1);
  });
});
