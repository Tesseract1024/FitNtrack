import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { RequestMeta } from '@/common/decorators/request-meta.decorator';

export type AuditAction =
  | 'auth.login'
  | 'auth.login_failed'
  | 'auth.logout'
  | 'auth.refresh_reuse_detected'
  | 'auth.password_changed'
  | 'auth.password_reset_requested'
  | 'auth.password_reset_completed'
  | 'auth.invite_accepted'
  | 'auth.impersonate_start'
  | 'auth.username_changed'
  | 'client.invited'
  | 'client.invite_resent'
  | 'client.created'
  | 'client.updated'
  | 'client.suspended'
  | 'client.reactivated'
  | 'client.deleted'
  | 'client.self_deleted'
  | 'client.permanently_deleted'
  | 'client.exported'
  | 'client.restored'
  | 'client.password_reset_by_admin'
  | 'exercise.created'
  | 'exercise.updated'
  | 'exercise.archived'
  | 'program.created'
  | 'program.updated'
  | 'program.archived'
  | 'program.assigned'
  | 'program.template_pushed'
  | 'program.assignment_updated'
  | 'checkin.template_created'
  | 'checkin.template_updated'
  | 'checkin.reviewed'
  | 'health_screening.cleared'
  | 'health_screening.declined'
  | 'health_screening.flagged_follow_up'
  | 'health_screening.reviewed';

export interface AuditEntry {
  action: AuditAction;
  /** The authenticated request user; the real actor is derived from it. */
  user?: AuthenticatedUser | null;
  /** Explicit actor id when there is no request user (e.g. failed login). */
  actorId?: string | null;
  subjectId?: string | null;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  meta?: RequestMeta;
}

/**
 * Append-only audit trail. Never throws: a failure to write audit must not
 * fail the business operation, but it is logged loudly.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntry): Promise<void> {
    // When impersonating, the admin is the actor and the client is the subject.
    const actorId = entry.user?.impersonatedBy?.id ?? entry.user?.id ?? entry.actorId ?? null;
    const subjectId =
      entry.subjectId ?? (entry.user?.impersonatedBy ? entry.user.id : null) ?? null;

    try {
      await this.prisma.auditLog.create({
        data: {
          action: entry.action,
          actorId,
          subjectId,
          entityType: entry.entityType,
          entityId: entry.entityId,
          metadata: entry.metadata ? (entry.metadata as unknown as Prisma.InputJsonValue) : undefined,
          ipAddress: entry.meta?.ipAddress,
          userAgent: entry.meta?.userAgent?.slice(0, 512),
        },
      });
    } catch (err) {
      this.logger.error(`Audit write failed for ${entry.action}: ${(err as Error).message}`);
    }
  }
}
