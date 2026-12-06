import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, Role, UsernameType, UserStatus } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { RequestMeta } from '@/common/decorators/request-meta.decorator';
import { Paginated } from '@/common/interfaces/api-response.interface';
import { paginate } from '@/common/dto/pagination.dto';
import { parseDateOnly, toDateOnly } from '@/common/utils/date.util';
import { buildSuggestedUsernameBase, defaultPasswordFor, phoneKey } from '@/common/utils/login.util';
import { newId } from '@/common/utils/token.util';
import { AuditService } from '@/infrastructure/audit/audit.service';
import { NotificationsService } from '@/infrastructure/notifications/notifications.service';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { StorageService } from '@/infrastructure/storage/storage.service';
import { AuthService } from '../auth/auth.service';
import { PasswordService } from '../auth/password.service';
import { TokenService } from '../auth/token.service';
import { buildClientExportFile, type ClientExportData, type ClientExportFormat, type ExportFileResult } from './client-export.util';
import {
  ClientProfileDto,
  CoachNoteDto,
  CreateClientDto,
  ListClientsQueryDto,
  ListDeletedClientsQueryDto,
  ResetClientPasswordDto,
  RestoreClientDto,
  UpdateClientDto,
  UpdateMyProfileDto,
  UpdateMySettingsDto,
} from './dto/client.dto';

const clientSelect = {
  id: true,
  email: true,
  username: true,
  usernameType: true,
  usingDefaultPassword: true,
  fullName: true,
  phone: true,
  avatarPath: true,
  timezone: true,
  status: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  profile: true,
} satisfies Prisma.UserSelect;

export type ClientRecord = Prisma.UserGetPayload<{ select: typeof clientSelect }>;

/** What the admin passes on to the client (in person, by phone or WhatsApp). */
export interface LoginDetails {
  username: string;
  password: string;
}

export { phoneKey };

@Injectable()
export class ClientsService {
  private readonly logger = new Logger(ClientsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  // ------------------------------------------------------------- admin ---

  async list(query: ListClientsQueryDto): Promise<Paginated<ClientRecord>> {
    const where: Prisma.UserWhereInput = {
      role: Role.CLIENT,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { username: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: clientSelect,
        orderBy: [{ status: 'asc' }, { fullName: 'asc' }],
        skip: query.skip,
        take: query.take,
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginate(items, total, query);
  }

  async listDeleted(query: ListDeletedClientsQueryDto): Promise<Paginated<ClientRecord>> {
    const search = query.search?.trim();
    const where: Prisma.UserWhereInput = {
      role: Role.CLIENT,
      deletedAt: { not: null },
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: clientSelect,
        orderBy: [{ deletedAt: 'desc' }, { fullName: 'asc' }],
        skip: query.skip,
        take: query.take,
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginate(items, total, query);
  }

  async getById(clientId: string, opts: { includeDeleted?: boolean } = {}): Promise<ClientRecord> {
    const client = await this.prisma.user.findFirst({
      where: { id: clientId, role: Role.CLIENT, ...(opts.includeDeleted ? {} : { deletedAt: null }) },
      select: clientSelect,
    });
    if (!client) throw new NotFoundException('Client not found');
    return client;
  }

  /** Ensures the id belongs to a client (live by default); used by other modules. */
  async assertClient(clientId: string, opts: { includeDeleted?: boolean } = {}): Promise<void> {
    const exists = await this.prisma.user.count({
      where: { id: clientId, role: Role.CLIENT, ...(opts.includeDeleted ? {} : { deletedAt: null }) },
    });
    if (!exists) throw new NotFoundException('Client not found');
  }


  /**
   * A phone number belongs to one account. Numbers are compared by their last 10 digits so
   * "+91 98765 43210", "09876543210" and "9876543210" count as the same number.
   */
  private async assertPhoneFree(phone: string | undefined | null, exceptUserId?: string, revealOwner = true): Promise<void> {
    const key = phoneKey(phone);
    if (!key) return;
    const others = await this.prisma.user.findMany({
      where: { deletedAt: null, phone: { not: null }, ...(exceptUserId ? { id: { not: exceptUserId } } : {}) },
      select: { fullName: true, phone: true },
    });
    const owner = others.find((u) => phoneKey(u.phone) === key);
    if (owner) {
      throw new ConflictException(
        revealOwner ? `This phone number already belongs to ${owner.fullName}` : 'This phone number is already used by another account',
      );
    }
  }

  async create(
    dto: CreateClientDto,
    admin: AuthenticatedUser,
    meta: RequestMeta,
  ): Promise<ClientRecord & { login: LoginDetails; restored: boolean }> {
    const existing = await this.prisma.user.findFirst({ where: { email: dto.email } });
    if (existing && !existing.deletedAt) {
      throw new ConflictException(
        existing.status === UserStatus.INVITED
          ? 'This client already exists but has no login yet. Open their page and use Set up login.'
          : 'A user with this email already exists',
      );
    }
    await this.assertUsernameFree(dto.username, existing?.id);
    await this.assertPhoneFree(dto.phone, existing?.id);

    const password = defaultPasswordFor(dto.username);
    const passwordHash = await this.passwords.hash(password);
    const account = {
      email: dto.email,
      username: dto.username,
      usernameType: UsernameType.CUSTOM,
      passwordHash,
      usingDefaultPassword: true,
      fullName: dto.fullName,
      phone: dto.phone,
      timezone: dto.timezone ?? 'Asia/Kolkata',
      role: Role.CLIENT,
      status: UserStatus.ACTIVE,
    };

    const client = await this.withUniqueGuard(() =>
      this.prisma.$transaction(async (tx) => {
        if (existing?.deletedAt) {
          // Re-onboarding a previously removed client: bring the row back so
          // their history is kept, with a fresh login.
          return tx.user.update({
            where: { id: existing.id },
            data: {
              ...account,
              deletedAt: null,
              profile: { upsert: { create: this.mapProfile(dto.profile), update: this.mapProfile(dto.profile) } },
            },
            select: clientSelect,
          });
        }
        return tx.user.create({ data: { ...account, profile: { create: this.mapProfile(dto.profile) } }, select: clientSelect });
      }),
    );

    await this.audit.log({
      action: 'client.created',
      user: admin,
      subjectId: client.id,
      entityType: 'user',
      entityId: client.id,
      metadata: { email: client.email, username: client.username, restored: !!existing?.deletedAt },
      meta,
    });

    // restored: this email belonged to a removed or self-deleted client, whose history is back.
    return { ...client, login: { username: dto.username, password }, restored: !!existing?.deletedAt };
  }

  async update(clientId: string, dto: UpdateClientDto, admin: AuthenticatedUser, meta: RequestMeta): Promise<ClientRecord> {
    const current = await this.getById(clientId);
    if (dto.email && dto.email !== current.email) {
      const other = await this.prisma.user.findFirst({ where: { email: dto.email, id: { not: clientId } }, select: { id: true } });
      if (other) throw new ConflictException('A user with this email already exists');
    }
    await this.assertPhoneFree(dto.phone, clientId);
    const username = await this.syncedUsername(current, dto.email, dto.phone);
    const client = await this.withUniqueGuard(() =>
      this.prisma.user.update({
        where: { id: clientId },
        data: {
          fullName: dto.fullName,
          email: dto.email,
          phone: dto.phone,
          timezone: dto.timezone,
          ...(username ? { username } : {}),
          ...(dto.profile
            ? { profile: { upsert: { create: this.mapProfile(dto.profile), update: this.mapProfile(dto.profile) } } }
            : {}),
        },
        select: clientSelect,
      }),
    );
    await this.audit.log({
      action: 'client.updated',
      user: admin,
      subjectId: clientId,
      metadata: { fields: Object.keys(dto) },
      meta,
    });
    return client;
  }

  async setStatus(clientId: string, status: 'ACTIVE' | 'SUSPENDED', admin: AuthenticatedUser, meta: RequestMeta): Promise<ClientRecord> {
    const current = await this.getById(clientId);
    if (current.status === UserStatus.INVITED) {
      throw new BadRequestException('This client has no login yet. Set one up with Reset password first.');
    }
    const client = await this.prisma.user.update({
      where: { id: clientId },
      data: { status },
      select: clientSelect,
    });
    if (status === 'SUSPENDED') await this.tokens.revokeAllForUser(clientId);
    await this.audit.log({
      action: status === 'SUSPENDED' ? 'client.suspended' : 'client.reactivated',
      user: admin,
      subjectId: clientId,
      meta,
    });
    return client;
  }

  /** Soft delete: account disappears from the app immediately, data is kept. */
  async remove(clientId: string, admin: AuthenticatedUser, meta: RequestMeta): Promise<void> {
    await this.getById(clientId);
    await this.softDelete(clientId);
    await this.audit.log({ action: 'client.deleted', user: admin, subjectId: clientId, meta });
  }

  /**
   * "Delete my account" from the app. Does exactly what the admin's Remove
   * does: the account disappears and cannot sign in, but nothing is erased, so
   * the coach can restore or permanently delete it. Confirmed by typing DELETE.
   */
  async deleteMyAccount(user: AuthenticatedUser, confirmation: string, meta: RequestMeta): Promise<void> {
    const record = await this.prisma.user.findFirst({ where: { id: user.id, deletedAt: null } });
    if (!record) throw new NotFoundException('Account not found');
    if (record.role !== Role.CLIENT) {
      throw new ForbiddenException('The coach account cannot be deleted from the app');
    }
    if (confirmation.trim() !== 'DELETE') {
      throw new BadRequestException('Type DELETE to confirm');
    }

    await this.notifications.notifyCoachesAbout(record.id, (name) => ({
      type: 'client_deleted_account',
      title: `${name} deleted their account`,
      body: 'Their history is kept. Add them again with the same email to restore it.',
      link: null,
    }));
    await this.softDelete(record.id);
    await this.audit.log({ action: 'client.self_deleted', user, subjectId: record.id, meta });
  }

  /** Shared by Remove and Delete my account: hide, sign out everywhere, free the username. History is kept. */
  private async softDelete(clientId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: clientId },
      data: { deletedAt: new Date(), status: UserStatus.SUSPENDED, username: null, usernameType: UsernameType.CUSTOM },
    });
    await this.tokens.revokeAllForUser(clientId);
  }

  /**
   * Restores a soft-deleted client in place, preserving user ID and all
   * historical records and photos. Atomic conditional update prevents concurrent
   * restore races.
   */
  async restore(
    clientId: string,
    dto: RestoreClientDto,
    admin: AuthenticatedUser,
    meta: RequestMeta,
  ): Promise<ClientRecord & { login: LoginDetails | null; restored: true }> {
    const existing = await this.prisma.user.findFirst({
      where: { id: clientId, role: Role.CLIENT },
    });
    if (!existing) throw new NotFoundException('Client not found');
    if (!existing.deletedAt) throw new BadRequestException('This client account is already active');

    const { client, username, generatedPassword, passwordReset } = await this.withUniqueGuard(() =>
      this.prisma.$transaction(async (tx) => {
        const resolvedUsername = await this.resolveRestoredUsername(
          tx,
          clientId,
          existing.fullName,
          existing.email,
          dto.username,
        );
        const shouldResetPassword = Boolean(dto.resetPassword) || !existing.passwordHash;
        const rawPassword = shouldResetPassword ? defaultPasswordFor(resolvedUsername) : null;
        const passwordHash = rawPassword ? await this.passwords.hash(rawPassword) : undefined;

        const updated = await tx.user.updateMany({
          where: { id: clientId, role: Role.CLIENT, deletedAt: { not: null } },
          data: {
            deletedAt: null,
            status: UserStatus.ACTIVE,
            username: resolvedUsername,
            usernameType: UsernameType.CUSTOM,
            ...(passwordHash ? { passwordHash, usingDefaultPassword: true } : {}),
          },
        });
        if (updated.count === 0) {
          throw new BadRequestException('This client account is already active');
        }

        const restoredClient = await tx.user.findUniqueOrThrow({
          where: { id: clientId },
          select: clientSelect,
        });
        return {
          client: restoredClient,
          username: resolvedUsername,
          generatedPassword: rawPassword,
          passwordReset: shouldResetPassword,
        };
      }),
    );

    await this.audit.log({
      action: 'client.restored',
      user: admin,
      subjectId: client.id,
      entityType: 'user',
      entityId: client.id,
      metadata: {
        email: client.email,
        username,
        passwordReset,
      },
      meta,
    });

    return {
      ...client,
      login: generatedPassword ? { username, password: generatedPassword } : null,
      restored: true,
    };
  }

  /**
   * Permanently deletes a client (active or soft-deleted) and all cascading
   * records from the database, plus any stored photos in Supabase Storage.
   */
  async permanentDelete(clientId: string, admin: AuthenticatedUser, meta: RequestMeta): Promise<void> {
    const existing = await this.prisma.user.findFirst({
      where: { id: clientId, role: Role.CLIENT },
      select: { id: true, email: true, fullName: true },
    });
    if (!existing) throw new NotFoundException('Client not found');

    const [photos, checkinFiles] = await Promise.all([
      this.prisma.progressPhoto.findMany({ where: { clientId }, select: { storagePath: true } }),
      this.prisma.checkinAnswer.findMany({
        where: { submission: { clientId }, valuePath: { not: null } },
        select: { valuePath: true },
      }),
    ]);

    const paths = [
      ...photos.map((p) => p.storagePath),
      ...checkinFiles.map((a) => a.valuePath).filter((p): p is string => Boolean(p)),
    ];

    await this.prisma.$transaction(async (tx) => {
      await tx.user.delete({ where: { id: clientId } });
    });

    if (paths.length > 0 && this.storage) {
      await this.storage.remove(paths).catch((err) => {
        this.logger.warn(`Failed to clean up storage files for deleted client ${clientId}: ${err}`);
      });
    }

    await this.audit.log({
      action: 'client.permanently_deleted',
      user: admin,
      entityType: 'user',
      entityId: clientId,
      metadata: { email: existing.email, fullName: existing.fullName },
      meta,
    });
  }

  /** Exports all client data (active or deleted) in pdf, xlsx, docx, or csv format. */
  async exportData(
    clientId: string,
    rawFormat: string,
    admin: AuthenticatedUser,
    meta: RequestMeta,
  ): Promise<ExportFileResult> {
    const normalized = rawFormat.trim().toLowerCase();
    const format: ClientExportFormat | null =
      normalized === 'excel'
        ? 'xlsx'
        : normalized === 'word'
          ? 'docx'
          : normalized === 'pdf' || normalized === 'xlsx' || normalized === 'docx' || normalized === 'csv'
            ? normalized
            : null;
    if (!format) {
      throw new BadRequestException('Invalid export format. Use pdf, xlsx, docx, or csv.');
    }

    const client = await this.getById(clientId, { includeDeleted: true });
    const [assignment, sessions, measurements, dailyLogs, checkins, painReports, coachNotes] = await Promise.all([
      this.prisma.programAssignment.findFirst({
        where: { clientId, status: 'ACTIVE' },
        orderBy: { startDate: 'desc' },
        select: { startDate: true, trainingWeekdays: true, program: { select: { name: true } } },
      }),
      this.prisma.workoutSession.findMany({
        where: { clientId },
        orderBy: [{ scheduledDate: 'desc' }, { startedAt: 'desc' }],
        take: 500,
        include: {
          sets: {
            where: { completed: true },
            select: { isWarmup: true, weightKg: true, reps: true },
          },
        },
      }),
      this.prisma.bodyMeasurement.findMany({
        where: { clientId },
        orderBy: { measuredAt: 'desc' },
        take: 500,
      }),
      this.prisma.dailyLog.findMany({
        where: { clientId },
        orderBy: { logDate: 'desc' },
        take: 500,
      }),
      this.prisma.checkinSubmission.findMany({
        where: { clientId },
        orderBy: { submittedAt: 'desc' },
        take: 250,
        include: { template: { select: { name: true } } },
      }),
      this.prisma.painReport.findMany({
        where: { clientId },
        orderBy: { reportedDate: 'desc' },
        take: 250,
        include: { exercise: { select: { name: true } } },
      }),
      this.prisma.coachNote.findMany({
        where: { clientId },
        orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
        take: 250,
        include: { author: { select: { fullName: true } } },
      }),
    ]);

    const numVal = (d: Prisma.Decimal | number | null | undefined): number | null =>
      d === null || d === undefined ? null : typeof d === 'number' ? d : d.toNumber();

    const exportData: ClientExportData = {
      exportedAt: new Date().toISOString(),
      client: {
        id: client.id,
        fullName: client.fullName,
        email: client.email,
        phone: client.phone,
        username: client.username,
        status: client.status,
        timezone: client.timezone,
        createdAt: client.createdAt.toISOString(),
        deletedAt: client.deletedAt ? client.deletedAt.toISOString() : null,
        profile: client.profile
          ? {
              dateOfBirth: client.profile.dateOfBirth ? toDateOnly(client.profile.dateOfBirth) : null,
              gender: client.profile.gender,
              heightCm: numVal(client.profile.heightCm),
              startingWeightKg: numVal(client.profile.startingWeightKg),
              goalWeightKg: numVal(client.profile.goalWeightKg),
              goal: client.profile.goal,
              experienceLevel: client.profile.experienceLevel,
              injuriesNotes: client.profile.injuriesNotes,
              emergencyContact: client.profile.emergencyContact,
            }
          : null,
      },
      program: assignment
        ? {
            name: assignment.program.name,
            startDate: toDateOnly(assignment.startDate),
            trainingWeekdays: assignment.trainingWeekdays,
          }
        : null,
      sessions: sessions.map((s) => {
        let vol = 0;
        for (const st of s.sets) {
          if (st.isWarmup) continue;
          vol += (numVal(st.weightKg) ?? 0) * (st.reps ?? 0);
        }
        return {
          date: toDateOnly(s.scheduledDate),
          title: s.title,
          status: s.status,
          durationMin: s.durationSec ? Math.round(s.durationSec / 60) : null,
          rating: s.rating,
          setsLogged: s.sets.length,
          volumeKg: Math.round(vol * 10) / 10,
          notes: s.notes,
        };
      }),
      measurements: measurements.map((m) => ({
        date: toDateOnly(m.measuredAt),
        weightKg: numVal(m.weightKg),
        bodyFatPct: numVal(m.bodyFatPct),
        waistCm: numVal(m.waistCm),
        chestCm: numVal(m.chestCm),
        hipsCm: numVal(m.hipsCm),
        notes: m.notes,
      })),
      dailyLogs: dailyLogs.map((l) => ({
        date: toDateOnly(l.logDate),
        weightKg: numVal(l.weightKg),
        steps: l.steps,
        sleepHours: numVal(l.sleepHours),
        waterLiters: numVal(l.waterLiters),
        energy: l.energyLevel,
        mood: l.moodLevel,
        soreness: l.sorenessLevel,
        notes: l.notes,
      })),
      checkins: checkins.map((c) => ({
        date: toDateOnly(c.submittedAt),
        templateName: c.template.name,
        reviewed: c.reviewedAt !== null,
        coachReply: c.coachReply,
      })),
      painReports: painReports.map((p) => ({
        date: toDateOnly(p.reportedDate),
        bodyArea: p.bodyArea,
        severity: p.severity,
        timing: p.timing,
        status: p.status,
        exerciseName: p.exercise?.name ?? null,
        notes: p.notes,
        coachResponse: p.coachResponse,
      })),
      coachNotes: coachNotes.map((n) => ({
        date: toDateOnly(n.createdAt),
        pinned: n.isPinned,
        author: n.author.fullName,
        content: n.body,
      })),
    };

    await this.audit.log({
      action: 'client.exported',
      user: admin,
      subjectId: clientId,
      metadata: { format },
      meta,
    });

    return buildClientExportFile(exportData, format);
  }

  private async resolveRestoredUsername(
    tx: Prisma.TransactionClient,
    clientId: string,
    fullName: string,
    email: string,
    explicitUsername?: string,
  ): Promise<string> {
    if (explicitUsername) {
      const taken = await tx.user.findFirst({
        where: { username: explicitUsername, id: { not: clientId } },
        select: { id: true },
      });
      if (taken) throw new ConflictException('That username is already taken');
      return explicitUsername;
    }

    const base = buildSuggestedUsernameBase(fullName, email);
    const candidates = [base];
    for (let i = 2; i <= 50; i++) {
      const suffix = String(i);
      candidates.push(`${base.slice(0, 30 - suffix.length)}${suffix}`);
    }
    const takenRows = await tx.user.findMany({
      where: { username: { in: candidates }, id: { not: clientId } },
      select: { username: true },
    });
    const takenSet = new Set(
      takenRows.map((r) => r.username?.toLowerCase()).filter((v): v is string => Boolean(v)),
    );
    const free = candidates.find((c) => !takenSet.has(c.toLowerCase()));
    if (free) return free;
    return `${base.slice(0, 22)}${newId().slice(0, 8)}`;
  }

  /**
   * Admin-triggered reset: the password goes back to the default <username>#713
   * and the client is signed out everywhere. A client created by the old invite
   * link has no username yet: the admin gives one here, which also activates them.
   */
  async resetPassword(
    clientId: string,
    dto: ResetClientPasswordDto,
    admin: AuthenticatedUser,
    meta: RequestMeta,
  ): Promise<LoginDetails> {
    const client = await this.getById(clientId);

    let username = client.username;
    if (!username) {
      if (!dto.username) throw new BadRequestException('Choose a username for this client first');
      await this.assertUsernameFree(dto.username, clientId);
      username = dto.username;
    } else if (dto.username && dto.username !== username) {
      throw new BadRequestException('This client already has a username. They can change it from their profile.');
    }

    const password = defaultPasswordFor(username);
    const passwordHash = await this.passwords.hash(password);
    await this.withUniqueGuard(() =>
      this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: clientId },
          data: {
            passwordHash,
            usingDefaultPassword: true,
            ...(client.username ? {} : { username, usernameType: UsernameType.CUSTOM }),
            ...(client.status === UserStatus.INVITED ? { status: UserStatus.ACTIVE } : {}),
          },
        }),
        // Old invitation links stop working once a login exists.
        this.prisma.invitation.updateMany({
          where: { userId: clientId, acceptedAt: null, expiresAt: { gt: new Date() } },
          data: { expiresAt: new Date() },
        }),
      ]),
    );
    await this.tokens.revokeAllForUser(clientId);
    await this.audit.log({ action: 'client.password_reset_by_admin', user: admin, subjectId: clientId, meta });
    return { username, password };
  }

  impersonate(clientId: string, admin: AuthenticatedUser, meta: RequestMeta) {
    return this.auth.impersonate(admin, clientId, meta);
  }

  // ------------------------------------------------------------- notes ---

  async listNotes(clientId: string) {
    await this.getById(clientId, { includeDeleted: true });
    return this.prisma.coachNote.findMany({
      where: { clientId },
      orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
      include: { author: { select: { id: true, fullName: true } } },
    });
  }

  async addNote(clientId: string, dto: CoachNoteDto, admin: AuthenticatedUser) {
    await this.getById(clientId);
    return this.prisma.coachNote.create({
      data: { clientId, authorId: admin.id, body: dto.body, isPinned: dto.isPinned ?? false },
    });
  }

  async updateNote(clientId: string, noteId: string, dto: Partial<CoachNoteDto>) {
    await this.getById(clientId);
    const note = await this.prisma.coachNote.findFirst({ where: { id: noteId, clientId } });
    if (!note) throw new NotFoundException('Note not found');
    return this.prisma.coachNote.update({ where: { id: noteId }, data: dto });
  }

  async deleteNote(clientId: string, noteId: string): Promise<void> {
    await this.getById(clientId);
    const { count } = await this.prisma.coachNote.deleteMany({ where: { id: noteId, clientId } });
    if (!count) throw new NotFoundException('Note not found');
  }

  // --------------------------------------------------------------- self ---

  async getMe(userId: string): Promise<ClientRecord> {
    const me = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null }, select: clientSelect });
    if (!me) throw new NotFoundException('Account not found');
    return me;
  }

  async getMySettings(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { timezone: true, preferences: true },
    });
    if (!user) throw new NotFoundException('Account not found');
    return this.mergeSettings(user.timezone, user.preferences);
  }

  async updateMySettings(userId: string, dto: UpdateMySettingsDto) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { timezone: true, preferences: true },
    });
    if (!user) throw new NotFoundException('Account not found');

    const { timezone, ...prefPatch } = dto;
    const existing =
      user.preferences && typeof user.preferences === 'object' && !Array.isArray(user.preferences)
        ? (user.preferences as Record<string, unknown>)
        : {};
    const nextPrefs = { ...existing, ...prefPatch };

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(timezone !== undefined ? { timezone } : {}),
        preferences: nextPrefs as Prisma.InputJsonValue,
      },
      select: { timezone: true, preferences: true },
    });
    return this.mergeSettings(updated.timezone, updated.preferences);
  }

  private mergeSettings(timezone: string, raw: unknown) {
    const p =
      raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    return {
      theme: p.theme === 'dark' || p.theme === 'system' ? p.theme : 'light',
      compactMode: typeof p.compactMode === 'boolean' ? p.compactMode : false,
      notifyCheckins: typeof p.notifyCheckins === 'boolean' ? p.notifyCheckins : true,
      notifyWorkouts: typeof p.notifyWorkouts === 'boolean' ? p.notifyWorkouts : true,
      notifyMessages: typeof p.notifyMessages === 'boolean' ? p.notifyMessages : true,
      notifyHealthAlerts: typeof p.notifyHealthAlerts === 'boolean' ? p.notifyHealthAlerts : true,
      notifyWeeklyDigest: typeof p.notifyWeeklyDigest === 'boolean' ? p.notifyWeeklyDigest : false,
      quietHoursEnabled: typeof p.quietHoursEnabled === 'boolean' ? p.quietHoursEnabled : false,
      quietHoursStart: typeof p.quietHoursStart === 'string' ? p.quietHoursStart : '22:00',
      quietHoursEnd: typeof p.quietHoursEnd === 'string' ? p.quietHoursEnd : '07:00',
      timezone,
      units: p.units === 'imperial' ? 'imperial' : 'metric',
      defaultCheckinFrequency: p.defaultCheckinFrequency === 'MONTHLY' ? 'MONTHLY' : 'WEEKLY',
      defaultRestSeconds: typeof p.defaultRestSeconds === 'number' ? p.defaultRestSeconds : 90,
      autoSaveDrafts: typeof p.autoSaveDrafts === 'boolean' ? p.autoSaveDrafts : true,
    };
  }

  async updateMe(userId: string, dto: UpdateMyProfileDto): Promise<ClientRecord> {
    const { fullName, phone, timezone, ...rawProfile } = dto;
    // Belt-and-suspenders: never let client self-updates alter coach-owned baseline fields.
    const {
      startingWeightKg: _sw,
      startedAt: _sa,
      targetDate: _td,
      ...profile
    } = rawProfile as ClientProfileDto;
    const current = await this.getMe(userId);
    await this.assertPhoneFree(phone, userId, false);
    const username = await this.syncedUsername(current, undefined, phone);
    return this.withUniqueGuard(() =>
      this.prisma.user.update({
        where: { id: userId },
        data: {
          fullName,
          phone,
          timezone,
          ...(username ? { username } : {}),
          profile: { upsert: { create: this.mapProfile(profile), update: this.mapProfile(profile) } },
        },
        select: clientSelect,
      }),
    );
  }

  // ------------------------------------------------------------ helpers ---

  private async assertUsernameFree(username: string, exceptUserId?: string): Promise<void> {
    const taken = await this.prisma.user.findFirst({
      where: { username, ...(exceptUserId ? { id: { not: exceptUserId } } : {}) },
      select: { id: true },
    });
    if (taken) throw new ConflictException('That username is already taken');
  }

  /**
   * When someone signs in with their email or mobile number, the username must
   * follow a change to that email or number. Returns the new username, or null
   * when it does not change.
   */
  private async syncedUsername(
    user: { id: string; usernameType: UsernameType; username: string | null },
    email: string | undefined,
    phone: string | null | undefined,
  ): Promise<string | null> {
    let next: string | null = null;
    if (user.usernameType === UsernameType.EMAIL && email) {
      next = email.toLowerCase();
    } else if (user.usernameType === UsernameType.PHONE && phone !== undefined) {
      next = phoneKey(phone);
      if (!next) {
        throw new BadRequestException(
          'This mobile number is used to sign in. Switch the username to email or a custom name before removing it.',
        );
      }
    }
    if (!next || next === user.username) return null;
    const taken = await this.prisma.user.findFirst({ where: { username: next, id: { not: user.id } }, select: { id: true } });
    if (taken) {
      throw new ConflictException(
        user.usernameType === UsernameType.EMAIL
          ? 'This email is already used as a username by another account'
          : 'This mobile number is already used as a username by another account',
      );
    }
    return next;
  }

  /** Turns a unique-constraint race (two saves at once) into a clear 409. */
  private async withUniqueGuard<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const raw = (e.meta as { target?: string[] | string } | undefined)?.target;
        const target = Array.isArray(raw) ? raw.join(',') : (raw ?? '');
        if (target.includes('username')) throw new ConflictException('That username is already taken');
        if (target.includes('email')) throw new ConflictException('A user with this email already exists');
        throw new ConflictException('This value is already used by another account');
      }
      throw e;
    }
  }

  private mapProfile(p?: ClientProfileDto): Prisma.ClientProfileCreateWithoutUserInput {
    if (!p) return {};
    return {
      dateOfBirth: p.dateOfBirth === null ? null : p.dateOfBirth ? parseDateOnly(p.dateOfBirth) : undefined,
      gender: p.gender,
      heightCm: p.heightCm,
      startingWeightKg: p.startingWeightKg,
      goalWeightKg: p.goalWeightKg,
      targetDate: p.targetDate === null ? null : p.targetDate ? parseDateOnly(p.targetDate) : undefined,
      goal: p.goal,
      experienceLevel: p.experienceLevel,
      injuriesNotes: p.injuriesNotes,
      emergencyContact: p.emergencyContact,
      startedAt: p.startedAt === null ? null : p.startedAt ? parseDateOnly(p.startedAt) : undefined,
    };
  }
}

