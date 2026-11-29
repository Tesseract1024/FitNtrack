import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Role, UsernameType, UserStatus } from '@prisma/client';
import { ClientsService } from './clients.service';

describe('ClientsService delete my account', () => {
  const meta = { ipAddress: '127.0.0.1', userAgent: 'jest' };
  const admin = { id: 'a1', email: 'coach@example.com', username: 'coach', fullName: 'Coach', role: Role.ADMIN, timezone: 'UTC' };
  const me = { id: 'c1', email: 'anil@example.com', username: 'anil', fullName: 'Anil', role: Role.CLIENT, timezone: 'UTC' };
  const record = { ...me, passwordHash: 'hash', usingDefaultPassword: false, status: UserStatus.ACTIVE, deletedAt: null };

  const prisma: {
    user: Record<string, jest.Mock>;
    coachNote: Record<string, jest.Mock>;
    $transaction: jest.Mock;
  } = {
    user: {
      findFirst: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    coachNote: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn((arg: unknown): Promise<unknown> =>
      typeof arg === 'function' ? Promise.resolve((arg as (tx: unknown) => unknown)(prisma)) : Promise.all(arg as unknown[]),
    ),
  };
  const passwords = { verify: jest.fn(), hash: jest.fn((p: string) => Promise.resolve(`hash(${p})`)) };
  const tokens = { revokeAllForUser: jest.fn() };
  const audit = { log: jest.fn() };
  const notifications = { notify: jest.fn(), notifyCoachesAbout: jest.fn() };
  const service = new ClientsService(prisma as never, {} as never, tokens as never, passwords as never, audit as never, notifications as never);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((arg: unknown) =>
      typeof arg === 'function' ? Promise.resolve((arg as (tx: unknown) => unknown)(prisma)) : Promise.all(arg as unknown[]),
    );
  });

  it('needs the correct password and changes nothing otherwise', async () => {
    prisma.user.findFirst.mockResolvedValue(record);
    passwords.verify.mockResolvedValue(false);
    await expect(service.deleteMyAccount(me, 'wrong', meta)).rejects.toThrow(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(tokens.revokeAllForUser).not.toHaveBeenCalled();
  });

  it('refuses the coach account', async () => {
    prisma.user.findFirst.mockResolvedValue({ ...record, role: Role.ADMIN });
    passwords.verify.mockResolvedValue(true);
    await expect(service.deleteMyAccount({ ...me, role: Role.ADMIN }, 'pw', meta)).rejects.toThrow(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('soft-deletes exactly like Remove: hidden, signed out, username freed, nothing erased', async () => {
    prisma.user.findFirst.mockResolvedValue(record);
    passwords.verify.mockResolvedValue(true);
    await service.deleteMyAccount(me, 'pw', meta);

    const call = (prisma.user.update.mock.calls[0] as [{ where: object; data: Record<string, unknown> }])[0];
    expect(call.where).toEqual({ id: 'c1' });
    expect(call.data).toEqual({
      deletedAt: expect.any(Date) as Date,
      status: UserStatus.SUSPENDED,
      username: null,
      usernameType: UsernameType.CUSTOM,
    });
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith('c1');
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'client.self_deleted', subjectId: 'c1' }));
    expect(notifications.notifyCoachesAbout).toHaveBeenCalledWith('c1', expect.any(Function));
    // no hard delete of any kind
    expect(Object.keys(prisma.user)).not.toContain('delete');
  });

  it('re-adding the same email brings the same account back and reports it as restored', async () => {
    prisma.user.findFirst.mockImplementation(({ where }: { where: { email?: string } }) =>
      Promise.resolve(where.email ? { ...record, deletedAt: new Date(), username: null } : null),
    );
    prisma.user.findMany.mockResolvedValue([]);
    prisma.user.update.mockImplementation(({ data }: { data: object }) => Promise.resolve({ ...record, ...data }));

    const result = await service.create({ email: 'anil@example.com', fullName: 'Anil', username: 'anil' }, me, meta);

    expect(prisma.user.create).not.toHaveBeenCalled();
    const call = (prisma.user.update.mock.calls[0] as [{ where: object; data: Record<string, unknown> }])[0];
    expect(call.where).toEqual({ id: 'c1' });
    expect(call.data).toMatchObject({ deletedAt: null, status: UserStatus.ACTIVE, username: 'anil', usingDefaultPassword: true });
    expect(result.restored).toBe(true);
    expect(result.login.password).toBe('anil#713');
  });

  describe('listDeleted', () => {
    it('queries only soft-deleted CLIENT users sorted newest deletion first', async () => {
      const deletedRow = { ...record, username: null, status: UserStatus.SUSPENDED, deletedAt: new Date('2026-11-28T10:00:00Z') };
      prisma.user.findMany.mockResolvedValue([deletedRow]);
      prisma.user.count.mockResolvedValue(1);

      const res = await service.listDeleted({ search: 'anil', page: 1, pageSize: 20, skip: 0, take: 20 });

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            role: Role.CLIENT,
            deletedAt: { not: null },
            OR: [
              { fullName: { contains: 'anil', mode: 'insensitive' } },
              { email: { contains: 'anil', mode: 'insensitive' } },
              { phone: { contains: 'anil', mode: 'insensitive' } },
            ],
          },
          orderBy: [{ deletedAt: 'desc' }, { fullName: 'asc' }],
        }),
      );
      expect(res.items).toHaveLength(1);
      expect(res.meta.total).toBe(1);
    });
  });

  describe('read-only vs write guards on deleted clients', () => {
    it('rejects deleted clients by default on getById/update/setStatus/resetPassword and allows opt-in read-only getById', async () => {
      prisma.user.findFirst.mockImplementation(({ where }: { where: { deletedAt?: unknown } }) =>
        Promise.resolve(where.deletedAt === null ? null : { ...record, deletedAt: new Date(), username: null }),
      );

      await expect(service.getById('c1')).rejects.toThrow(NotFoundException);
      await expect(service.update('c1', { fullName: 'Changed' }, admin, meta)).rejects.toThrow(NotFoundException);
      await expect(service.setStatus('c1', 'ACTIVE', admin, meta)).rejects.toThrow(NotFoundException);
      await expect(service.resetPassword('c1', {}, admin, meta)).rejects.toThrow(NotFoundException);
      await expect(service.addNote('c1', { body: 'x' }, admin)).rejects.toThrow(NotFoundException);
      await expect(service.updateNote('c1', 'n1', { body: 'x' })).rejects.toThrow(NotFoundException);
      await expect(service.deleteNote('c1', 'n1')).rejects.toThrow(NotFoundException);

      const inspected = await service.getById('c1', { includeDeleted: true });
      expect(inspected.id).toBe('c1');
      prisma.coachNote.findMany.mockResolvedValue([{ id: 'n1', body: 'Kept note' }]);
      const notes = await service.listNotes('c1');
      expect(notes).toHaveLength(1);
    });
  });

  describe('restore', () => {
    const deletedUser = {
      ...record,
      username: null,
      status: UserStatus.SUSPENDED,
      deletedAt: new Date('2026-11-28T10:00:00Z'),
      passwordHash: 'existing-argon2-hash',
      usingDefaultPassword: false,
    };

    it('restores original user ID, clears deletedAt, sets ACTIVE, resolves username collision, and preserves password by default', async () => {
      prisma.user.findFirst.mockResolvedValue(deletedUser);
      prisma.user.findMany.mockResolvedValue([{ username: 'anil' }]); // 'anil' already claimed
      prisma.user.updateMany.mockResolvedValue({ count: 1 });
      prisma.user.findUniqueOrThrow.mockResolvedValue({
        ...deletedUser,
        deletedAt: null,
        status: UserStatus.ACTIVE,
        username: 'anil2',
      });

      const res = await service.restore('c1', {}, admin, meta);

      expect(passwords.hash).not.toHaveBeenCalled();
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'c1', role: Role.CLIENT, deletedAt: { not: null } },
        data: {
          deletedAt: null,
          status: UserStatus.ACTIVE,
          username: 'anil2',
          usernameType: UsernameType.CUSTOM,
        },
      });
      expect(res.id).toBe('c1');
      expect(res.deletedAt).toBeNull();
      expect(res.login).toBeNull();
      expect(res.restored).toBe(true);
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'client.restored',
          user: admin,
          subjectId: 'c1',
          entityType: 'user',
          entityId: 'c1',
          metadata: { email: 'anil@example.com', username: 'anil2', passwordReset: false },
        }),
      );
    });

    it('resets password when resetPassword=true and returns credentials', async () => {
      prisma.user.findFirst.mockResolvedValue(deletedUser);
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.updateMany.mockResolvedValue({ count: 1 });
      prisma.user.findUniqueOrThrow.mockResolvedValue({ ...deletedUser, deletedAt: null, status: UserStatus.ACTIVE, username: 'anil', usingDefaultPassword: true });

      const res = await service.restore('c1', { resetPassword: true }, admin, meta);

      expect(passwords.hash).toHaveBeenCalledWith('anil#713');
      expect(prisma.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ passwordHash: 'hash(anil#713)', usingDefaultPassword: true }),
        }),
      );
      expect(res.login).toEqual({ username: 'anil', password: 'anil#713' });
    });

    it('automatically generates a password when passwordHash is null', async () => {
      prisma.user.findFirst
        .mockResolvedValueOnce({ ...deletedUser, passwordHash: null })
        .mockResolvedValueOnce(null);
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.updateMany.mockResolvedValue({ count: 1 });
      prisma.user.findUniqueOrThrow.mockResolvedValue({ ...deletedUser, deletedAt: null, status: UserStatus.ACTIVE, username: 'anil_new', usingDefaultPassword: true });

      const res = await service.restore('c1', { username: 'anil_new' }, admin, meta);

      expect(passwords.hash).toHaveBeenCalledWith('anil_new#713');
      expect(res.login).toEqual({ username: 'anil_new', password: 'anil_new#713' });
    });

    it('rejects already-active clients, unknown/admin IDs, and taken explicit usernames', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.restore('admin-or-missing', {}, admin, meta)).rejects.toThrow(NotFoundException);

      prisma.user.findFirst.mockResolvedValue({ ...deletedUser, deletedAt: null });
      await expect(service.restore('c1', {}, admin, meta)).rejects.toThrow(BadRequestException);

      prisma.user.findFirst
        .mockResolvedValueOnce(deletedUser)
        .mockResolvedValueOnce({ id: 'other-client' }); // explicit username collision
      await expect(service.restore('c1', { username: 'taken_user' }, admin, meta)).rejects.toThrow(ConflictException);
    });

    it('handles concurrent restore race cleanly via conditional updateMany', async () => {
      prisma.user.findFirst.mockResolvedValue(deletedUser);
      prisma.user.findMany.mockResolvedValue([]);
      // Simulate request 1 succeeding (count: 1) and concurrent request 2 finding row already restored (count: 0)
      prisma.user.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
      prisma.user.findUniqueOrThrow.mockResolvedValue({ ...deletedUser, deletedAt: null, status: UserStatus.ACTIVE, username: 'anil' });

      const [r1, r2] = await Promise.allSettled([
        service.restore('c1', {}, admin, meta),
        service.restore('c1', {}, admin, meta),
      ]);

      expect(r1.status).toBe('fulfilled');
      expect(r2.status).toBe('rejected');
      expect(audit.log).toHaveBeenCalledTimes(1);
    });
  });
});
