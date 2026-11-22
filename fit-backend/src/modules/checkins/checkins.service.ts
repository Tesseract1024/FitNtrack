import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CheckinTemplate, Prisma, QuestionType, Role } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { paginate } from '@/common/dto/pagination.dto';
import { Paginated } from '@/common/interfaces/api-response.interface';
import { addDays, isoWeekday, parseDateOnly, toDateOnly, todayIn } from '@/common/utils/date.util';
import { AuditService } from '@/infrastructure/audit/audit.service';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { NotificationsService } from '@/infrastructure/notifications/notifications.service';
import { isOwnedPhotoPath } from '@/common/utils/photo-path.util';
import { StorageService } from '@/infrastructure/storage/storage.service';
import {
  CheckinQuestionDto,
  CreateCheckinTemplateDto,
  ListSubmissionsQueryDto,
  ReviewCheckinDto,
  SubmitCheckinDto,
  UpdateCheckinTemplateDto,
} from './dto/checkin.dto';

const templateInclude = {
  questions: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } },
  _count: { select: { assignments: true, submissions: true } },
} satisfies Prisma.CheckinTemplateInclude;

export type TemplateDetail = Prisma.CheckinTemplateGetPayload<{ include: typeof templateInclude }>;

const submissionInclude = {
  template: { select: { id: true, name: true, frequency: true } },
  client: { select: { id: true, fullName: true, avatarPath: true } },
  reviewedBy: { select: { id: true, fullName: true } },
  answers: {
    include: { question: { select: { id: true, label: true, type: true, unit: true, sortOrder: true, isMetric: true } } },
    orderBy: { question: { sortOrder: 'asc' } },
  },
} satisfies Prisma.CheckinSubmissionInclude;

export type SubmissionDetail = Prisma.CheckinSubmissionGetPayload<{ include: typeof submissionInclude }>;

/**
 * Only numeric answers can be charted over time. Typed as QuestionType[] so
 * `.includes()` accepts any QuestionType — a bare array literal would be
 * inferred as the narrow `('NUMBER' | 'SCALE')[]` and reject the argument.
 */
const METRIC_QUESTION_TYPES: QuestionType[] = [QuestionType.NUMBER, QuestionType.SCALE];

export interface MetricSeries {
  questionId: string;
  label: string;
  unit: string | null;
  points: { date: string; value: number }[];
}

export interface DueCheckin {
  template: TemplateDetail;
  forDate: string;
  submission: SubmissionDetail | null;
}

@Injectable()
export class CheckinsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------- templates ---

  listTemplates(includeInactive = false): Promise<TemplateDetail[]> {
    return this.prisma.checkinTemplate.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: templateInclude,
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  async getTemplate(id: string): Promise<TemplateDetail> {
    const t = await this.prisma.checkinTemplate.findUnique({ where: { id }, include: templateInclude });
    if (!t) throw new NotFoundException('Check-in template not found');
    return t;
  }

  async createTemplate(dto: CreateCheckinTemplateDto, admin: AuthenticatedUser): Promise<TemplateDetail> {
    this.validateTemplate(dto.frequency, dto.dueWeekday, dto.questions);
    const template = await this.prisma.checkinTemplate.create({
      data: {
        name: dto.name,
        description: dto.description,
        frequency: dto.frequency,
        dueWeekday: dto.frequency === 'WEEKLY' ? dto.dueWeekday : null,
        isDefault: dto.isDefault ?? false,
        questions: { create: dto.questions.map((q, i) => this.mapQuestion(q, i + 1)) },
      },
      include: templateInclude,
    });
    await this.audit.log({ action: 'checkin.template_created', user: admin, entityType: 'checkin_template', entityId: template.id });
    return template;
  }

  /**
   * Questions are versioned softly: questions whose id is kept are updated in
   * place, omitted ones are deactivated (answers preserved), new ones created.
   */
  async updateTemplate(id: string, dto: UpdateCheckinTemplateDto, admin: AuthenticatedUser): Promise<TemplateDetail> {
    const existing = await this.getTemplate(id);
    const frequency = dto.frequency ?? existing.frequency;
    if (dto.questions) this.validateTemplate(frequency, dto.dueWeekday ?? existing.dueWeekday ?? undefined, dto.questions);

    await this.prisma.$transaction(async (tx) => {
      await tx.checkinTemplate.update({
        where: { id },
        data: {
          name: dto.name,
          description: dto.description,
          frequency,
          dueWeekday: frequency === 'WEEKLY' ? (dto.dueWeekday ?? existing.dueWeekday) : null,
          isDefault: dto.isDefault,
          isActive: dto.isActive,
        },
      });

      if (dto.questions) {
        const keepIds = dto.questions.map((q) => q.id).filter((x): x is string => Boolean(x));
        const unknown = keepIds.filter((qid) => !existing.questions.some((q) => q.id === qid));
        if (unknown.length) throw new BadRequestException(`Unknown question id(s): ${unknown.join(', ')}`);

        // Free the sortOrder space first to avoid unique collisions mid-update
        await tx.checkinQuestion.updateMany({
          where: { templateId: id },
          data: { isActive: false },
        });
        await tx.checkinQuestion.updateMany({ where: { templateId: id }, data: { sortOrder: { increment: 1000 } } });

        for (const [i, q] of dto.questions.entries()) {
          const data = this.mapQuestion(q, i + 1);
          if (q.id) {
            await tx.checkinQuestion.update({ where: { id: q.id }, data: { ...data, isActive: true } });
          } else {
            await tx.checkinQuestion.create({ data: { ...data, templateId: id } });
          }
        }
      }
    });

    await this.audit.log({ action: 'checkin.template_updated', user: admin, entityType: 'checkin_template', entityId: id });
    return this.getTemplate(id);
  }

  async deactivateTemplate(id: string, admin: AuthenticatedUser): Promise<void> {
    await this.getTemplate(id);
    await this.prisma.checkinTemplate.update({ where: { id }, data: { isActive: false, isDefault: false } });
    await this.audit.log({ action: 'checkin.template_updated', user: admin, entityType: 'checkin_template', entityId: id, metadata: { deactivated: true } });
  }

  async assignTemplate(id: string, clientIds: string[]): Promise<{ assigned: number }> {
    await this.getTemplate(id);
    const clients = await this.prisma.user.findMany({
      where: { id: { in: clientIds }, role: Role.CLIENT, deletedAt: null },
      select: { id: true },
    });
    if (clients.length !== clientIds.length) throw new BadRequestException('One or more client ids are invalid');
    const { count } = await this.prisma.checkinTemplateAssignment.createMany({
      data: clients.map((c) => ({ templateId: id, clientId: c.id })),
      skipDuplicates: true,
    });
    return { assigned: count };
  }

  async unassignTemplate(id: string, clientId: string): Promise<void> {
    await this.prisma.checkinTemplateAssignment.deleteMany({ where: { templateId: id, clientId } });
  }

  listTemplateAssignments(id: string) {
    return this.prisma.checkinTemplateAssignment.findMany({
      where: { templateId: id },
      include: { client: { select: { id: true, fullName: true, email: true, status: true } } },
    });
  }

  // ------------------------------------------------------ client-facing ---

  /** Templates that apply to this client: defaults + explicitly assigned. */
  async templatesFor(clientId: string): Promise<TemplateDetail[]> {
    return this.prisma.checkinTemplate.findMany({
      where: { isActive: true, OR: [{ isDefault: true }, { assignments: { some: { clientId } } }] },
      include: templateInclude,
      orderBy: [{ frequency: 'asc' }, { name: 'asc' }],
    });
  }

  /**
   * What is due for the client on `date`: daily templates are due every day,
   * weekly ones on their dueWeekday (or any day if none set, keyed to the
   * Monday of that week).
   */
  async dueFor(clientId: string, timezone: string, dateStr?: string): Promise<DueCheckin[]> {
    const date = dateStr ? parseDateOnly(dateStr) : todayIn(timezone);
    const templates = await this.templatesFor(clientId);
    const due: { template: TemplateDetail; forDate: Date }[] = [];
    for (const t of templates) {
      const forDate = this.periodDate(t, date);
      if (forDate) due.push({ template: t, forDate });
    }
    if (due.length === 0) return [];

    const submissions = await this.prisma.checkinSubmission.findMany({
      where: { clientId, OR: due.map((d) => ({ templateId: d.template.id, forDate: d.forDate })) },
      include: submissionInclude,
    });
    return due.map((d) => ({
      template: d.template,
      forDate: toDateOnly(d.forDate),
      submission: submissions.find((s) => s.templateId === d.template.id && toDateOnly(s.forDate) === toDateOnly(d.forDate)) ?? null,
    }));
  }

  async submit(clientId: string, timezone: string, dto: SubmitCheckinDto): Promise<SubmissionDetail> {
    const templates = await this.templatesFor(clientId);
    const template = templates.find((t) => t.id === dto.templateId);
    if (!template) throw new BadRequestException('This check-in is not assigned to you');

    const requested = dto.forDate ? parseDateOnly(dto.forDate) : todayIn(timezone);
    const forDate = this.periodDate(template, requested) ?? requested;
    if (forDate > todayIn(timezone)) throw new BadRequestException('Cannot submit a check-in for a future date');

    // clientId is the authenticated user's id (from the JWT), never from the body.
    const answers = this.validateAnswers(template, dto.answers, clientId);

    const before = await this.prisma.checkinSubmission.findUnique({
      where: { templateId_clientId_forDate: { templateId: template.id, clientId, forDate } },
      select: { id: true },
    });
    const submission = await this.prisma.checkinSubmission.upsert({
      where: { templateId_clientId_forDate: { templateId: template.id, clientId, forDate } },
      create: {
        templateId: template.id,
        clientId,
        forDate,
        clientNotes: dto.clientNotes,
        answers: { create: answers },
      },
      update: {
        clientNotes: dto.clientNotes,
        submittedAt: new Date(),
        // Editing re-opens the review
        reviewedAt: null,
        reviewedById: null,
        coachReply: null,
        answers: { deleteMany: {}, create: answers },
      },
      include: submissionInclude,
    });
    // An edit after the first submission shows as "updated".
    const edited = before !== null;
    await this.notifications.notifyCoachesAbout(clientId, (name) => ({
      type: 'checkin_submitted',
      title: `${name} ${edited ? 'updated' : 'submitted'} ${submission.template.name}`,
      body: submission.clientNotes ? submission.clientNotes.slice(0, 200) : 'Tap to review it.',
      link: `review:${submission.id}`,
    }));
    return submission;
  }

  async mySubmissions(clientId: string, query: ListSubmissionsQueryDto): Promise<Paginated<SubmissionDetail>> {
    // Keep the DTO instance (it carries the skip/take getters) and pin the client
    query.clientId = clientId;
    return this.listSubmissions(query);
  }

  async getSubmission(id: string, clientId?: string): Promise<SubmissionDetail & { photoUrls: Record<string, string> }> {
    const s = await this.prisma.checkinSubmission.findUnique({ where: { id }, include: submissionInclude });
    if (!s || (clientId && s.clientId !== clientId)) throw new NotFoundException('Check-in not found');
    // Defence in depth: sign only check-in photos that belong to the client who
    // owns this submission. A path saved before ownership was enforced, or ever
    // pointing at someone else's file, gets no link.
    const paths = s.answers
      .map((a) => a.valuePath)
      .filter((p): p is string => Boolean(p) && isOwnedPhotoPath(p, s.clientId, ['checkin']));
    const urls = await this.storage.getSignedReadUrls(paths);
    return { ...s, photoUrls: Object.fromEntries(urls) };
  }

  // -------------------------------------------------------------- admin ---

  async listSubmissions(query: ListSubmissionsQueryDto): Promise<Paginated<SubmissionDetail>> {
    const where: Prisma.CheckinSubmissionWhereInput = {
      // Without an explicit client filter, show clients only: a coach reviewing
      // their own training check-ins would be noise in the queue.
      ...(query.clientId ? { clientId: query.clientId } : { client: { role: Role.CLIENT } }),
      ...(query.templateId ? { templateId: query.templateId } : {}),
      ...(query.unreviewed ? { reviewedAt: null } : {}),
      ...(query.from || query.to
        ? { forDate: { ...(query.from ? { gte: parseDateOnly(query.from) } : {}), ...(query.to ? { lte: parseDateOnly(query.to) } : {}) } }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.checkinSubmission.findMany({
        where,
        include: submissionInclude,
        orderBy: [{ forDate: 'desc' }, { submittedAt: 'desc' }],
        skip: query.skip,
        take: query.take,
      }),
      this.prisma.checkinSubmission.count({ where }),
    ]);
    return paginate(items, total, query);
  }

  async review(id: string, dto: ReviewCheckinDto, admin: AuthenticatedUser): Promise<SubmissionDetail> {
    const existing = await this.prisma.checkinSubmission.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Check-in not found');
    const s = await this.prisma.checkinSubmission.update({
      where: { id },
      data: { reviewedAt: new Date(), reviewedById: admin.id, coachReply: dto.coachReply },
      include: submissionInclude,
    });
    await this.audit.log({ action: 'checkin.reviewed', user: admin, subjectId: existing.clientId, entityType: 'checkin_submission', entityId: id });
    const reply = dto.coachReply?.trim();
    await this.notifications.notify(existing.clientId, {
      type: 'checkin_reviewed',
      title: 'Your coach reviewed your check-in',
      body: reply ? `"${reply.length > 180 ? `${reply.slice(0, 180)}...` : reply}"` : `${s.template.name} is reviewed.`,
      link: 'checkins',
    });
    return s;
  }

  /** Time series for every metric question the client has answered. */
  async metrics(clientId: string, from: Date, to: Date): Promise<MetricSeries[]> {
    const answers = await this.prisma.checkinAnswer.findMany({
      where: {
        valueNumber: { not: null },
        question: { isMetric: true },
        submission: { clientId, forDate: { gte: from, lte: to } },
      },
      include: { question: { select: { id: true, label: true, unit: true } }, submission: { select: { forDate: true } } },
      orderBy: { submission: { forDate: 'asc' } },
    });
    const series = new Map<string, MetricSeries>();
    for (const a of answers) {
      if (a.valueNumber === null) continue;
      let entry = series.get(a.questionId);
      if (!entry) {
        entry = { questionId: a.questionId, label: a.question.label, unit: a.question.unit, points: [] };
        series.set(a.questionId, entry);
      }
      entry.points.push({ date: toDateOnly(a.submission.forDate), value: a.valueNumber.toNumber() });
    }
    return [...series.values()];
  }

  // ------------------------------------------------------------ helpers ---

  /** The calendar date a submission on `date` is attributed to, or null if nothing is due. */
  private periodDate(t: CheckinTemplate, date: Date): Date | null {
    if (t.frequency === 'DAILY') return date;
    if (t.dueWeekday) {
      // Weekly with a due day: the submission belongs to the most recent due day on/before `date`
      const diff = (isoWeekday(date) - t.dueWeekday + 7) % 7;
      return addDays(date, -diff);
    }
    // Weekly without a fixed day: attribute to Monday of the week
    return addDays(date, -(isoWeekday(date) - 1));
  }

  private validateTemplate(frequency: string, dueWeekday: number | undefined, questions: CheckinQuestionDto[]): void {
    if (frequency === 'DAILY' && dueWeekday) {
      throw new BadRequestException('dueWeekday only applies to WEEKLY templates');
    }
    for (const q of questions) {
      if (q.type === QuestionType.SINGLE_CHOICE && (!q.options || q.options.length < 2)) {
        throw new BadRequestException(`Question "${q.label}" needs at least two options`);
      }
      if (q.isMetric && !METRIC_QUESTION_TYPES.includes(q.type)) {
        throw new BadRequestException(`Only NUMBER/SCALE questions can be metrics ("${q.label}")`);
      }
    }
  }

  private validateAnswers(
    template: TemplateDetail,
    answers: SubmitCheckinDto['answers'],
    clientId: string,
  ): Prisma.CheckinAnswerCreateWithoutSubmissionInput[] {
    const byId = new Map(template.questions.map((q) => [q.id, q]));
    const seen = new Set<string>();
    const rows: Prisma.CheckinAnswerCreateWithoutSubmissionInput[] = [];

    for (const a of answers) {
      const q = byId.get(a.questionId);
      if (!q) throw new BadRequestException(`Question ${a.questionId} is not part of this check-in`);
      if (seen.has(q.id)) throw new BadRequestException(`Duplicate answer for "${q.label}"`);
      seen.add(q.id);

      const row: Prisma.CheckinAnswerCreateWithoutSubmissionInput = { question: { connect: { id: q.id } } };
      switch (q.type) {
        case 'NUMBER':
          if (a.valueNumber === undefined) throw new BadRequestException(`"${q.label}" needs a number`);
          row.valueNumber = a.valueNumber;
          break;
        case 'SCALE':
          if (a.valueNumber === undefined || a.valueNumber < 1 || a.valueNumber > 10 || !Number.isInteger(a.valueNumber)) {
            throw new BadRequestException(`"${q.label}" needs a whole number between 1 and 10`);
          }
          row.valueNumber = a.valueNumber;
          break;
        case 'BOOLEAN':
          if (a.valueBool === undefined) throw new BadRequestException(`"${q.label}" needs yes/no`);
          row.valueBool = a.valueBool;
          break;
        case 'TEXT':
          if (!a.valueText?.trim()) throw new BadRequestException(`"${q.label}" needs text`);
          row.valueText = a.valueText.trim();
          break;
        case 'SINGLE_CHOICE':
          if (!a.valueText || !q.options.includes(a.valueText)) {
            throw new BadRequestException(`"${q.label}" must be one of: ${q.options.join(', ')}`);
          }
          row.valueText = a.valueText;
          break;
        case 'PHOTO':
          if (!a.valuePath) throw new BadRequestException(`"${q.label}" needs a photo`);
          // Only a check-in photo this client uploaded (path issued to them by
          // POST /me/photos/upload-url with purpose "checkin"). Never another
          // client's path, a progress photo, a traversal or a foreign bucket.
          if (!isOwnedPhotoPath(a.valuePath, clientId, ['checkin'])) {
            throw new BadRequestException(`"${q.label}": upload the photo first and use the path you were given`);
          }
          row.valuePath = a.valuePath;
          break;
      }
      rows.push(row);
    }

    const missing = template.questions.filter((q) => q.isRequired && !seen.has(q.id));
    if (missing.length) {
      throw new BadRequestException(`Please answer: ${missing.map((q) => q.label).join(', ')}`);
    }
    return rows;
  }

  private mapQuestion(q: CheckinQuestionDto, sortOrder: number): Prisma.CheckinQuestionCreateWithoutTemplateInput {
    return {
      sortOrder,
      label: q.label,
      helpText: q.helpText,
      type: q.type,
      options: q.options ?? [],
      unit: q.unit,
      isRequired: q.isRequired ?? true,
      isMetric: q.isMetric ?? false,
    };
  }
}
