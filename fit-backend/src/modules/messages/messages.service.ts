import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';

/** Visible characters (emojis count as one each), not UTF-16 units. */
export const MAX_MESSAGE_CHARS = 2000;
const DEFAULT_PAGE = 50;

export interface MessageView {
  id: string;
  body: string;
  createdAt: Date;
  /** True when a coach wrote it, false when the client did. */
  fromCoach: boolean;
  sender: { id: string; fullName: string };
  /** When the other side read it (null = not yet). */
  readAt: Date | null;
}

export interface ThreadPage {
  messages: MessageView[]; // oldest first
  hasMore: boolean; // older messages exist
}

/**
 * Turns user text into a safe message body: unifies line endings, removes
 * invisible control characters (keeps new lines and tabs, keeps every emoji,
 * including skin tones, flags and ZWJ sequences), trims, and checks length.
 */
export function cleanMessageBody(raw: unknown): string {
  if (typeof raw !== 'string') throw new BadRequestException('Write a message first');
  const text = raw
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
  if (!text) throw new BadRequestException('Write a message first');
  if (Array.from(text).length > MAX_MESSAGE_CHARS) {
    throw new BadRequestException(`Messages can be up to ${MAX_MESSAGE_CHARS} characters`);
  }
  return text;
}

/**
 * One private thread per client, shared by the client and the coach.
 *
 * Isolation: every client method takes the client id the controller read from
 * the verified JWT and uses it as the thread. Nothing a client sends can name a
 * different thread or a recipient, so client-to-client messaging is impossible.
 */
@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------------- client --

  listForClient(clientId: string, before?: string, limit?: number): Promise<ThreadPage> {
    return this.thread(clientId, before, limit);
  }

  async sendAsClient(clientId: string, body: string): Promise<MessageView> {
    const text = cleanMessageBody(body);
    const m = await this.prisma.message.create({
      data: { clientId, senderId: clientId, body: text },
      include: { sender: { select: { id: true, fullName: true } } },
    });
    return this.view(m, clientId);
  }

  async markReadByClient(clientId: string): Promise<{ updated: number }> {
    const { count } = await this.prisma.message.updateMany({
      where: { clientId, senderId: { not: clientId }, readByClientAt: null },
      data: { readByClientAt: new Date() },
    });
    return { updated: count };
  }

  async unreadForClient(clientId: string): Promise<{ count: number }> {
    const count = await this.prisma.message.count({
      where: { clientId, senderId: { not: clientId }, readByClientAt: null },
    });
    return { count };
  }

  // ----------------------------------------------------------------- coach --

  /** Every current client with their latest message and unread count (threads with news first). */
  async conversations() {
    const clients = await this.prisma.user.findMany({
      where: { role: Role.CLIENT, deletedAt: null },
      select: { id: true, fullName: true, status: true, username: true },
      orderBy: { fullName: 'asc' },
    });
    const ids = clients.map((c) => c.id);
    const [latest, unread] = await Promise.all([
      this.prisma.message.findMany({
        where: { clientId: { in: ids } },
        distinct: ['clientId'],
        orderBy: [{ clientId: 'asc' }, { createdAt: 'desc' }],
        select: { clientId: true, senderId: true, body: true, createdAt: true },
      }),
      this.prisma.message.groupBy({
        by: ['clientId'],
        where: { clientId: { in: ids }, readByCoachAt: null, sender: { role: Role.CLIENT } },
        _count: { _all: true },
      }),
    ]);
    const lastBy = new Map(latest.map((m) => [m.clientId, m]));
    const unreadBy = new Map(unread.map((u) => [u.clientId, u._count._all]));

    return clients
      .map((c) => {
        const last = lastBy.get(c.id);
        return {
          client: c,
          lastMessage: last ? { body: last.body, createdAt: last.createdAt, fromCoach: last.senderId !== c.id } : null,
          unread: unreadBy.get(c.id) ?? 0,
        };
      })
      .sort((a, b) => {
        if (a.lastMessage && b.lastMessage) return b.lastMessage.createdAt.getTime() - a.lastMessage.createdAt.getTime();
        if (a.lastMessage) return -1;
        if (b.lastMessage) return 1;
        return a.client.fullName.localeCompare(b.client.fullName);
      });
  }

  async threadForCoach(clientId: string, before?: string, limit?: number): Promise<ThreadPage> {
    await this.assertClient(clientId);
    return this.thread(clientId, before, limit);
  }

  async sendAsCoach(coachId: string, clientId: string, body: string): Promise<MessageView> {
    const client = await this.assertClient(clientId);
    if (client.status !== UserStatus.ACTIVE) {
      throw new BadRequestException("This client can't receive messages until their account is active");
    }
    const text = cleanMessageBody(body);
    const m = await this.prisma.message.create({
      data: { clientId, senderId: coachId, body: text },
      include: { sender: { select: { id: true, fullName: true } } },
    });
    return this.view(m, clientId);
  }

  async markReadByCoach(clientId: string): Promise<{ updated: number }> {
    await this.assertClient(clientId);
    const { count } = await this.prisma.message.updateMany({
      where: { clientId, readByCoachAt: null, sender: { role: Role.CLIENT } },
      data: { readByCoachAt: new Date() },
    });
    return { updated: count };
  }

  async unreadForCoach(): Promise<{ count: number }> {
    const count = await this.prisma.message.count({
      where: { readByCoachAt: null, sender: { role: Role.CLIENT }, client: { deletedAt: null } },
    });
    return { count };
  }

  // --------------------------------------------------------------- helpers --

  private async assertClient(clientId: string) {
    const client = await this.prisma.user.findFirst({
      where: { id: clientId, role: Role.CLIENT, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!client) throw new NotFoundException('Client not found');
    return client;
  }

  private async thread(clientId: string, before?: string, limit?: number): Promise<ThreadPage> {
    const take = Math.min(Math.max(limit ?? DEFAULT_PAGE, 1), 100);
    const cursor = before ? new Date(before) : null;
    if (cursor && Number.isNaN(cursor.getTime())) throw new BadRequestException('before must be a date');
    const rows = await this.prisma.message.findMany({
      where: { clientId, ...(cursor ? { createdAt: { lt: cursor } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      include: { sender: { select: { id: true, fullName: true } } },
    });
    const hasMore = rows.length > take;
    return { messages: rows.slice(0, take).reverse().map((m) => this.view(m, clientId)), hasMore };
  }

  private view(
    m: { id: string; body: string; createdAt: Date; senderId: string; readByClientAt: Date | null; readByCoachAt: Date | null; sender: { id: string; fullName: string } },
    clientId: string,
  ): MessageView {
    const fromCoach = m.senderId !== clientId;
    return {
      id: m.id,
      body: m.body,
      createdAt: m.createdAt,
      fromCoach,
      sender: { id: m.sender.id, fullName: m.sender.fullName },
      readAt: fromCoach ? m.readByClientAt : m.readByCoachAt,
    };
  }
}
