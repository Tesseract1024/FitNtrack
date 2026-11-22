/* eslint-disable @typescript-eslint/unbound-method -- reads route metadata from controller methods, never calls them */
import { BadRequestException, ExecutionContext, ForbiddenException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Role, UserStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { RolesGuard } from '@/common/guards/roles.guard';
import { NotImpersonatingGuard } from '@/common/guards/not-impersonating.guard';
import { SendMessageDto } from './dto/message.dto';
import { AdminMessagesController, MeMessagesController } from './messages.controller';
import { cleanMessageBody, MAX_MESSAGE_CHARS, MessagesService } from './messages.service';

describe('Messages', () => {
  const A = randomUUID(); // client A (from A's JWT)
  const B = randomUUID(); // client B
  const COACH = randomUUID();

  let prisma: {
    message: { create: jest.Mock; findMany: jest.Mock; updateMany: jest.Mock; count: jest.Mock; groupBy: jest.Mock };
    user: { findFirst: jest.Mock; findMany: jest.Mock };
  };
  let service: MessagesService;

  beforeEach(() => {
    prisma = {
      message: {
        create: jest.fn((args: { data: { clientId: string; senderId: string; body: string } }) =>
          Promise.resolve({
            id: randomUUID(),
            ...args.data,
            createdAt: new Date(),
            readByClientAt: null,
            readByCoachAt: null,
            sender: { id: args.data.senderId, fullName: 'x' },
          }),
        ),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      user: { findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    };
    service = new MessagesService(prisma as never);
  });

  const createdData = () => (prisma.message.create.mock.calls[0] as [{ data: { clientId: string; senderId: string; body: string } }])[0].data;

  // ------------------------------------------------------ client isolation --

  describe('a client can only reach their own thread with the coach', () => {
    it("Client A's message goes into A's thread, sent by A", async () => {
      const m = await service.sendAsClient(A, 'Hi coach');
      expect(createdData()).toEqual({ clientId: A, senderId: A, body: 'Hi coach' });
      expect(m.fromCoach).toBe(false);
    });

    it("Client B's message goes into B's thread, never A's", async () => {
      await service.sendAsClient(B, 'Hello');
      expect(createdData().clientId).toBe(B);
    });

    it('reading lists only the caller’s thread', async () => {
      await service.listForClient(A);
      expect((prisma.message.findMany.mock.calls[0] as [{ where: { clientId: string } }])[0].where.clientId).toBe(A);
    });

    it("marking read touches only the coach's messages in the caller's thread", async () => {
      await service.markReadByClient(A);
      expect(prisma.message.updateMany).toHaveBeenCalledWith({
        where: { clientId: A, senderId: { not: A }, readByClientAt: null },
        data: { readByClientAt: expect.any(Date) as Date },
      });
    });

    it('the send body cannot name a recipient, thread or client', async () => {
      const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
      const run = (value: object) => pipe.transform(value, { type: 'body', metatype: SendMessageDto });
      await expect(run({ body: 'hi' })).resolves.toBeDefined();
      await expect(run({ body: 'hi', clientId: B })).rejects.toThrow();
      await expect(run({ body: 'hi', recipientId: B })).rejects.toThrow();
      await expect(run({ body: 'hi', threadId: B })).rejects.toThrow();
    });

    it('client routes are CLIENT-only and have no id in the path', () => {
      const r = new Reflector();
      expect(r.get<Role[]>('roles', MeMessagesController)).toEqual([Role.CLIENT]);
      expect(r.get<string>('path', MeMessagesController)).toBe('me/messages');
      for (const name of ['list', 'unread', 'send', 'read'] as const) {
        const path = r.get<string>('path', MeMessagesController.prototype[name]);
        expect(path === '/' || path === '' || path === 'unread-count' || path === 'read').toBe(true);
      }
    });

    it("a coach viewing as a client cannot send or mark read in the client's name", () => {
      const r = new Reflector();
      expect(r.get<unknown[]>(GUARDS_METADATA, MeMessagesController.prototype.send)).toContain(NotImpersonatingGuard);
      expect(r.get<unknown[]>(GUARDS_METADATA, MeMessagesController.prototype.read)).toContain(NotImpersonatingGuard);
    });

    it('a client token is refused on the coach routes (403)', () => {
      const guard = new RolesGuard(new Reflector());
      const ctx = {
        getHandler: () => AdminMessagesController.prototype.send,
        getClass: () => AdminMessagesController,
        switchToHttp: () => ({ getRequest: () => ({ user: { id: A, role: Role.CLIENT } }) }),
      } as unknown as ExecutionContext;
      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });

    it('a coach token is refused on the client routes (403)', () => {
      const guard = new RolesGuard(new Reflector());
      const ctx = {
        getHandler: () => MeMessagesController.prototype.send,
        getClass: () => MeMessagesController,
        switchToHttp: () => ({ getRequest: () => ({ user: { id: COACH, role: Role.ADMIN } }) }),
      } as unknown as ExecutionContext;
      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });
  });

  // ----------------------------------------------------------------- coach --

  describe('coach', () => {
    it('sends into the chosen client thread, as the coach', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: A, status: UserStatus.ACTIVE });
      const m = await service.sendAsCoach(COACH, A, 'Nice work 🔥');
      expect(createdData()).toEqual({ clientId: A, senderId: COACH, body: 'Nice work 🔥' });
      expect(m.fromCoach).toBe(true);
      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: A, role: Role.CLIENT, deletedAt: null } }),
      );
    });

    it('cannot message a coach account, an unknown or a removed client (404)', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.sendAsCoach(COACH, COACH, 'x')).rejects.toThrow(NotFoundException);
      expect(prisma.message.create).not.toHaveBeenCalled();
    });

    it('cannot message a suspended client or one with no login yet', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: A, status: UserStatus.SUSPENDED });
      await expect(service.sendAsCoach(COACH, A, 'x')).rejects.toThrow(BadRequestException);
      prisma.user.findFirst.mockResolvedValue({ id: A, status: UserStatus.INVITED });
      await expect(service.sendAsCoach(COACH, A, 'x')).rejects.toThrow(BadRequestException);
      expect(prisma.message.create).not.toHaveBeenCalled();
    });

    it('marking read only clears messages the client sent', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: A, status: UserStatus.ACTIVE });
      await service.markReadByCoach(A);
      expect(prisma.message.updateMany).toHaveBeenCalledWith({
        where: { clientId: A, readByCoachAt: null, sender: { role: Role.CLIENT } },
        data: { readByCoachAt: expect.any(Date) as Date },
      });
    });

    it('lists conversations with the newest first and unread counts', async () => {
      prisma.user.findMany.mockResolvedValue([
        { id: A, fullName: 'Anil', status: 'ACTIVE', username: 'anil' },
        { id: B, fullName: 'Bina', status: 'ACTIVE', username: 'bina' },
      ]);
      prisma.message.findMany.mockResolvedValue([
        { clientId: A, senderId: A, body: 'old', createdAt: new Date('2026-11-20') },
        { clientId: B, senderId: COACH, body: 'new', createdAt: new Date('2026-11-21') },
      ]);
      prisma.message.groupBy.mockResolvedValue([{ clientId: A, _count: { _all: 2 } }]);
      const list = await service.conversations();
      expect(list.map((c) => c.client.id)).toEqual([B, A]);
      expect(list[1].unread).toBe(2);
      expect(list[0].lastMessage?.fromCoach).toBe(true);
    });
  });

  // ---------------------------------------------------------------- bodies --

  describe('message text and emojis', () => {
    it.each(['💪', '👍🏽', '🇮🇳', '👨‍👩‍👧', 'Great job 💯🔥 see you Monday 🙌', 'नमस्ते 🙏'])('keeps %s exactly', (t) => {
      expect(cleanMessageBody(t)).toBe(t);
    });

    it('allows 2000 emojis (more than 2000 UTF-16 units)', () => {
      const text = '😀'.repeat(MAX_MESSAGE_CHARS);
      expect(text.length).toBe(MAX_MESSAGE_CHARS * 2);
      expect(cleanMessageBody(text)).toBe(text);
    });

    it('rejects more than 2000 characters', () => {
      expect(() => cleanMessageBody('a'.repeat(MAX_MESSAGE_CHARS + 1))).toThrow(BadRequestException);
    });

    it('rejects empty and whitespace-only messages', () => {
      expect(() => cleanMessageBody('')).toThrow(BadRequestException);
      expect(() => cleanMessageBody('  \n\t ')).toThrow(BadRequestException);
      expect(() => cleanMessageBody(undefined)).toThrow(BadRequestException);
    });

    it('removes invisible control characters but keeps line breaks', () => {
      expect(cleanMessageBody('hi\u0000 there\r\nnext\u0007')).toBe('hi there\nnext');
    });
  });
});
