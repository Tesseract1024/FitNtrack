import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { HealthScreening, Role, ScreeningStatus } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { parseDateOnly } from '@/common/utils/date.util';
import { AuditService } from '@/infrastructure/audit/audit.service';
import { NotificationsService } from '@/infrastructure/notifications/notifications.service';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { ReviewHealthScreeningDto, SubmitHealthScreeningDto } from './dto/health-screening.dto';
import {
  CURRENT_SCREENING_FORM_VERSION,
  HEALTH_SCREENING_FORM_DEFINITION,
} from './health-screening.constants';

export interface ClientSafeScreening {
  id: string;
  formVersion: string;
  q1HeartProblems: boolean;
  q2ChestPain: boolean;
  q3DizzinessFainting: boolean;
  q4JointMuscleBack: boolean;
  q5HealthCondition: boolean;
  q6Medication: boolean;
  q7RecentSurgeryInjury: boolean;
  currentInjuriesDiscomfort: string | null;
  additionalNotes: string | null;
  confirmHonestAnswers: boolean;
  confirmInjuryRisk: boolean;
  confirmInformCoach: boolean;
  agreed: boolean;
  status: ScreeningStatus;
  submittedAt: Date;
  reviewedAt: Date | null;
  medicalClearanceRequired: boolean;
  medicalClearanceReceived: boolean;
  medicalClearanceDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class HealthScreeningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  getFormDefinition() {
    return HEALTH_SCREENING_FORM_DEFINITION;
  }

  private sanitizeForClient(row: HealthScreening): ClientSafeScreening {
    return {
      id: row.id,
      formVersion: row.formVersion,
      q1HeartProblems: row.q1HeartProblems,
      q2ChestPain: row.q2ChestPain,
      q3DizzinessFainting: row.q3DizzinessFainting,
      q4JointMuscleBack: row.q4JointMuscleBack,
      q5HealthCondition: row.q5HealthCondition,
      q6Medication: row.q6Medication,
      q7RecentSurgeryInjury: row.q7RecentSurgeryInjury,
      currentInjuriesDiscomfort: row.currentInjuriesDiscomfort,
      additionalNotes: row.additionalNotes,
      confirmHonestAnswers: row.confirmHonestAnswers,
      confirmInjuryRisk: row.confirmInjuryRisk,
      confirmInformCoach: row.confirmInformCoach,
      agreed: row.agreed,
      status: row.status,
      submittedAt: row.submittedAt,
      reviewedAt: row.reviewedAt,
      medicalClearanceRequired: row.medicalClearanceRequired,
      medicalClearanceReceived: row.medicalClearanceReceived,
      medicalClearanceDate: row.medicalClearanceDate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async isClientCleared(clientId: string): Promise<boolean> {
    const latest = await this.prisma.healthScreening.findFirst({
      where: { clientId },
      orderBy: { createdAt: 'desc' },
      select: { status: true },
    });
    return latest?.status === ScreeningStatus.CLEARED;
  }

  async getClientStatus(clientId: string) {
    const [latest, historyCount] = await Promise.all([
      this.prisma.healthScreening.findFirst({
        where: { clientId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.healthScreening.count({ where: { clientId } }),
    ]);

    const status = latest?.status ?? ScreeningStatus.PENDING;
    const canAccessDashboard = status === ScreeningStatus.CLEARED;

    return {
      required: !canAccessDashboard,
      canAccessDashboard,
      status,
      formVersion: CURRENT_SCREENING_FORM_VERSION,
      latestSubmission: latest ? this.sanitizeForClient(latest) : null,
      historyCount,
    };
  }

  async getClientHistory(clientId: string): Promise<ClientSafeScreening[]> {
    const rows = await this.prisma.healthScreening.findMany({
      where: { clientId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.sanitizeForClient(r));
  }

  async submit(clientId: string, dto: SubmitHealthScreeningDto, actor: AuthenticatedUser) {
    if (dto.agreed) {
      if (!dto.confirmHonestAnswers || !dto.confirmInjuryRisk || !dto.confirmInformCoach) {
        throw new BadRequestException(
          'Please confirm all three checkboxes before agreeing and continuing.',
        );
      }
    }

    const latest = await this.prisma.healthScreening.findFirst({
      where: { clientId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, status: true, formVersion: true },
    });

    if (
      latest &&
      latest.status === ScreeningStatus.CLEARED &&
      latest.formVersion === CURRENT_SCREENING_FORM_VERSION
    ) {
      throw new ConflictException('Health screening is already completed for the current form version.');
    }

    const hasYesAnswer =
      dto.q1HeartProblems ||
      dto.q2ChestPain ||
      dto.q3DizzinessFainting ||
      dto.q4JointMuscleBack ||
      dto.q5HealthCondition ||
      dto.q6Medication ||
      dto.q7RecentSurgeryInjury;

    let nextStatus: ScreeningStatus;
    if (!dto.agreed) {
      nextStatus = ScreeningStatus.DECLINED;
    } else if (hasYesAnswer) {
      nextStatus = ScreeningStatus.NEEDS_FOLLOW_UP;
    } else {
      nextStatus = ScreeningStatus.CLEARED;
    }

    const created = await this.prisma.$transaction(async (tx) => {
      return tx.healthScreening.create({
        data: {
          clientId,
          formVersion: CURRENT_SCREENING_FORM_VERSION,
          q1HeartProblems: dto.q1HeartProblems,
          q2ChestPain: dto.q2ChestPain,
          q3DizzinessFainting: dto.q3DizzinessFainting,
          q4JointMuscleBack: dto.q4JointMuscleBack,
          q5HealthCondition: dto.q5HealthCondition,
          q6Medication: dto.q6Medication,
          q7RecentSurgeryInjury: dto.q7RecentSurgeryInjury,
          currentInjuriesDiscomfort: dto.currentInjuriesDiscomfort ?? null,
          additionalNotes: dto.additionalNotes ?? null,
          confirmHonestAnswers: dto.confirmHonestAnswers,
          confirmInjuryRisk: dto.confirmInjuryRisk,
          confirmInformCoach: dto.confirmInformCoach,
          agreed: dto.agreed,
          status: nextStatus,
          medicalClearanceRequired: dto.agreed && hasYesAnswer,
        },
      });
    });

    await this.audit.log({
      action:
        nextStatus === ScreeningStatus.CLEARED
          ? 'health_screening.cleared'
          : nextStatus === ScreeningStatus.DECLINED
            ? 'health_screening.declined'
            : 'health_screening.flagged_follow_up',
      user: actor,
      subjectId: clientId,
      entityType: 'health_screening',
      entityId: created.id,
      metadata: {
        formVersion: CURRENT_SCREENING_FORM_VERSION,
        status: nextStatus,
        hasYesAnswer,
        agreed: dto.agreed,
      },
    });

    if (nextStatus === ScreeningStatus.NEEDS_FOLLOW_UP) {
      await this.notifications.notifyCoachesAbout(clientId, (name) => ({
        type: 'health_screening_follow_up',
        title: `Health check follow-up needed: ${name}`,
        body: `${name} answered YES to one or more health questions. Review their Health & Fitness Check before clearing.`,
        link: `clients/${clientId}`,
      }));
    } else if (nextStatus === ScreeningStatus.DECLINED) {
      await this.notifications.notifyCoachesAbout(clientId, (name) => ({
        type: 'health_screening_declined',
        title: `Health check declined: ${name}`,
        body: `${name} selected "I Don't Agree" on the Health & Fitness Check.`,
        link: `clients/${clientId}`,
      }));
    }

    return {
      required: nextStatus !== ScreeningStatus.CLEARED,
      canAccessDashboard: nextStatus === ScreeningStatus.CLEARED,
      status: nextStatus,
      submission: this.sanitizeForClient(created),
    };
  }

  // ----------------------------------------------------------- coach APIs ---

  async getCoachClientScreenings(clientId: string) {
    const client = await this.prisma.user.findFirst({
      where: { id: clientId, role: Role.CLIENT, deletedAt: null },
      select: { id: true, fullName: true },
    });
    if (!client) throw new NotFoundException('Client not found');

    const submissions = await this.prisma.healthScreening.findMany({
      where: { clientId },
      orderBy: { createdAt: 'desc' },
      include: {
        reviewedBy: { select: { id: true, fullName: true } },
      },
    });

    const latest = submissions[0] ?? null;
    return {
      clientId: client.id,
      clientName: client.fullName,
      currentStatus: latest?.status ?? ScreeningStatus.PENDING,
      latestSubmission: latest,
      history: submissions,
    };
  }

  async reviewScreening(
    screeningId: string,
    dto: ReviewHealthScreeningDto,
    admin: AuthenticatedUser,
  ) {
    if (dto.status === ScreeningStatus.PENDING) {
      throw new BadRequestException('Cannot set review status back to PENDING');
    }

    const existing = await this.prisma.healthScreening.findUnique({
      where: { id: screeningId },
    });
    if (!existing) throw new NotFoundException('Health screening submission not found');

    const updated = await this.prisma.healthScreening.update({
      where: { id: screeningId },
      data: {
        status: dto.status,
        reviewedById: admin.id,
        reviewedAt: new Date(),
        ...(dto.coachReviewNotes !== undefined ? { coachReviewNotes: dto.coachReviewNotes } : {}),
        ...(dto.medicalClearanceRequired !== undefined
          ? { medicalClearanceRequired: dto.medicalClearanceRequired }
          : {}),
        ...(dto.medicalClearanceReceived !== undefined
          ? { medicalClearanceReceived: dto.medicalClearanceReceived }
          : {}),
        ...(dto.medicalClearanceNotes !== undefined
          ? { medicalClearanceNotes: dto.medicalClearanceNotes }
          : {}),
        ...(dto.medicalClearanceDate !== undefined
          ? { medicalClearanceDate: dto.medicalClearanceDate ? parseDateOnly(dto.medicalClearanceDate) : null }
          : {}),
      },
      include: {
        reviewedBy: { select: { id: true, fullName: true } },
      },
    });

    await this.audit.log({
      action: 'health_screening.reviewed',
      user: admin,
      subjectId: existing.clientId,
      entityType: 'health_screening',
      entityId: screeningId,
      metadata: {
        previousStatus: existing.status,
        newStatus: dto.status,
        medicalClearanceRequired: updated.medicalClearanceRequired,
        medicalClearanceReceived: updated.medicalClearanceReceived,
      },
    });

    if (dto.status === ScreeningStatus.CLEARED) {
      await this.notifications.notify(existing.clientId, {
        type: 'health_screening_cleared',
        title: 'Health & Fitness Check cleared',
        body: 'Your coach reviewed your Health & Fitness Check. Your dashboard and workouts are now unlocked!',
        link: 'home',
      });
    } else if (dto.status === ScreeningStatus.AWAITING_MEDICAL_CLEARANCE) {
      await this.notifications.notify(existing.clientId, {
        type: 'health_screening_medical_clearance',
        title: 'Medical clearance requested',
        body: 'Your coach requested medical clearance before starting workouts. Check with your coach for next steps.',
        link: 'health-check',
      });
    }

    return updated;
  }
}
