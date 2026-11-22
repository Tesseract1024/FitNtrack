import { Injectable, Logger } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';

export interface NotificationInput {
  type: string;
  title: string;
  body?: string | null;
  /** Where the app should go: "program", "checkins", "client:<id>", "review:<submissionId>". */
  link?: string | null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "24 Nov" for a DATE column (stored as UTC midnight). */
export function shortDay(d: Date): string {
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** Notifications older than this are not listed (and are pruned now and then). */
const KEEP_DAYS = 60;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Best effort: a notification that fails to save is logged and never fails
   * the action that caused it (assigning a program, reviewing a check-in...).
   */
  async notify(userIds: string | string[], n: NotificationInput): Promise<void> {
    const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])].filter(Boolean);
    if (ids.length === 0) return;
    try {
      await this.prisma.notification.createMany({
        data: ids.map((userId) => ({
          userId,
          type: n.type.slice(0, 40),
          title: n.title.slice(0, 160),
          body: n.body ? n.body.slice(0, 500) : null,
          link: n.link ? n.link.slice(0, 200) : null,
        })),
      });
    } catch (e) {
      this.logger.warn(`Notification "${n.type}" not saved: ${(e as Error).message}`);
    }
  }

  /**
   * Tells every coach (admin) about something a client did. Skipped when the
   * "client" is a coach logging their own training.
   */
  async notifyCoachesAbout(clientId: string, build: (clientName: string) => NotificationInput): Promise<void> {
    try {
      const client = await this.prisma.user.findUnique({ where: { id: clientId }, select: { fullName: true, role: true } });
      if (!client || client.role !== Role.CLIENT) return;
      const coaches = await this.prisma.user.findMany({
        where: { role: Role.ADMIN, deletedAt: null, status: UserStatus.ACTIVE },
        select: { id: true },
      });
      await this.notify(
        coaches.map((c) => c.id),
        build(client.fullName),
      );
    } catch (e) {
      this.logger.warn(`Coach notification failed: ${(e as Error).message}`);
    }
  }

  // ------------------------------------------------------------ reading ---

  async list(userId: string, limit = 50) {
    const since = new Date(Date.now() - KEEP_DAYS * 86_400_000);
    const [items, unread] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where: { userId, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: Math.min(Math.max(limit, 1), 100),
        select: { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true },
      }),
      this.prisma.notification.count({ where: { userId, readAt: null, createdAt: { gte: since } } }),
    ]);
    // Occasional tidy-up so the free-tier database never fills with old rows.
    if (Math.random() < 0.05) {
      this.prisma.notification
        .deleteMany({ where: { userId, createdAt: { lt: since } } })
        .catch((e: Error) => this.logger.warn(`Prune failed: ${e.message}`));
    }
    return { items, unreadCount: unread };
  }

  async unreadCount(userId: string): Promise<{ count: number }> {
    const since = new Date(Date.now() - KEEP_DAYS * 86_400_000);
    const count = await this.prisma.notification.count({ where: { userId, readAt: null, createdAt: { gte: since } } });
    return { count };
  }

  /** Only ever touches the caller's own notifications. */
  async markRead(userId: string, id: string): Promise<void> {
    await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  }
}
