import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AssignmentStatus, Prisma, ProgramKind, Role, UserStatus } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { paginate } from '@/common/dto/pagination.dto';
import { Paginated } from '@/common/interfaces/api-response.interface';
import { addDays, parseDateOnly } from '@/common/utils/date.util';
import { AuditService } from '@/infrastructure/audit/audit.service';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { NotificationsService, shortDay } from '@/infrastructure/notifications/notifications.service';
import {
  AssignProgramDto,
  AssignmentDurationUnit,
  CreateProgramDto,
  DuplicateProgramDto,
  ListProgramsQueryDto,
  ProgramDayDto,
  PushTemplateDto,
  UpdateAssignmentDto,
  UpdateProgramDto,
} from './dto/program.dto';
import { diffProgramShapes, ProgramDiff, toProgramShape } from './program-shape.util';

export const programInclude = {
  client: { select: { id: true, fullName: true } },
  sourceTemplate: { select: { id: true, name: true, version: true, archivedAt: true } },
  days: {
    orderBy: { dayNumber: 'asc' },
    include: {
      exercises: {
        orderBy: { sortOrder: 'asc' },
        include: {
          exercise: {
            select: {
              id: true,
              name: true,
              muscleGroup: true,
              equipment: true,
              youtubeVideoId: true,
              thumbnailUrl: true,
              videoUrl: true,
              archivedAt: true,
              // Lets the apps show "Workout guide (PDF)"; the file itself comes from /exercises/:id/file.
              attachmentName: true,
              attachmentMime: true,
            },
          },
        },
      },
    },
  },
  _count: { select: { assignments: { where: { status: 'ACTIVE' } } } },
} satisfies Prisma.WorkoutProgramInclude;

export type ProgramDetail = Prisma.WorkoutProgramGetPayload<{ include: typeof programInclude }>;

const programSummaryInclude = {
  client: { select: { id: true, fullName: true } },
  sourceTemplate: { select: { id: true, name: true, version: true } },
  _count: { select: { assignments: { where: { status: 'ACTIVE' } }, days: true, snapshots: true } },
} satisfies Prisma.WorkoutProgramInclude;

export type ProgramSummary = Prisma.WorkoutProgramGetPayload<{ include: typeof programSummaryInclude }>;

const assignmentInclude = {
  program: {
    select: {
      id: true,
      name: true,
      kind: true,
      goal: true,
      durationWeeks: true,
      sourceTemplateId: true,
      sourceVersion: true,
      locallyEditedAt: true,
      _count: { select: { days: true } },
    },
  },
  client: { select: { id: true, fullName: true, email: true } },
  assignedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.ProgramAssignmentInclude;

export type AssignmentDetail = Prisma.ProgramAssignmentGetPayload<{ include: typeof assignmentInclude }>;

/** One client training on a snapshot of a given template. */
export interface TemplateUsageRow {
  assignmentId: string;
  status: AssignmentStatus;
  startDate: string;
  client: { id: string; fullName: string };
  plan: { id: string; name: string; locallyEditedAt: Date | null };
  /** Template version this plan was copied from */
  sourceVersion: number | null;
  /** True when the template has been edited since the copy */
  isBehind: boolean;
  /** True when the plan's content actually differs from the template today */
  contentDiffers: boolean;
  /** Human-readable summary of what a push would change */
  pendingChanges: string;
}

export interface PushResultRow {
  clientId: string;
  fullName: string;
  planId: string;
  summary: string;
}

export interface PushResult {
  templateId: string;
  templateVersion: number;
  updated: PushResultRow[];
  unchanged: PushResultRow[];
  /** Skipped because the plan has coach edits and overwrite was not acknowledged */
  blocked: (PushResultRow & { reason: string })[];
}

@Injectable()
export class ProgramsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ----------------------------------------------------------- programs ---

  async list(query: ListProgramsQueryDto): Promise<Paginated<ProgramSummary>> {
    const where: Prisma.WorkoutProgramWhereInput = {
      ...(query.includeArchived ? {} : { archivedAt: null }),
      // Defaults to the template library; client plans are reached via the client.
      kind: query.kind ?? ProgramKind.TEMPLATE,
      ...(query.clientId ? { clientId: query.clientId } : {}),
      ...(query.sourceTemplateId ? { sourceTemplateId: query.sourceTemplateId } : {}),
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.workoutProgram.findMany({
        where,
        include: programSummaryInclude,
        orderBy: [{ updatedAt: 'desc' }],
        skip: query.skip,
        take: query.take,
      }),
      this.prisma.workoutProgram.count({ where }),
    ]);
    return paginate(items, total, query);
  }

  async getById(id: string): Promise<ProgramDetail> {
    const program = await this.prisma.workoutProgram.findUnique({ where: { id }, include: programInclude });
    if (!program) throw new NotFoundException('Program not found');
    return program;
  }

  /**
   * Creates a library TEMPLATE, or a bespoke CLIENT_PLAN when `clientId` is
   * given. A plan created this way has no source template, so template pushes
   * never touch it.
   */
  async create(dto: CreateProgramDto, admin: AuthenticatedUser): Promise<ProgramDetail> {
    this.validateDays(dto.days);
    await this.assertExercisesExist(dto.days);
    if (dto.clientId) await this.assertAssignee(dto.clientId, admin.id);

    const program = await this.prisma.workoutProgram.create({
      data: {
        kind: dto.clientId ? ProgramKind.CLIENT_PLAN : ProgramKind.TEMPLATE,
        name: dto.name,
        description: dto.description,
        goal: dto.goal,
        durationWeeks: dto.durationWeeks,
        clientId: dto.clientId,
        createdById: admin.id,
        days: { create: dto.days.map((d) => this.mapDay(d)) },
      },
      include: programInclude,
    });
    await this.audit.log({
      action: 'program.created',
      user: admin,
      subjectId: dto.clientId ?? null,
      entityType: 'program',
      entityId: program.id,
      metadata: { kind: program.kind },
    });
    return program;
  }

  /** Metadata only. Does not bump `version`: a rename changes nothing a client trains. */
  async update(id: string, dto: UpdateProgramDto, admin: AuthenticatedUser): Promise<ProgramDetail> {
    await this.getById(id);
    const program = await this.prisma.workoutProgram.update({ where: { id }, data: dto, include: programInclude });
    await this.audit.log({ action: 'program.updated', user: admin, entityType: 'program', entityId: id });
    return program;
  }

  /**
   * Replaces the whole day structure atomically.
   *
   * On a TEMPLATE this bumps `version` and affects **nobody** already assigned
   * — their plans are independent copies. On a CLIENT_PLAN it stamps
   * `locallyEditedAt` so a later template push cannot silently discard the
   * tailoring.
   *
   * Logged sessions survive either way: `program_days` are referenced with
   * ON DELETE SET NULL and every set log carries its own exerciseId.
   */
  async replaceDays(id: string, days: ProgramDayDto[], admin: AuthenticatedUser): Promise<ProgramDetail> {
    const existing = await this.getById(id);
    this.validateDays(days);
    await this.assertExercisesExist(days);

    const isTemplate = existing.kind === ProgramKind.TEMPLATE;
    await this.prisma.$transaction([
      this.prisma.programDay.deleteMany({ where: { programId: id } }),
      this.prisma.workoutProgram.update({
        where: { id },
        data: {
          days: { create: days.map((d) => this.mapDay(d)) },
          ...(isTemplate ? { version: { increment: 1 } } : { locallyEditedAt: new Date() }),
        },
      }),
    ]);

    await this.audit.log({
      action: 'program.updated',
      user: admin,
      subjectId: existing.clientId,
      entityType: 'program',
      entityId: id,
      metadata: { daysReplaced: days.length, kind: existing.kind, structural: true },
    });
    if (!isTemplate && existing.clientId) {
      await this.notifications.notify(existing.clientId, {
        type: 'program_updated',
        title: 'Your program was updated',
        body: `Your coach changed ${existing.name}. Open Workouts to see what's new.`,
        link: 'program',
      });
    }
    return this.getById(id);
  }

  /** Copies any program into a new library TEMPLATE ("save as template"). */
  async duplicateAsTemplate(id: string, dto: DuplicateProgramDto, admin: AuthenticatedUser): Promise<ProgramDetail> {
    const source = await this.getById(id);
    const copy = await this.prisma.workoutProgram.create({
      data: {
        kind: ProgramKind.TEMPLATE,
        name: dto.name?.trim() || `${source.name} (copy)`,
        description: source.description,
        goal: source.goal,
        durationWeeks: source.durationWeeks,
        createdById: admin.id,
        days: { create: this.cloneDays(source.days) },
      },
      include: programInclude,
    });
    await this.audit.log({
      action: 'program.created',
      user: admin,
      entityType: 'program',
      entityId: copy.id,
      metadata: { duplicatedFrom: id, kind: 'TEMPLATE' },
    });
    return copy;
  }

  /**
   * Archiving a TEMPLATE is always safe now: assigned clients hold their own
   * copies, so nothing they train against disappears. A CLIENT_PLAN that is
   * still actively assigned is refused.
   */
  async archive(id: string, admin: AuthenticatedUser): Promise<void> {
    const program = await this.getById(id);
    if (program.kind === ProgramKind.CLIENT_PLAN) {
      const active = await this.prisma.programAssignment.count({ where: { programId: id, status: 'ACTIVE' } });
      if (active > 0) {
        throw new BadRequestException(
          "This is a client's active plan. Complete or cancel the assignment before archiving it.",
        );
      }
    }
    await this.prisma.workoutProgram.update({ where: { id }, data: { archivedAt: new Date() } });
    await this.audit.log({ action: 'program.archived', user: admin, entityType: 'program', entityId: id });
  }

  async restore(id: string): Promise<ProgramDetail> {
    await this.getById(id);
    return this.prisma.workoutProgram.update({ where: { id }, data: { archivedAt: null }, include: programInclude });
  }

  // -------------------------------------------------------- assignments ---

  /**
   * Gives a program to a client (or every active client when `dto.assignToAll` is true).
   *
   * TEMPLATE    -> snapshots it into a brand-new CLIENT_PLAN, then assigns that,
   *                so the client is insulated from later template edits.
   * CLIENT_PLAN -> assigned directly (it already belongs to that client).
   */
  async assign(
    programId: string,
    dto: AssignProgramDto,
    admin: AuthenticatedUser,
  ): Promise<AssignmentDetail | { assignedCount: number; assignments: AssignmentDetail[] }> {
    if (dto.assignToAll) {
      return this.assignAll(programId, dto, admin);
    }
    if (!dto.clientId) {
      throw new BadRequestException('clientId is required unless assignToAll is true');
    }
    return this.assignSingle(programId, { ...dto, clientId: dto.clientId }, admin);
  }

  private async assignSingle(
    programId: string,
    dto: AssignProgramDto & { clientId: string },
    admin: AuthenticatedUser,
  ): Promise<AssignmentDetail> {
    const program = await this.getById(programId);
    if (program.archivedAt) throw new BadRequestException('Cannot assign an archived program');
    if (program.days.length === 0) throw new BadRequestException('This program has no days yet');
    if (program.kind === ProgramKind.CLIENT_PLAN && program.clientId !== dto.clientId) {
      throw new BadRequestException(
        'This plan belongs to a different client. Save it as a template first, then assign it.',
      );
    }
    await this.assertAssignee(dto.clientId, admin.id);

    const startDate = parseDateOnly(dto.startDate);
    const endDate = this.resolveEndDate(startDate, dto, null);
    if (endDate && endDate < startDate) throw new BadRequestException('endDate must be after startDate');

    const trainingWeekdays =
      dto.trainingWeekdays !== undefined ? [...dto.trainingWeekdays].sort((a, b) => a - b) : [1, 2, 3, 4, 5];

    const assignment = await this.prisma.$transaction(async (tx) => {
      if (dto.replaceActive) {
        await tx.programAssignment.updateMany({
          where: { clientId: dto.clientId, status: 'ACTIVE' },
          data: { status: 'COMPLETED', endDate: startDate },
        });
      }

      let planId = programId;
      if (program.kind === ProgramKind.TEMPLATE) {
        const plan = await tx.workoutProgram.create({
          data: {
            kind: ProgramKind.CLIENT_PLAN,
            name: dto.planName?.trim() || program.name,
            description: program.description,
            goal: program.goal,
            durationWeeks: program.durationWeeks,
            clientId: dto.clientId,
            sourceTemplateId: program.id,
            sourceVersion: program.version,
            createdById: admin.id,
            days: { create: this.cloneDays(program.days) },
          },
          select: { id: true },
        });
        planId = plan.id;
      }

      return tx.programAssignment.create({
        data: {
          programId: planId,
          clientId: dto.clientId,
          assignedById: admin.id,
          startDate,
          endDate,
          trainingWeekdays,
          notes: dto.notes,
        },
        include: assignmentInclude,
      });
    });

    await this.audit.log({
      action: 'program.assigned',
      user: admin,
      subjectId: dto.clientId,
      entityType: 'program_assignment',
      entityId: assignment.id,
      metadata: {
        sourceProgramId: programId,
        planId: assignment.programId,
        snapshotted: program.kind === ProgramKind.TEMPLATE,
        templateVersion: program.kind === ProgramKind.TEMPLATE ? program.version : null,
      },
    });
    await this.notifications.notify(dto.clientId, {
      type: 'program_assigned',
      title: `New program: ${assignment.program.name}`,
      body: `Your coach assigned you a new program. It starts ${shortDay(startDate)}. Open Workouts to see every day.`,
      link: 'program',
    });
    return assignment;
  }

  async assignAll(
    programId: string,
    dto: AssignProgramDto,
    admin: AuthenticatedUser,
  ): Promise<{ assignedCount: number; assignments: AssignmentDetail[] }> {
    const program = await this.getById(programId);
    if (program.archivedAt) throw new BadRequestException('Cannot assign an archived program');
    if (program.days.length === 0) throw new BadRequestException('This program has no days yet');
    if (program.kind !== ProgramKind.TEMPLATE) {
      throw new BadRequestException('Only library templates can be assigned to all clients');
    }

    const clients = await this.prisma.user.findMany({
      where: { role: Role.CLIENT, status: UserStatus.ACTIVE, deletedAt: null },
      select: { id: true },
      orderBy: { fullName: 'asc' },
    });
    if (clients.length === 0) {
      throw new BadRequestException('No active clients found to assign this program to');
    }

    const assignments: AssignmentDetail[] = [];
    for (const c of clients) {
      const a = await this.assignSingle(programId, { ...dto, clientId: c.id }, admin);
      assignments.push(a);
    }
    return { assignedCount: assignments.length, assignments };
  }

  async listAssignments(filter: {
    clientId?: string;
    programId?: string;
    status?: AssignmentStatus;
  }): Promise<AssignmentDetail[]> {
    return this.prisma.programAssignment.findMany({
      where: {
        ...(filter.clientId ? { clientId: filter.clientId } : {}),
        ...(filter.programId ? { programId: filter.programId } : {}),
        ...(filter.status ? { status: filter.status } : {}),
      },
      include: assignmentInclude,
      orderBy: [{ status: 'asc' }, { startDate: 'desc' }],
    });
  }

  private resolveEndDate(
    startDate: Date,
    dto: { endDate?: string | null; durationUnit?: AssignmentDurationUnit; durationCount?: number },
    fallback: Date | null,
  ): Date | null {
    if (dto.endDate === null) return null;
    if (dto.endDate) return parseDateOnly(dto.endDate);
    if (dto.durationUnit && dto.durationCount) {
      if (dto.durationUnit === AssignmentDurationUnit.WEEKLY) {
        return addDays(startDate, dto.durationCount * 7 - 1);
      }
      const targetMonthIdx = startDate.getUTCMonth() + dto.durationCount;
      const targetYear = startDate.getUTCFullYear() + Math.floor(targetMonthIdx / 12);
      const normMonth = targetMonthIdx % 12;
      const daysInTargetMonth = new Date(Date.UTC(targetYear, normMonth + 1, 0)).getUTCDate();
      const clampedDay = Math.min(startDate.getUTCDate(), daysInTargetMonth);
      const endPlusOne = new Date(Date.UTC(targetYear, normMonth, clampedDay));
      return addDays(endPlusOne, -1);
    }
    return fallback;
  }

  async updateAssignment(id: string, dto: UpdateAssignmentDto, admin: AuthenticatedUser): Promise<AssignmentDetail> {
    const existing = await this.prisma.programAssignment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Assignment not found');

    const startDate = dto.startDate ? parseDateOnly(dto.startDate) : existing.startDate;
    const endDate = this.resolveEndDate(startDate, dto, existing.endDate);
    if (endDate && endDate < startDate) throw new BadRequestException('endDate must be after startDate');

    const assignment = await this.prisma.programAssignment.update({
      where: { id },
      data: {
        startDate,
        endDate,
        trainingWeekdays: dto.trainingWeekdays?.sort((a, b) => a - b),
        status: dto.status,
        notes: dto.notes,
      },
      include: assignmentInclude,
    });
    await this.audit.log({
      action: 'program.assignment_updated',
      user: admin,
      subjectId: existing.clientId,
      entityType: 'program_assignment',
      entityId: id,
      metadata: { fields: Object.keys(dto) },
    });
    return assignment;
  }

  /** The client's current active assignment with the full plan, or null. */
  async activeAssignmentFor(clientId: string) {
    return this.prisma.programAssignment.findFirst({
      where: { clientId, status: 'ACTIVE' },
      orderBy: { startDate: 'desc' },
      include: { program: { include: programInclude } },
    });
  }

  // ------------------------------------------------ template propagation ---

  /** Who is training on a snapshot of this template, and how far they have drifted. */
  async templateUsage(templateId: string, includeCompleted = false): Promise<TemplateUsageRow[]> {
    const template = await this.assertTemplate(templateId);
    const templateShape = toProgramShape(template.days);

    const assignments = await this.prisma.programAssignment.findMany({
      where: {
        program: { sourceTemplateId: templateId },
        ...(includeCompleted ? {} : { status: AssignmentStatus.ACTIVE }),
      },
      include: {
        client: { select: { id: true, fullName: true } },
        program: { include: programInclude },
      },
      orderBy: [{ status: 'asc' }, { startDate: 'desc' }],
    });

    return assignments.map((a) => {
      const diff = diffProgramShapes(toProgramShape(a.program.days), templateShape);
      return {
        assignmentId: a.id,
        status: a.status,
        startDate: a.startDate.toISOString().slice(0, 10),
        client: a.client,
        plan: { id: a.program.id, name: a.program.name, locallyEditedAt: a.program.locallyEditedAt },
        sourceVersion: a.program.sourceVersion,
        isBehind: (a.program.sourceVersion ?? 0) < template.version,
        contentDiffers: diff.hasChanges,
        pendingChanges: diff.summary,
      };
    });
  }

  /** Full diff of what pushing this template would do to one client's plan. */
  async previewPush(templateId: string, planId: string): Promise<ProgramDiff & { templateId: string; planId: string }> {
    const template = await this.assertTemplate(templateId);
    const plan = await this.getById(planId);
    if (plan.sourceTemplateId !== templateId) {
      throw new BadRequestException('That plan was not created from this template');
    }
    const diff = diffProgramShapes(toProgramShape(plan.days), toProgramShape(template.days));
    return { ...diff, templateId, planId };
  }

  /**
   * Re-snapshots the template into selected clients' plans.
   *
   * Safety: a plan the coach has edited since it was copied is **skipped** and
   * reported in `blocked` unless `acknowledgeOverwrite` is true. Plans that
   * already match are reported in `unchanged` and left alone, so pushing twice
   * is harmless.
   */
  async pushToClients(templateId: string, dto: PushTemplateDto, admin: AuthenticatedUser): Promise<PushResult> {
    const template = await this.assertTemplate(templateId);
    if (template.archivedAt) throw new BadRequestException('Cannot push an archived template');
    const templateShape = toProgramShape(template.days);

    const assignments = await this.prisma.programAssignment.findMany({
      where: {
        status: AssignmentStatus.ACTIVE,
        program: { sourceTemplateId: templateId },
        ...(dto.clientIds?.length ? { clientId: { in: dto.clientIds } } : {}),
      },
      include: {
        client: { select: { id: true, fullName: true } },
        program: { include: programInclude },
      },
    });

    if (dto.clientIds?.length) {
      const found = new Set(assignments.map((a) => a.clientId));
      const missing = dto.clientIds.filter((id) => !found.has(id));
      if (missing.length) {
        throw new BadRequestException(
          `No active assignment from this template for client id(s): ${missing.join(', ')}`,
        );
      }
    }

    const result: PushResult = {
      templateId,
      templateVersion: template.version,
      updated: [],
      unchanged: [],
      blocked: [],
    };

    for (const a of assignments) {
      const row: PushResultRow = {
        clientId: a.clientId,
        fullName: a.client.fullName,
        planId: a.program.id,
        summary: '',
      };
      const diff = diffProgramShapes(toProgramShape(a.program.days), templateShape);

      if (!diff.hasChanges) {
        // Content already matches; re-stamp the version so drift reporting is clean.
        if ((a.program.sourceVersion ?? 0) !== template.version) {
          await this.prisma.workoutProgram.update({
            where: { id: a.program.id },
            data: { sourceVersion: template.version, locallyEditedAt: null },
          });
        }
        result.unchanged.push({ ...row, summary: 'Already up to date' });
        continue;
      }

      if (a.program.locallyEditedAt && !dto.acknowledgeOverwrite) {
        result.blocked.push({
          ...row,
          summary: diff.summary,
          reason:
            'This plan has coach edits made after it was assigned. Re-send with acknowledgeOverwrite=true to replace them.',
        });
        continue;
      }

      await this.prisma.$transaction([
        this.prisma.programDay.deleteMany({ where: { programId: a.program.id } }),
        this.prisma.workoutProgram.update({
          where: { id: a.program.id },
          data: {
            days: { create: this.cloneDays(template.days) },
            sourceVersion: template.version,
            locallyEditedAt: null,
            goal: template.goal,
            durationWeeks: template.durationWeeks,
          },
        }),
      ]);

      await this.audit.log({
        action: 'program.template_pushed',
        user: admin,
        subjectId: a.clientId,
        entityType: 'program',
        entityId: a.program.id,
        metadata: {
          templateId,
          templateVersion: template.version,
          overwroteLocalEdits: Boolean(a.program.locallyEditedAt),
          changes: diff.summary,
        },
      });
      result.updated.push({ ...row, summary: diff.summary });
    }

    for (const row of result.updated) {
      await this.notifications.notify(row.clientId, {
        type: 'program_updated',
        title: 'Your program was updated',
        body: `Your coach updated ${template.name}. Open Workouts to see what's new.`,
        link: 'program',
      });
    }
    return result;
  }

  // ------------------------------------------------------------ helpers ---

  private async assertTemplate(id: string): Promise<ProgramDetail> {
    const program = await this.getById(id);
    if (program.kind !== ProgramKind.TEMPLATE) {
      throw new BadRequestException('This endpoint only applies to library templates');
    }
    return program;
  }

  private validateDays(days: ProgramDayDto[]): void {
    const numbers = days.map((d) => d.dayNumber);
    if (new Set(numbers).size !== numbers.length) {
      throw new BadRequestException('dayNumber values must be unique within a program');
    }
    for (const day of days) {
      if (!day.isRestDay && day.exercises.length === 0) {
        throw new BadRequestException(`Day ${day.dayNumber} has no exercises; mark it as a rest day instead`);
      }
      if (day.isRestDay && day.exercises.length > 0) {
        throw new BadRequestException(`Day ${day.dayNumber} is a rest day but lists exercises`);
      }
    }
  }

  private async assertExercisesExist(days: ProgramDayDto[]): Promise<void> {
    const ids = [...new Set(days.flatMap((d) => d.exercises.map((e) => e.exerciseId)))];
    if (ids.length === 0) return;
    const found = await this.prisma.exercise.findMany({
      where: { id: { in: ids }, archivedAt: null },
      select: { id: true },
    });
    const missing = ids.filter((id) => !found.some((f) => f.id === id));
    if (missing.length) {
      throw new BadRequestException(`Unknown or archived exercise id(s): ${missing.join(', ')}`);
    }
  }

  /**
   * A program may be assigned to any client, or to the admin themselves - the
   * coach trains too and uses the client side of the app with their own account.
   */
  private async assertAssignee(userId: string, adminId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, role: true },
    });
    if (!user) throw new NotFoundException('Client not found');
    if (user.role !== Role.CLIENT && user.id !== adminId) {
      throw new BadRequestException('A program can only be assigned to a client, or to yourself');
    }
  }

  /** Deep-copies loaded days into create-input for another program. */
  private cloneDays(days: ProgramDetail['days']): Prisma.ProgramDayCreateWithoutProgramInput[] {
    return days.map((d) => ({
      dayNumber: d.dayNumber,
      name: d.name,
      notes: d.notes,
      isRestDay: d.isRestDay,
      exercises: {
        create: d.exercises.map((e) => ({
          exerciseId: e.exerciseId,
          sortOrder: e.sortOrder,
          supersetGroup: e.supersetGroup,
          targetSets: e.targetSets,
          targetReps: e.targetReps,
          targetWeightKg: e.targetWeightKg,
          targetRpe: e.targetRpe,
          restSeconds: e.restSeconds,
          tempo: e.tempo,
          notes: e.notes,
        })),
      },
    }));
  }

  private mapDay(d: ProgramDayDto): Prisma.ProgramDayCreateWithoutProgramInput {
    return {
      dayNumber: d.dayNumber,
      name: d.name,
      notes: d.notes,
      isRestDay: d.isRestDay ?? false,
      exercises: {
        create: d.exercises.map((e, index) => ({
          exerciseId: e.exerciseId,
          sortOrder: index + 1,
          supersetGroup: e.supersetGroup,
          targetSets: e.targetSets,
          targetReps: e.targetReps,
          targetWeightKg: e.targetWeightKg,
          targetRpe: e.targetRpe,
          restSeconds: e.restSeconds,
          tempo: e.tempo,
          notes: e.notes,
        })),
      },
    };
  }
}
