import { Injectable } from '@nestjs/common';
import { CheckinFrequency, PainStatus, Role, UserStatus } from '@prisma/client';
import { addDays, parseDateOnly, toDateOnly, todayIn } from '@/common/utils/date.util';
import { computeWeightProgress } from '@/common/utils/goal-progress.util';
import { detectStrengthStagnation, detectWeightPlateau } from './tracker.logic';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { checkinPeriodDate, expectedPeriodKeysInRange } from '../checkins/checkin-period.util';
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
  checkedInThisPeriod: boolean;
  pendingCheckins: number;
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
    const todayKey = toDateOnly(today);
    const weekStart = addDays(today, -6);
    const todayEnd = addDays(today, 1);
    const since = addDays(today, -INACTIVE_AFTER_DAYS);

    const [
      statusCounts,
      unreviewed,
      sessionsToday,
      sessionsWeek,
      dailyLogsToday,
      activeClients,
      activeTemplates,
    ] = await Promise.all([
      this.prisma.user.groupBy({ by: ['status'], where: { role: Role.CLIENT, deletedAt: null }, _count: { _all: true } }),
      this.prisma.checkinSubmission.count({ where: { reviewedAt: null, client: { role: Role.CLIENT, deletedAt: null } } }),
      this.prisma.workoutSession.count({
        where: { status: 'COMPLETED', scheduledDate: today, client: { role: Role.CLIENT, deletedAt: null } },
      }),
      this.prisma.workoutSession.count({
        where: { status: 'COMPLETED', scheduledDate: { gte: weekStart, lte: today }, client: { role: Role.CLIENT, deletedAt: null } },
      }),
      this.prisma.dailyLog.count({
        where: { logDate: today, client: { role: Role.CLIENT, deletedAt: null } },
      }),
      this.prisma.user.findMany({
        where: { role: Role.CLIENT, deletedAt: null, status: UserStatus.ACTIVE },
        select: {
          id: true,
          fullName: true,
          avatarPath: true,
          status: true,
          lastLoginAt: true,
          profile: { select: { startingWeightKg: true, goalWeightKg: true } },
          assignments: { where: { status: 'ACTIVE' }, select: { program: { select: { name: true } } }, take: 1 },
          dailyLogs: { where: { logDate: today }, select: { id: true }, take: 1 },
          workoutSessions: {
            where: { status: 'COMPLETED', scheduledDate: { gte: weekStart, lte: today } },
            select: { id: true },
          },
          _count: { select: { checkinSubmissions: { where: { reviewedAt: null } } } },
        },
        orderBy: { fullName: 'asc' },
      }),
      this.prisma.checkinTemplate.findMany({
        where: { isActive: true },
        select: {
          id: true,
          frequency: true,
          dueWeekday: true,
          dueDayOfMonth: true,
          isDefault: true,
          assignments: { select: { clientId: true } },
        },
      }),
    ]);

    const periodByTemplate = new Map<string, string>();
    let earliestPeriod = today;
    for (const t of activeTemplates) {
      const pDate = checkinPeriodDate(t, today);
      periodByTemplate.set(t.id, toDateOnly(pDate));
      if (pDate < earliestPeriod) earliestPeriod = pDate;
    }

    const clientIds = activeClients.map((c) => c.id);
    const plateauSince = addDays(today, -35);
    const strengthSince = addDays(today, -45);
    const painSince = addDays(today, -29);
    const [lastActivity, periodSubmissions, painAlerts, recentLogsForPlateau, recentMeasForPlateau, recentSessionsForStrength, recentPainCounts] = await Promise.all([
      this.lastActivityMap(clientIds),
      clientIds.length > 0
        ? this.prisma.checkinSubmission.findMany({
            where: {
              clientId: { in: clientIds },
              forDate: { gte: earliestPeriod, lte: today },
            },
            select: { clientId: true, templateId: true, forDate: true, submittedAt: true },
          })
        : Promise.resolve([]),
      this.prisma.painReport.findMany({
        where: { status: PainStatus.ACTIVE, client: { role: Role.CLIENT, deletedAt: null } },
        select: {
          id: true,
          clientId: true,
          bodyArea: true,
          severity: true,
          reportedDate: true,
          client: { select: { fullName: true } },
          exercise: { select: { name: true } },
        },
        orderBy: [{ severity: 'desc' }, { reportedDate: 'desc' }],
        take: 15,
      }),
      clientIds.length > 0
        ? this.prisma.dailyLog.findMany({
            where: { clientId: { in: clientIds }, weightKg: { not: null }, logDate: { gte: plateauSince, lte: today } },
            select: { clientId: true, logDate: true, weightKg: true },
            orderBy: { logDate: 'asc' },
          })
        : Promise.resolve([]),
      clientIds.length > 0
        ? this.prisma.bodyMeasurement.findMany({
            where: { clientId: { in: clientIds }, weightKg: { not: null }, measuredAt: { gte: plateauSince, lte: today } },
            select: { clientId: true, measuredAt: true, weightKg: true },
            orderBy: { measuredAt: 'asc' },
          })
        : Promise.resolve([]),
      clientIds.length > 0
        ? this.prisma.workoutSession.findMany({
            where: { clientId: { in: clientIds }, status: 'COMPLETED', scheduledDate: { gte: strengthSince, lte: today } },
            select: {
              clientId: true,
              scheduledDate: true,
              sets: {
                where: { completed: true, isWarmup: false, weightKg: { not: null }, reps: { not: null } },
                select: { exerciseId: true, weightKg: true, reps: true, exercise: { select: { name: true } } },
              },
            },
            orderBy: { scheduledDate: 'asc' },
          })
        : Promise.resolve([]),
      clientIds.length > 0
        ? this.prisma.painReport.groupBy({
            by: ['clientId'],
            where: { clientId: { in: clientIds }, status: PainStatus.ACTIVE, reportedDate: { gte: painSince } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

    const submittedPeriodSet = new Set(
      periodSubmissions.map((s) => `${s.clientId}:${s.templateId}:${toDateOnly(s.forDate)}`),
    );
    const submittedTodayClients = new Set(
      periodSubmissions
        .filter((s) => toDateOnly(todayIn(timezone, s.submittedAt)) === todayKey)
        .map((s) => s.clientId),
    );

    let clientsCompletedPeriod = 0;
    let clientsPendingPeriod = 0;
    let clientsWithForms = 0;

    const roster: RosterRow[] = activeClients.map((c) => {
      const lastActivityAt = lastActivity.get(c.id) ?? null;
      const assigned = activeTemplates.filter((t) => t.isDefault || t.assignments.some((a) => a.clientId === c.id));
      let pendingCheckins = 0;
      for (const t of assigned) {
        const key = `${c.id}:${t.id}:${periodByTemplate.get(t.id)}`;
        if (!submittedPeriodSet.has(key)) pendingCheckins++;
      }
      const checkedInThisPeriod = assigned.length > 0 && pendingCheckins === 0;
      if (assigned.length > 0) {
        clientsWithForms++;
        if (pendingCheckins === 0) clientsCompletedPeriod++;
        else clientsPendingPeriod++;
      }

      return {
        id: c.id,
        fullName: c.fullName,
        avatarPath: c.avatarPath,
        status: c.status,
        programName: c.assignments[0]?.program.name ?? null,
        lastLoginAt: c.lastLoginAt,
        lastActivityAt,
        checkedInToday: submittedTodayClients.has(c.id),
        checkedInThisPeriod,
        pendingCheckins,
        loggedToday: c.dailyLogs.length > 0,
        workoutsThisWeek: c.workoutSessions.length,
        unreviewedCheckins: c._count.checkinSubmissions,
        daysSinceActivity: lastActivityAt ? Math.floor((todayEnd.getTime() - lastActivityAt.getTime()) / 86_400_000) : null,
      };
    });

    const painCountByClient = new Map(recentPainCounts.map((p) => [p.clientId, p._count._all]));
    const plateauAlerts: { clientId: string; fullName: string; kind: 'weight' | 'strength' | 'pain'; reason: string }[] = [];

    for (const c of activeClients) {
      const wMap = new Map<string, number>();
      for (const m of recentMeasForPlateau) {
        if (m.clientId === c.id && m.weightKg) wMap.set(toDateOnly(m.measuredAt), m.weightKg.toNumber());
      }
      for (const l of recentLogsForPlateau) {
        if (l.clientId === c.id && l.weightKg) wMap.set(toDateOnly(l.logDate), l.weightKg.toNumber());
      }
      const wPts = [...wMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value }));
      const wp = detectWeightPlateau(wPts, c.profile?.startingWeightKg?.toNumber() ?? null, c.profile?.goalWeightKg?.toNumber() ?? null);
      if (wp) {
        plateauAlerts.push({
          clientId: c.id,
          fullName: c.fullName,
          kind: 'weight',
          reason:
            wp.status === 'regression'
              ? `Weight moving away from goal (${wp.deltaTowardGoalKg} kg over ${wp.spanDays}d)`
              : `Weight plateaued (${wp.deltaTowardGoalKg >= 0 ? '+' : ''}${wp.deltaTowardGoalKg} kg over ${wp.spanDays}d)`,
        });
      }

      const clientSess = recentSessionsForStrength
        .filter((s) => s.clientId === c.id)
        .map((s) => ({
          date: toDateOnly(s.scheduledDate),
          sets: s.sets.map((st) => ({
            exerciseId: st.exerciseId,
            name: st.exercise.name,
            weightKg: st.weightKg?.toNumber() ?? 0,
            reps: st.reps ?? 0,
          })),
        }));
      const stalled = detectStrengthStagnation(clientSess);
      if (stalled.length > 0) {
        plateauAlerts.push({
          clientId: c.id,
          fullName: c.fullName,
          kind: 'strength',
          reason: `Strength stalled on ${stalled.slice(0, 2).map((s) => s.name).join(', ')}`,
        });
      }

      const pc = painCountByClient.get(c.id) ?? 0;
      if (pc >= 2) {
        plateauAlerts.push({
          clientId: c.id,
          fullName: c.fullName,
          kind: 'pain',
          reason: `${pc} pain reports in the last 30 days`,
        });
      }
    }

    const counts = Object.fromEntries(statusCounts.map((s) => [s.status, s._count._all])) as Partial<Record<UserStatus, number>>;

    return {
      date: todayKey,
      clients: {
        active: counts.ACTIVE ?? 0,
        invited: counts.INVITED ?? 0,
        suspended: counts.SUSPENDED ?? 0,
        withoutProgram: roster.filter((r) => !r.programName).length,
      },
      today: {
        checkinsSubmitted: submittedTodayClients.size,
        dailyLogs: dailyLogsToday,
        workoutsCompleted: sessionsToday,
        checkinsPending: clientsPendingPeriod,
      },
      checkins: {
        submittedThisPeriod: clientsCompletedPeriod,
        pendingThisPeriod: clientsPendingPeriod,
        totalClientsWithForms: clientsWithForms,
        submittedToday: submittedTodayClients.size,
      },
      week: { workoutsCompleted: sessionsWeek },
      reviewQueue: unreviewed,
      needsAttention: roster
        .filter((r) => r.lastActivityAt === null || r.lastActivityAt < since)
        .map((r) => ({ id: r.id, fullName: r.fullName, lastActivityAt: r.lastActivityAt, daysSinceActivity: r.daysSinceActivity })),
      painAlerts: painAlerts.map((p) => ({
        id: p.id,
        clientId: p.clientId,
        clientName: p.client.fullName,
        bodyArea: p.bodyArea,
        severity: p.severity,
        exerciseName: p.exercise?.name ?? null,
        reportedDate: toDateOnly(p.reportedDate),
      })),
      plateauAlerts,
      roster,
    };
  }

  async activityFeed(limit = 30): Promise<ActivityEvent[]> {
    const client = { select: { id: true, fullName: true } } as const;
    const clientWhere = { client: { role: Role.CLIENT, deletedAt: null } };
    const [sessions, checkins, logs, photos] = await Promise.all([
      this.prisma.workoutSession.findMany({
        where: { status: 'COMPLETED', completedAt: { not: null }, ...clientWhere },
        select: { id: true, title: true, completedAt: true, client },
        orderBy: { completedAt: 'desc' },
        take: limit,
      }),
      this.prisma.checkinSubmission.findMany({
        where: clientWhere,
        select: { id: true, submittedAt: true, template: { select: { name: true } }, client },
        orderBy: { submittedAt: 'desc' },
        take: limit,
      }),
      this.prisma.dailyLog.findMany({
        where: clientWhere,
        select: { id: true, updatedAt: true, logDate: true, weightKg: true, steps: true, client },
        orderBy: { updatedAt: 'desc' },
        take: limit,
      }),
      this.prisma.progressPhoto.findMany({
        where: clientWhere,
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
    const client = await this.clients.getById(clientId, { includeDeleted: true });
    const today = todayIn(client.timezone);
    const from30 = addDays(today, -29);
    const clientJoined = todayIn(client.timezone, client.createdAt);
    const windowStart = clientJoined > from30 ? clientJoined : from30;

    const assignedTemplates = await this.prisma.checkinTemplate.findMany({
      where: { isActive: true, OR: [{ isDefault: true }, { assignments: { some: { clientId } } }] },
      select: { id: true, frequency: true, dueWeekday: true, dueDayOfMonth: true },
    });

    const expectedPairs: { templateId: string; key: string; frequency: CheckinFrequency }[] = [];
    let earliestExpected = from30;
    for (const t of assignedTemplates) {
      const keys = expectedPeriodKeysInRange(t, windowStart, today);
      for (const key of keys) {
        expectedPairs.push({ templateId: t.id, key, frequency: t.frequency });
        const kd = parseDateOnly(key);
        if (kd < earliestExpected) earliestExpected = kd;
      }
    }

    const [assignment, sessions30, checkinsWindow, logs30, lastWeightLog, unreviewed, pinnedNotes, recentSessions, latestMeasurement, photoCount, activePainReports] =
      await Promise.all([
        this.programs.activeAssignmentFor(clientId),
        this.prisma.workoutSession.findMany({
          where: { clientId, scheduledDate: { gte: from30, lte: today } },
          select: { scheduledDate: true, status: true, programDayId: true },
        }),
        this.prisma.checkinSubmission.findMany({
          where: { clientId, forDate: { gte: earliestExpected, lte: today } },
          select: { templateId: true, forDate: true, submittedAt: true, template: { select: { frequency: true } } },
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
        this.prisma.painReport.count({ where: { clientId, status: PainStatus.ACTIVE } }),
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

    // --- check-in compliance across assigned monthly templates
    const submissionKeys = new Set(checkinsWindow.map((c) => `${c.templateId}:${toDateOnly(c.forDate)}`));
    const completedExpected = expectedPairs.filter((p) => submissionKeys.has(`${p.templateId}:${p.key}`));
    const monthlySubmitted = completedExpected.filter((p) => p.frequency === CheckinFrequency.MONTHLY).length;
    const compliancePct =
      expectedPairs.length > 0
        ? Math.min(100, Math.round((completedExpected.length / expectedPairs.length) * 100))
        : 0;

    // --- daily engagement streak (logs + completed workouts + check-ins)
    const checkinDates = new Set(checkinsWindow.map((c) => toDateOnly(todayIn(client.timezone, c.submittedAt))));
    const completedWorkoutDates = new Set(
      sessions30.filter((s) => s.status === 'COMPLETED').map((s) => toDateOnly(s.scheduledDate)),
    );
    const logDates = new Set(logs30.map((l) => toDateOnly(l.logDate)));
    const engagedDates = new Set([...checkinDates, ...completedWorkoutDates, ...logDates]);
    let streak = 0;
    for (let d = today; engagedDates.has(toDateOnly(d)); d = addDays(d, -1)) streak++;

    const startingWeight = client.profile?.startingWeightKg?.toNumber() ?? null;
    const currentWeight = lastWeightLog?.weightKg?.toNumber() ?? latestMeasurement?.weightKg?.toNumber() ?? null;
    const goalWeight = client.profile?.goalWeightKg?.toNumber() ?? null;
    const weightProgress = computeWeightProgress({
      startingKg: startingWeight,
      currentKg: currentWeight,
      goalKg: goalWeight,
    });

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
        workouts: {
          scheduled,
          completed,
          skipped: sessions30.filter((s) => s.status === 'SKIPPED').length,
          adherencePct: scheduled ? Math.round((completed / scheduled) * 100) : null,
        },
        checkins: {
          submitted: completedExpected.length,
          expected: expectedPairs.length,
          monthlySubmitted,
          compliancePct,
        },
        dailyLogs: logs30.length,
        avgSteps: average(logs30.map((l) => l.steps)),
        avgSleepHours: average(logs30.map((l) => l.sleepHours?.toNumber() ?? null)),
      },
      streakDays: streak,
      weight: {
        startingKg: startingWeight,
        currentKg: currentWeight,
        goalKg: goalWeight,
        targetDate: client.profile?.targetDate ? toDateOnly(client.profile.targetDate) : null,
        changeKg: weightProgress.totalChangeKg,
        remainingKg: weightProgress.remainingKg,
        goalProgressPct: weightProgress.goalProgressPct,
      },
      unreviewedCheckins: unreviewed,
      activePainReports,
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
