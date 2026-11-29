import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PainStatus, PainTiming, Prisma, Role } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { paginate } from '@/common/dto/pagination.dto';
import { parseDateOnly, todayIn } from '@/common/utils/date.util';
import { NotificationsService } from '@/infrastructure/notifications/notifications.service';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import {
  CreatePainReportDto,
  ListPainReportsQueryDto,
  RespondPainReportDto,
} from './dto/pain-report.dto';

const painInclude = {
  exercise: { select: { id: true, name: true, muscleGroup: true } },
  session: { select: { id: true, title: true, scheduledDate: true } },
  respondedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.PainReportInclude;

@Injectable()
export class PainReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async createForClient(clientId: string, timezone: string, dto: CreatePainReportDto) {
    if (dto.sessionId) {
      const session = await this.prisma.workoutSession.findFirst({
        where: { id: dto.sessionId, clientId },
        select: { id: true },
      });
      if (!session) throw new NotFoundException('Workout session not found');
    }

    let exerciseName: string | null = null;
    if (dto.exerciseId) {
      const exercise = await this.prisma.exercise.findUnique({
        where: { id: dto.exerciseId },
        select: { id: true, name: true },
      });
      if (!exercise) throw new NotFoundException('Exercise not found');
      exerciseName = exercise.name;
    }

    const reportedDate = dto.reportedDate ? parseDateOnly(dto.reportedDate) : todayIn(timezone);

    const created = await this.prisma.painReport.create({
      data: {
        clientId,
        sessionId: dto.sessionId ?? null,
        exerciseId: dto.exerciseId ?? null,
        reportedDate,
        bodyArea: dto.bodyArea,
        severity: dto.severity,
        timing: dto.timing ?? PainTiming.DURING_WORKOUT,
        notes: dto.notes ?? null,
      },
      include: painInclude,
    });

    await this.notifications.notifyCoachesAbout(clientId, (clientName) => ({
      type: 'pain_reported',
      title: `${clientName} reported ${dto.bodyArea} discomfort (${dto.severity}/10)`,
      body: exerciseName ? `During/after ${exerciseName}${dto.notes ? `: ${dto.notes}` : ''}` : dto.notes ?? null,
      link: `client:${clientId}`,
    }));

    return created;
  }

  async listForClient(clientId: string, query: ListPainReportsQueryDto) {
    const where: Prisma.PainReportWhereInput = {
      clientId,
      ...(query.status ? { status: query.status } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.painReport.findMany({
        where,
        include: painInclude,
        orderBy: [{ status: 'asc' }, { reportedDate: 'desc' }, { createdAt: 'desc' }],
        skip: query.skip,
        take: query.take,
      }),
      this.prisma.painReport.count({ where }),
    ]);
    return paginate(items, total, query);
  }

  async resolveForClient(clientId: string, id: string) {
    const existing = await this.prisma.painReport.findFirst({ where: { id, clientId } });
    if (!existing) throw new NotFoundException('Pain report not found');
    return this.prisma.painReport.update({
      where: { id },
      data: {
        status: PainStatus.RESOLVED,
        resolvedAt: existing.resolvedAt ?? new Date(),
      },
      include: painInclude,
    });
  }

  async listForAdmin(clientId: string, query: ListPainReportsQueryDto) {
    const client = await this.prisma.user.findFirst({
      where: { id: clientId, role: Role.CLIENT },
      select: { id: true },
    });
    if (!client) throw new NotFoundException('Client not found');
    return this.listForClient(clientId, query);
  }

  async respondByAdmin(
    clientId: string,
    id: string,
    admin: AuthenticatedUser,
    dto: RespondPainReportDto,
  ) {
    const client = await this.prisma.user.findFirst({
      where: { id: clientId, role: Role.CLIENT },
      select: { id: true, deletedAt: true },
    });
    if (!client) throw new NotFoundException('Client not found');
    if (client.deletedAt) {
      throw new BadRequestException('Deleted client accounts are read-only. Restore the account first.');
    }

    const existing = await this.prisma.painReport.findFirst({ where: { id, clientId } });
    if (!existing) throw new NotFoundException('Pain report not found');

    const nextStatus = dto.status ?? existing.status;
    const resolvedAt =
      nextStatus === PainStatus.RESOLVED
        ? existing.resolvedAt ?? new Date()
        : dto.status === PainStatus.ACTIVE
          ? null
          : existing.resolvedAt;

    const updated = await this.prisma.painReport.update({
      where: { id },
      data: {
        ...(dto.coachResponse !== undefined ? { coachResponse: dto.coachResponse, respondedAt: new Date(), respondedById: admin.id } : {}),
        ...(dto.status !== undefined ? { status: nextStatus, resolvedAt } : {}),
      },
      include: painInclude,
    });

    if (dto.coachResponse) {
      await this.notifications.notify(clientId, {
        type: 'pain_response',
        title: `Coach replied to your ${existing.bodyArea} discomfort report`,
        body: dto.coachResponse,
        link: 'progress',
      });
    }

    return updated;
  }
}
