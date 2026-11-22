import { BadRequestException, ConflictException } from '@nestjs/common';
import { Role, UsernameType, UserStatus } from '@prisma/client';
import { ClientsService } from './clients.service';

describe('ClientsService login setup', () => {
  const admin = { id: 'admin', email: 'o@x.y', username: 'owner', fullName: 'Owner', role: Role.ADMIN, timezone: 'UTC' };
  const meta = { ipAddress: '127.0.0.1', userAgent: 'jest' };
  const client = {
    id: 'c1',
    email: 'anil@example.com',
    username: 'anil',
    usernameType: UsernameType.CUSTOM,
    usingDefaultPassword: false,
    fullName: 'Anil',
    phone: '9876543210',
    status: UserStatus.ACTIVE,
  };

  let prisma: {
    user: Record<string, jest.Mock>;
    invitation: { updateMany: jest.Mock };
    $transaction: jest.Mock;
  };
  const passwords = { hash: jest.fn((p: string) => Promise.resolve(`hash(${p})`)) };
  const tokens = { revokeAllForUser: jest.fn() };
  const audit = { log: jest.fn() };
  const notifications = { notify: jest.fn(), notifyCoachesAbout: jest.fn() };
  let service: ClientsService;
  /** The `data` passed to the n-th prisma.user.<method> call. */
  const dataOf = (method: 'create' | 'update', n = 0) => (prisma.user[method].mock.calls[n] as [{ data: Record<string, unknown> }])[0].data;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(({ data }: { data: object }) => Promise.resolve({ id: 'new', ...data })),
        update: jest.fn(({ data }: { data: object }) => Promise.resolve({ ...client, ...data })),
      },
      invitation: { updateMany: jest.fn() },
      $transaction: jest.fn((arg: unknown) =>
        typeof arg === 'function' ? Promise.resolve((arg as (tx: unknown) => unknown)(prisma)) : Promise.all(arg as unknown[]),
      ),
    };
    service = new ClientsService(prisma as never, {} as never, tokens as never, passwords as never, audit as never, notifications as never);
  });

  describe('create', () => {
    const dto = { email: 'anil@example.com', fullName: 'Anil', username: 'anil' };

    it('creates an active client whose password is username)(713)(', async () => {
      const result = await service.create(dto, admin, meta);
      expect(passwords.hash).toHaveBeenCalledWith('anil)(713)(');
      const data = dataOf('create');
      expect(data).toMatchObject({
        username: 'anil',
        usernameType: UsernameType.CUSTOM,
        status: UserStatus.ACTIVE,
        usingDefaultPassword: true,
        passwordHash: 'hash(anil)(713)()',
        role: Role.CLIENT,
      });
      expect(result.login).toEqual({ username: 'anil', password: 'anil)(713)(' });
      expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'client.created' }));
    });

    it('refuses a username that is already taken', async () => {
      prisma.user.findFirst.mockImplementation(({ where }: { where: { username?: string } }) =>
        Promise.resolve(where.username === 'anil' ? { id: 'other' } : null),
      );
      await expect(service.create(dto, admin, meta)).rejects.toThrow(ConflictException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('refuses an email that is already used', async () => {
      prisma.user.findFirst.mockImplementation(({ where }: { where: { email?: string } }) =>
        Promise.resolve(where.email ? { id: 'other', deletedAt: null, status: UserStatus.ACTIVE } : null),
      );
      await expect(service.create(dto, admin, meta)).rejects.toThrow('A user with this email already exists');
    });

    it('refuses a phone number that belongs to someone else', async () => {
      prisma.user.findMany.mockResolvedValue([{ fullName: 'Hunar', phone: '+91 98765 43210' }]);
      await expect(service.create({ ...dto, phone: '09876543210' }, admin, meta)).rejects.toThrow(ConflictException);
    });
  });

  describe('resetPassword', () => {
    it('resets to username)(713)(, flags the default and signs the client out', async () => {
      prisma.user.findFirst.mockResolvedValue(client);
      const result = await service.resetPassword('c1', {}, admin, meta);
      expect(result).toEqual({ username: 'anil', password: 'anil)(713)(' });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { passwordHash: 'hash(anil)(713)()', usingDefaultPassword: true },
      });
      expect(tokens.revokeAllForUser).toHaveBeenCalledWith('c1');
    });

    it('uses the current username even when it is the email or mobile number', async () => {
      prisma.user.findFirst.mockResolvedValue({ ...client, username: '9876543210', usernameType: UsernameType.PHONE });
      const result = await service.resetPassword('c1', {}, admin, meta);
      expect(result).toEqual({ username: '9876543210', password: '9876543210)(713)(' });
    });

    it('needs a username for a client who has no login yet, then activates them', async () => {
      const legacy = { ...client, username: null, status: UserStatus.INVITED };
      prisma.user.findFirst.mockImplementation(({ where }: { where: { id?: unknown } }) =>
        Promise.resolve(where.id === 'c1' ? legacy : null),
      );
      await expect(service.resetPassword('c1', {}, admin, meta)).rejects.toThrow(BadRequestException);

      const result = await service.resetPassword('c1', { username: 'alam' }, admin, meta);
      expect(result).toEqual({ username: 'alam', password: 'alam)(713)(' });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: {
          passwordHash: 'hash(alam)(713)()',
          usingDefaultPassword: true,
          username: 'alam',
          usernameType: UsernameType.CUSTOM,
          status: UserStatus.ACTIVE,
        },
      });
      expect(prisma.invitation.updateMany).toHaveBeenCalled();
    });

    it('does not let the admin rename an existing username through reset', async () => {
      prisma.user.findFirst.mockResolvedValue(client);
      await expect(service.resetPassword('c1', { username: 'other' }, admin, meta)).rejects.toThrow(BadRequestException);
    });
  });

  describe('keeping the username in step with email and mobile number', () => {
    it('follows an email change when the client signs in with email', async () => {
      prisma.user.findFirst.mockImplementation(({ where }: { where: { id?: unknown } }) =>
        Promise.resolve(where.id === 'c1' ? { ...client, username: 'anil@example.com', usernameType: UsernameType.EMAIL } : null),
      );
      await service.update('c1', { email: 'new@example.com' }, admin, meta);
      expect(dataOf('update')).toMatchObject({ email: 'new@example.com', username: 'new@example.com' });
    });

    it('follows a mobile number change when the client signs in with mobile', async () => {
      prisma.user.findFirst.mockImplementation(({ where }: { where: { id?: unknown } }) =>
        Promise.resolve(where.id === 'c1' ? { ...client, username: '9876543210', usernameType: UsernameType.PHONE } : null),
      );
      await service.updateMe('c1', { phone: '+91 91234 56789' });
      expect(dataOf('update')).toMatchObject({ phone: '+91 91234 56789', username: '9123456789' });
    });

    it('will not remove the mobile number that is used to sign in', async () => {
      prisma.user.findFirst.mockImplementation(({ where }: { where: { id?: unknown } }) =>
        Promise.resolve(where.id === 'c1' ? { ...client, username: '9876543210', usernameType: UsernameType.PHONE } : null),
      );
      await expect(service.updateMe('c1', { phone: null as unknown as string })).rejects.toThrow(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('leaves a custom username alone', async () => {
      prisma.user.findFirst.mockImplementation(({ where }: { where: { id?: unknown } }) =>
        Promise.resolve(where.id === 'c1' ? client : null),
      );
      await service.update('c1', { email: 'new@example.com', phone: '9123456789' }, admin, meta);
      expect(dataOf('update')).not.toHaveProperty('username');
    });
  });
});
