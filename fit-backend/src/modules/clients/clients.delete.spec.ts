import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role, UsernameType, UserStatus } from '@prisma/client';
import { ClientsService } from './clients.service';

describe('ClientsService delete my account', () => {
  const meta = { ipAddress: '127.0.0.1', userAgent: 'jest' };
  const me = { id: 'c1', email: 'anil@example.com', username: 'anil', fullName: 'Anil', role: Role.CLIENT, timezone: 'UTC' };
  const record = { ...me, passwordHash: 'hash', status: UserStatus.ACTIVE, deletedAt: null };

  const prisma = { user: { findFirst: jest.fn(), update: jest.fn(), create: jest.fn(), findMany: jest.fn() }, $transaction: jest.fn() };
  const passwords = { verify: jest.fn(), hash: jest.fn((p: string) => Promise.resolve(`hash(${p})`)) };
  const tokens = { revokeAllForUser: jest.fn() };
  const audit = { log: jest.fn() };
  const notifications = { notify: jest.fn(), notifyCoachesAbout: jest.fn() };
  const service = new ClientsService(prisma as never, {} as never, tokens as never, passwords as never, audit as never, notifications as never);

  beforeEach(() => jest.clearAllMocks());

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
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => Promise.resolve(fn(prisma)));

    const result = await service.create({ email: 'anil@example.com', fullName: 'Anil', username: 'anil' }, me, meta);

    expect(prisma.user.create).not.toHaveBeenCalled();
    const call = (prisma.user.update.mock.calls[0] as [{ where: object; data: Record<string, unknown> }])[0];
    expect(call.where).toEqual({ id: 'c1' });
    expect(call.data).toMatchObject({ deletedAt: null, status: UserStatus.ACTIVE, username: 'anil', usingDefaultPassword: true });
    expect(result.restored).toBe(true);
    expect(result.login.password).toBe('anil)(713)(');
  });
});
