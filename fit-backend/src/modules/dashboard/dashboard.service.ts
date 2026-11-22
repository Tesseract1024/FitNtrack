import { Injectable } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import { addDays, toDateOnly, todayIn } from '@/common/utils/date.util';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { ClientsService } from '../clients/clients.service';
import { ProgramsService } from '../programs/programs.service';
import { programDayIndexFor } from '../workouts/schedule.util';

export interface RosterRow {
  id: string;
  fullName: string;
  avatarPath: string | null;
  status: UserStatus;
  programName: string | null;
  lastLoginAt: Date | null;
  lastActivityAt: Date | null;
  checkedInToday: boolean;
  loggedToday: boolean;
  workoutsThisWeek: number;
  unreviewedCheckins: number;
  daysSinceActivity: number | null;
}

export interface ActivityEvent {
  type: 'workout_completed' | 'checkin_submitted' | 'daily_log' | 'photo_uploaded' | 'login';
  at: Date;
  client: { id: string; fullName: string };
  entityId: string | null;
  summary: string;
}

const INACTIVE_AFTER_DAYS = 3;

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: ClientsService,
    private readonly programs: ProgramsService,
  ) {}

  // ----------------------------------------------------------- overview ---

  async overview(timezone: string) {
    const today = todayIn(timezone);
    const weekStart = addDays(today, -6);
    const todayEnd = addDays(today, 1);
    const since = addDays(today, -INACTIVE_AFTER_DAYS);

    const [
      statusCounts,
      checkinsToday,
      unreviewed,
      sessionsToday,
      sessionsWeek,
      dailyLogsToday,
      activeClients,
    ] = await Promise.all([
      this.prisma.user.groupBy({ by: ['status'], where: { role: Role.CLIENT, deletedAt: null }, _count: { _all: true } }),
      this.prisma.checkinSubmission.count({ where: { forDate: today } }),
      this.prisma.checkinSubmission.count({ where: { reviewedAt: null } }),
      this.prisma.workoutSession.count({ where: { status: 'COMPLETED', scheduledDate: today } }),
      this.prisma.workoutSession.count({ where: { status: 'COMPLETED', scheduledDate: { gte: weekStart, lte: today } } }),
      this.prisma.dailyLog.count({ where: { logDate: today } }),
      this.prisma.user.findMany({
        where: { role: Role.CLIENT, deletedAt: null, status: UserStatus.ACTIVE },
        select: {
          id: true,
          fullName: true,
          avatarPath: true,
          status: true,
          lastLoginAt: true,
          assignments: { where: { status: 'ACTIVE' }, select: { program: { select: { name: true } } }, take: 1 },
          checkinSubmissions: { where: { forDate: today }, select: { id: true }, take: 1 },
          dailyLogs: { where: { logDate: today }, select: { id: true }, take: 1 },
          workoutSessions: {
            where: { status: 'COMPLETED', scheduledDate: { gte: weekStart, lte: today } },
            select: { id: true },
          },
          _count: { select: { checkinSubmissions: { where: { reviewedAt: null } } } },
        },
        orderBy: { fullName: 'asc' },
      }),
    ]);

    const lastActivity = await this.lastActivityMap(activeClients.map((c) => c.id));

    const roster: RosterRow[] = activeClients.map((c) => {
      const lastActivityAt = lastActivity.get(c.id) ?? null;
      return {
        id: c.id,
        fullName: c.fullName,
        avatarPath: c.avatarPath,
        status: c.status,
        programName: c.assignments[0]?.program.name ?? null,
        lastLoginAt: c.lastLoginAt,
        lastActivityAt,
        checkedInToday: c.checkinSubmissions.length > 0,
        loggedToday: c.dailyLogs.length > 0,
        workoutsThisWeek: c.workoutSessions.length,
        unreviewedCheckins: c._count.checkinSubmissions,
        daysSinceActivity: lastActivityAt ? Math.floor((todayEnd.getTime() - lastActivityAt.getTime()) / 86_400_000) : null,
      };
    });

    const counts = Object.fromEntries(statusCounts.map((s) => [s.status, s._count._all])) as Partial<Record<UserStatus, number>>;

    return {
      date: toDateOnly(today),
      clients: {
        active: counts.ACTIVE ?? 0,
        invited: counts.INVITED ?? 0,
        suspended: counts.SUSPENDED ?? 0,
        withoutProgram: roster.filter((r) => !r.programName).length,
      },
      today: {
        checkinsSubmitted: checkinsToday,
        dailyLogs: dailyLogsToday,
        workoutsCompleted: sessionsToday,
        checkinsPending: Math.max(0, roster.length - checkinsToday),
      },
      week: { workoutsCompleted: sessionsWeek },
      reviewQueue: unreviewed,
      needsAttention: roster
        .filter((r) => r.lastActivityAt === null || r.lastActivityAt < since)
        .map((r) => ({ id: r.id, fullName: r.fullName, lastActivityAt: r.lastActivityAt, daysSinceActivity: r.daysSinceActivity })),
      roster,
    };
  }

  async activityFeed(limit = 30): Promise<ActivityEvent[]> {
    const client = { select: { id: true, fullName: true } } as const;
    const [sessions, checkins, logs, photos] = await Promise.all([
      this.prisma.workoutSession.findMany({
        where: { status: 'COMPLETED', completedAt: { not: null } },
        select: { id: true, title: true, completedAt: true, client },
        orderBy: { completedAt: 'desc' },
        take: limit,
      }),
      this.prisma.checkinSubmission.findMany({
        select: { id: true, submittedAt: true, template: { select: { name: true } }, client },
        orderBy: { submittedAt: 'desc' },
        take: limit,
      }),
      this.prisma.dailyLog.findMany({
        select: { id: true, updatedAt: true, logDate: true, weightKg: true, steps: true, client },
        orderBy: { updatedAt: 'desc' },
        take: limit,
      }),
      this.prisma.progressPhoto.findMany({
        select: { id: true, createdAt: true, pose: true, client },
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
    ]);

    const events: ActivityEvent[] = [
      ...sessions.map((s): ActivityEvent => ({
        type: 'workout_completed',
        at: s.completedAt!,
        client: s.client,
        entityId: s.id,
        summary: `Completed "${s.title}"`,
      })),
      ...checkins.map((c): ActivityEvent => ({
        type: 'checkin_submitted',
        at: c.submittedAt,
        client: c.client,
        entityId: c.id,
        summary: `Submitted ${c.template.name}`,
      })),
      ...logs.map((l): ActivityEvent => ({
        type: 'daily_log',
        at: l.updatedAt,
        client: l.client,
        entityId: l.id,
        summary: [
          `Daily log for ${toDateOnly(l.logDate)}`,
          l.weightKg ? `${l.weightKg.toNumber()} kg` : null,
          l.steps ? `${l.steps} steps` : null,
        ]
          .filter(Boolean)
          .join(' · '),
      })),
      ...photos.map((p): ActivityEvent => ({
        type: 'photo_uploaded',
        at: p.createdAt,
        client: p.client,
        entityId: p.id,
        summary: `Uploaded a ${p.pose.toLowerCase()} progress photo`,
      })),
    ];
    return events.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
  }

  // ------------------------------------------------------ client detail ---

  async clientOverview(clientId: string) {
    const client = await this.clients.getById(clientId);
    const today = todayIn(client.timezone);
    const from30 = addDays(today, -29);

    const [assignment, sessions30, checkins30, logs30, lastWeightLog, unreviewed, pinnedNotes, recentSessions, latestMeasurement, photoCount] =
      await Promise.all([
        this.programs.activeAssignmentFor(clientId),
        this.prisma.workoutSession.findMany({
          where: { clientId, scheduledDate: { gte: from30, lte: today } },
          select: { scheduledDate: true, status: true, programDayId: true },
        }),
        this.prisma.checkinSubmission.findMany({
          where: { clientId, forDate: { gte: from30, lte: today } },
          select: { forDate: true, template: { select: { frequency: true } } },
        }),
        this.prisma.dailyLog.findMany({
          where: { clientId, logDate: { gte: from30, lte: today } },
          select: { logDate: true, weightKg: true, steps: true, sleepHours: true },
          orderBy: { logDate: 'asc' },
        }),
        this.prisma.dailyLog.findFirst({ where: { clientId, weightKg: { not: null } }, orderBy: { logDate: 'desc' } }),
        this.prisma.checkinSubmission.count({ where: { clientId, reviewedAt: null } }),
        this.prisma.coachNote.findMany({ where: { clientId, isPinned: true }, orderBy: { updatedAt: 'desc' }, take: 3 }),
        this.prisma.workoutSession.findMany({
          where: { clientId, status: { in: ['COMPLETED', 'SKIPPED'] } },
          orderBy: { scheduledDate: 'desc' },
          take: 5,
          select: { id: true, title: true, scheduledDate: true, status: true, durationSec: true, rating: true, _count: { select: { sets: true } } },
        }),
        this.prisma.bodyMeasurement.findFirst({ where: { clientId }, orderBy: { measuredAt: 'desc' } }),
        this.prisma.progressPhoto.count({ where: { clientId } }),
      ]);

    // --- workout adherence over the last 30 days
    let scheduled = 0;
    let completed = 0;
    if (assignment) {
      const days = assignment.program.days;
      const input = {
        startDate: assignment.startDate,
        endDate: assignment.endDate,
        trainingWeekdays: assignment.trainingWeekdays,
        dayIds: days.map((d) => d.id),
      };
      for (let d = from30; d <= today; d = addDays(d, 1)) {
        const idx = programDayIndexFor(input, d);
        if (idx === null || days[idx].isRestDay) continue;
        scheduled++;
        const key = toDateOnly(d);
        if (sessions30.some((s) => toDateOnly(s.scheduledDate) === key && s.status === 'COMPLETED')) completed++;
      }
    }

    // --- check-in compliance (daily templates) & streak
    const dailyDates = new Set(
      checkins30.filter((c) => c.template.frequency === 'DAILY').map((c) => toDateOnly(c.forDate)),
    );
    const logDates = new Set(logs30.map((l) => toDateOnly(l.logDate)));
    const engagedDates = new Set([...dailyDates, ...logDates]);
    let streak = 0;
    for (let d = today; engagedDates.has(toDateOnly(d)); d = addDays(d, -1)) streak++;

    const startingWeight = client.profile?.startingWeightKg?.toNumber() ?? null;
    const currentWeight = lastWeightLog?.weightKg?.toNumber() ?? latestMeasurement?.weightKg?.toNumber() ?? null;

    return {
      client,
      program: assignment
        ? {
            assignmentId: assignment.id,
            programId: assignment.programId,
            name: assignment.program.name,
            startDate: toDateOnly(assignment.startDate),
            endDate: assignment.endDate ? toDateOnly(assignment.endDate) : null,
            trainingWeekdays: assignment.trainingWeekdays,
          }
        : null,
      last30Days: {
        workouts: { scheduled, completed, skipped: sessions30.filter((s) => s.status === 'SKIPPED').length, adherencePct: scheduled ? Math.round((completed / scheduled) * 100) : null },
        checkins: { dailySubmitted: dailyDates.size, compliancePct: Math.round((dailyDates.size / 30) * 100) },
        dailyLogs: logs30.length,
        avgSteps: average(logs30.map((l) => l.steps)),
        avgSleepHours: average(logs30.map((l) => l.sleepHours?.toNumber() ?? null)),
      },
      streakDays: streak,
      weight: {
        startingKg: startingWeight,
        currentKg: currentWeight,
        goalKg: client.profile?.goalWeightKg?.toNumber() ?? null,
        changeKg: startingWeight !== null && currentWeight !== null ? Math.round((currentWeight - startingWeight) * 100) / 100 : null,
      },
      unreviewedCheckins: unreviewed,
      photoCount,
      latestMeasurement,
      recentSessions,
      pinnedNotes,
    };
  }

  // ------------------------------------------------------------ helpers ---

  private async lastActivityMap(clientIds: string[]): Promise<Map<string, Date>> {
    const map = new Map<string, Date>();
    if (clientIds.length === 0) return map;
    const bump = (id: string, at: Date | null) => {
      if (!at) return;
      const cur = map.get(id);
      if (!cur || at > cur) map.set(id, at);
    };
    const [sessions, checkins, logs, users] = await Promise.all([
      this.prisma.workoutSession.groupBy({ by: ['clientId'], where: { clientId: { in: clientIds } }, _max: { startedAt: true } }),
      this.prisma.checkinSubmission.groupBy({ by: ['clientId'], where: { clientId: { in: clientIds } }, _max: { submittedAt: true } }),
      this.prisma.dailyLog.groupBy({ by: ['clientId'], where: { clientId: { in: clientIds } }, _max: { updatedAt: true } }),
      this.prisma.user.findMany({ where: { id: { in: clientIds } }, select: { id: true, lastLoginAt: true } }),
    ]);
    sessions.forEach((s) => bump(s.clientId, s._max.startedAt));
    checkins.forEach((c) => bump(c.clientId, c._max.submittedAt));
    logs.forEach((l) => bump(l.clientId, l._max.updatedAt));
    users.forEach((u) => bump(u.id, u.lastLoginAt));
    return map;
  }
}

function average(values: (number | null | undefined)[]): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number');
  if (nums.length === 0) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}
