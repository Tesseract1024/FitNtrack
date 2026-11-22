import { BadRequestException, ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role, UsernameType, UserStatus } from '@prisma/client';
import { AppConfigService } from '@/config/app-config.service';
import { AuditService } from '@/infrastructure/audit/audit.service';
import { MailService } from '@/infrastructure/mail/mail.service';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

describe('AuthService', () => {
  let service: AuthService;
  const prisma = {
    user: { findFirst: jest.fn(), update: jest.fn(), findUniqueOrThrow: jest.fn() },
  };
  const passwords = { verify: jest.fn(), hash: jest.fn() };
  const tokens = { issuePair: jest.fn(), rotate: jest.fn(), revokeAllForUser: jest.fn() };
  const audit = { log: jest.fn() };
  const mail = { isConfigured: false };
  const config = { tokens: { inviteTtlHours: 72, passwordResetTtlMinutes: 30 } };
  const meta = { ipAddress: '127.0.0.1', userAgent: 'jest' };

  const activeUser = {
    id: 'u1',
    email: 'a@b.c',
    username: 'alice',
    usernameType: UsernameType.CUSTOM,
    usingDefaultPassword: true,
    phone: '+91 98765 43210',
    fullName: 'Alice',
    role: Role.CLIENT,
    status: UserStatus.ACTIVE,
    timezone: 'Asia/Kolkata',
    avatarPath: null,
    passwordHash: 'hash',
    deletedAt: null,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: PasswordService, useValue: passwords },
        { provide: TokenService, useValue: tokens },
        { provide: MailService, useValue: mail },
        { provide: AuditService, useValue: audit },
        { provide: AppConfigService, useValue: config },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  describe('login', () => {
    it('signs in an active user with correct credentials', async () => {
      prisma.user.findFirst.mockResolvedValue(activeUser);
      passwords.verify.mockResolvedValue(true);
      tokens.issuePair.mockResolvedValue({ accessToken: 'a', refreshToken: 'r', expiresIn: 900, tokenType: 'Bearer' });

      const result = await service.login({ identifier: 'Alice', password: 'pw' }, meta);

      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ OR: [{ email: 'alice' }, { username: 'alice' }] }) }),
      );
      expect(result.tokens.accessToken).toBe('a');
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'auth.login' }));
    });

    it('rejects unknown users with the same error as a wrong password', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      passwords.verify.mockResolvedValue(false);
      await expect(service.login({ identifier: 'ghost', password: 'pw' }, meta)).rejects.toThrow(UnauthorizedException);
      expect(passwords.verify).toHaveBeenCalled(); // constant-time-ish path
    });

    it('looks up a mobile number by its last 10 digits', async () => {
      prisma.user.findFirst.mockResolvedValue({ ...activeUser, username: '9876543210', usernameType: UsernameType.PHONE });
      passwords.verify.mockResolvedValue(true);
      tokens.issuePair.mockResolvedValue({ accessToken: 'a', refreshToken: 'r', expiresIn: 900, tokenType: 'Bearer' });

      await service.login({ identifier: '+91 98765 43210', password: 'pw' }, meta);
      expect(prisma.user.findFirst).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ OR: [{ username: '9876543210' }, { username: '+91 98765 43210' }] }) }),
      );

      await service.login({ identifier: '09876543210', password: 'pw' }, meta);
      expect(prisma.user.findFirst).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ OR: [{ username: '9876543210' }, { username: '09876543210' }] }) }),
      );
    });

    it('reports whether the default password is still in use', async () => {
      prisma.user.findFirst.mockResolvedValue(activeUser);
      passwords.verify.mockResolvedValue(true);
      tokens.issuePair.mockResolvedValue({ accessToken: 'a', refreshToken: 'r', expiresIn: 900, tokenType: 'Bearer' });
      const result = await service.login({ identifier: 'alice', password: 'alice)(713)(' }, meta);
      expect(result.user).toMatchObject({ usingDefaultPassword: true, usernameType: UsernameType.CUSTOM });
    });

    it('blocks clients who have no login yet', async () => {
      prisma.user.findFirst.mockResolvedValue({ ...activeUser, status: UserStatus.INVITED });
      passwords.verify.mockResolvedValue(true);
      await expect(service.login({ identifier: 'alice', password: 'pw' }, meta)).rejects.toThrow(ForbiddenException);
    });

    it('blocks suspended users', async () => {
      prisma.user.findFirst.mockResolvedValue({ ...activeUser, status: UserStatus.SUSPENDED });
      passwords.verify.mockResolvedValue(true);
      await expect(service.login({ identifier: 'alice', password: 'pw' }, meta)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('impersonate', () => {
    const admin = { id: 'admin', email: 'o@x.y', username: 'owner', fullName: 'Owner', role: Role.ADMIN, timezone: 'UTC' };

    it('issues a token pair acting as the client with the admin as actor', async () => {
      prisma.user.findFirst.mockResolvedValue(activeUser);
      tokens.issuePair.mockResolvedValue({ accessToken: 'a', refreshToken: 'r', expiresIn: 3600, tokenType: 'Bearer' });

      const result = await service.impersonate(admin, 'u1', meta);

      expect(tokens.issuePair).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', actorId: 'admin' }));
      expect(result.user.impersonatedBy).toEqual({ id: 'admin', fullName: 'Owner' });
      expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'auth.impersonate_start', subjectId: 'u1' }));
    });

    it('refuses nested impersonation', async () => {
      await expect(
        service.impersonate({ ...admin, role: Role.CLIENT, impersonatedBy: admin }, 'u1', meta),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('changeUsername', () => {
    const me = { id: 'u1', email: 'a@b.c', username: 'alice', fullName: 'Alice', role: Role.CLIENT, timezone: 'UTC' };
    beforeEach(() => {
      prisma.user.findFirst.mockImplementation(({ where }: { where: { id?: unknown } }) =>
        Promise.resolve(where.id === 'u1' ? activeUser : null),
      );
      prisma.user.update.mockImplementation(({ data }: { data: object }) => Promise.resolve({ ...activeUser, ...data }));
    });

    it('EMAIL uses the account email', async () => {
      const user = await service.changeUsername(me, { type: UsernameType.EMAIL }, meta);
      expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { username: 'a@b.c', usernameType: UsernameType.EMAIL } });
      expect(user.usernameType).toBe(UsernameType.EMAIL);
    });

    it('PHONE uses the last 10 digits of the mobile number', async () => {
      await service.changeUsername(me, { type: UsernameType.PHONE }, meta);
      expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { username: '9876543210', usernameType: UsernameType.PHONE } });
    });

    it('PHONE needs a mobile number on the profile', async () => {
      prisma.user.findFirst.mockResolvedValueOnce({ ...activeUser, phone: null });
      await expect(service.changeUsername(me, { type: UsernameType.PHONE }, meta)).rejects.toThrow(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses a typed username together with EMAIL or PHONE', async () => {
      await expect(service.changeUsername(me, { type: UsernameType.EMAIL, username: 'bob' }, meta)).rejects.toThrow(BadRequestException);
      await expect(service.changeUsername(me, { type: UsernameType.PHONE, username: 'bob' }, meta)).rejects.toThrow(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('CUSTOM needs a username and it must be free', async () => {
      await expect(service.changeUsername(me, { type: UsernameType.CUSTOM }, meta)).rejects.toThrow(BadRequestException);
      prisma.user.findFirst.mockImplementation(({ where }: { where: { id?: unknown } }) =>
        Promise.resolve(where.id === 'u1' ? activeUser : { id: 'someone-else' }),
      );
      await expect(service.changeUsername(me, { type: UsernameType.CUSTOM, username: 'bob' }, meta)).rejects.toThrow(ConflictException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('CUSTOM saves the chosen name and audits the change', async () => {
      await service.changeUsername(me, { type: UsernameType.CUSTOM, username: 'bob' }, meta);
      expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { username: 'bob', usernameType: UsernameType.CUSTOM } });
      expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'auth.username_changed' }));
    });
  });

  describe('changePassword', () => {
    const me = { id: 'u1', email: 'a@b.c', username: 'alice', fullName: 'Alice', role: Role.CLIENT, timezone: 'UTC' };
    it('clears the default-password flag and signs out other devices', async () => {
      prisma.user.findUniqueOrThrow.mockResolvedValue(activeUser);
      passwords.verify.mockResolvedValue(true);
      passwords.hash.mockResolvedValue('new-hash');
      await service.changePassword(me, { currentPassword: 'alice)(713)(', newPassword: 'NewPass123' }, meta);
      expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { passwordHash: 'new-hash', usingDefaultPassword: false } });
      expect(tokens.revokeAllForUser).toHaveBeenCalledWith('u1');
    });
  });

  describe('refresh', () => {
    it('surfaces reuse detection as 401 and audits it', async () => {
      tokens.rotate.mockResolvedValue({ reuseDetected: true, userId: 'u1' });
      await expect(service.refresh('stale', meta)).rejects.toThrow(UnauthorizedException);
      expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'auth.refresh_reuse_detected' }));
    });
  });
});
