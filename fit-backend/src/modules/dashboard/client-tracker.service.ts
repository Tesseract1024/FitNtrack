import { Injectable } from '@nestjs/common';
import { PainStatus, Prisma } from '@prisma/client';
import { addDays, daysBetween, toDateOnly, todayIn } from '@/common/utils/date.util';
import { computeWeightProgress } from '@/common/utils/goal-progress.util';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { ClientsService } from '../clients/clients.service';
import { programDayIndexFor } from '../workouts/schedule.util';
import {
  DayLogValues,
  DaySession,
  dayState,
  detectStrengthStagnation,
  detectWeightPlateau,
  e1rm,
  periodMetrics,
  streaks,
  TrackerDay,
  trackerFlags,
  weekStartOf,
} from './tracker.logic';

export const TRACKER_RANGES = [7, 30, 90] as const;
export type TrackerRange = (typeof TRACKER_RANGES)[number];

const num = (d: Prisma.Decimal | number | null | undefined): number | null =>
  d === null || d === undefined ? null : typeof d === 'number' ? d : d.toNumber();

const round = (v: number, digits = 1) => Math.round(v * 10 ** digits) / 10 ** digits;

const MEASUREMENTS: { key: string; label: string; pick: (m: MeasurementRow) => number | null }[] = [
  { key: 'bodyFat', label: 'Body fat %', pick: (m) => num(m.bodyFatPct) },
  { key: 'waist', label: 'Waist', pick: (m) => num(m.waistCm) },
  { key: 'chest', label: 'Chest', pick: (m) => num(m.chestCm) },
  { key: 'hips', label: 'Hips', pick: (m) => num(m.hipsCm) },
  { key: 'shoulders', label: 'Shoulders', pick: (m) => num(m.shouldersCm) },
  { key: 'arms', label: 'Arms (avg)', pick: (m) => pair(num(m.leftArmCm), num(m.rightArmCm)) },
  { key: 'thighs', label: 'Thighs (avg)', pick: (m) => pair(num(m.leftThighCm), num(m.rightThighCm)) },
  { key: 'neck', label: 'Neck', pick: (m) => num(m.neckCm) },
];

function pair(a: number | null, b: number | null): number | null {
  if (a === null && b === null) return null;
  if (a === null) return b;
  if (b === null) return a;
  return round((a + b) / 2);
}

type MeasurementRow = Prisma.BodyMeasurementGetPayload<object>;

interface AssignmentWindow {
  start: Date;
  end: Date | null;
  input: { startDate: Date; endDate: Date | null; trainingWeekdays: number[]; dayIds: string[] };
  days: { id: string; name: string; isRestDay: boolean }[];
}

/**
 * Everything about one client over a chosen window, shaped for the coach's
 * tracker dashboard: a day-by-day ledger plus the numbers built from it,
 * compared against the window before.
 */
@Injectable()
export class ClientTrackerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: ClientsService,
  ) {}

  async tracker(clientId: string, rangeDays: TrackerRange) {
    const client = await this.clients.getById(clientId, { includeDeleted: true });
    const today = todayIn(client.timezone);
    const from = addDays(today, -(rangeDays - 1));
    const prevFrom = addDays(from, -rangeDays);

    const [assignments, sessions, logs, checkins, measurements, unreviewed, unread, lastMessage, pinnedNotes, photoCount, lastPhoto, lastSession, lastCheckin, lastLog, recentPainCount] =
      await Promise.all([
        this.prisma.programAssignment.findMany({
          where: { clientId, startDate: { lte: addDays(today, 14) } },
          orderBy: { startDate: 'asc' },
          include: {
            program: {
              select: { id: true, name: true, days: { orderBy: { dayNumber: 'asc' }, select: { id: true, name: true, isRestDay: true } } },
            },
          },
        }),
        this.prisma.workoutSession.findMany({
          where: { clientId, scheduledDate: { gte: prevFrom, lte: today } },
          select: {
            id: true,
            scheduledDate: true,
            status: true,
            title: true,
            durationSec: true,
            rating: true,
            completedAt: true,
            sets: {
              where: { completed: true, isWarmup: false },
              select: { exerciseId: true, reps: true, weightKg: true, exercise: { select: { name: true, muscleGroup: true } } },
            },
          },
          orderBy: { scheduledDate: 'asc' },
        }),
        this.prisma.dailyLog.findMany({ where: { clientId, logDate: { gte: prevFrom, lte: today } }, orderBy: { logDate: 'asc' } }),
        this.prisma.checkinSubmission.findMany({
          where: { clientId, forDate: { gte: prevFrom, lte: today } },
          select: { id: true, forDate: true, submittedAt: true, reviewedAt: true, coachReply: true, template: { select: { name: true } } },
          orderBy: { forDate: 'asc' },
        }),
        this.prisma.bodyMeasurement
          .findMany({ where: { clientId }, orderBy: { measuredAt: 'desc' }, take: 365 })
          .then((rows) => [...rows].sort((a, b) => a.measuredAt.getTime() - b.measuredAt.getTime())),
        this.prisma.checkinSubmission.count({ where: { clientId, reviewedAt: null } }),
        this.prisma.message.count({ where: { clientId, senderId: clientId, readByCoachAt: null } }),
        this.prisma.message.findFirst({ where: { clientId }, orderBy: { createdAt: 'desc' }, select: { body: true, createdAt: true, senderId: true } }),
        this.prisma.coachNote.findMany({ where: { clientId, isPinned: true }, orderBy: { updatedAt: 'desc' }, take: 3, select: { id: true, body: true, updatedAt: true } }),
        this.prisma.progressPhoto.count({ where: { clientId } }),
        this.prisma.progressPhoto.findFirst({ where: { clientId }, orderBy: { takenAt: 'desc' }, select: { takenAt: true } }),
        this.prisma.workoutSession.findFirst({ where: { clientId }, orderBy: { startedAt: 'desc' }, select: { startedAt: true } }),
        this.prisma.checkinSubmission.findFirst({ where: { clientId }, orderBy: { submittedAt: 'desc' }, select: { submittedAt: true } }),
        this.prisma.dailyLog.findFirst({ where: { clientId }, orderBy: { updatedAt: 'desc' }, select: { updatedAt: true } }),
        this.prisma.painReport.count({ where: { clientId, status: PainStatus.ACTIVE, reportedDate: { gte: addDays(today, -29) } } }),
      ]);

    // ---- which program day is planned on a date
    const windows: AssignmentWindow[] = assignments.map((a) => {
      const end = a.endDate ?? (a.status === 'ACTIVE' ? null : new Date(`${toDateOnly(a.updatedAt)}T00:00:00.000Z`));
      return {
        start: a.startDate,
        end,
        input: { startDate: a.startDate, endDate: end, trainingWeekdays: a.trainingWeekdays, dayIds: a.program.days.map((d) => d.id) },
        days: a.program.days,
      };
    });
    const plannedOn = (date: Date): string | null => {
      // The latest assignment that covers the date wins.
      for (let i = windows.length - 1; i >= 0; i--) {
        const w = windows[i];
        if (date < w.start || (w.end && date > w.end)) continue;
        const idx = programDayIndexFor(w.input, date);
        if (idx === null) return null;
        const day = w.days[idx];
        return day.isRestDay ? null : day.name;
      }
      return null;
    };

    // ---- index rows by date
    const sessionsByDate = new Map<string, typeof sessions>();
    for (const s of sessions) {
      const k = toDateOnly(s.scheduledDate);
      sessionsByDate.set(k, [...(sessionsByDate.get(k) ?? []), s]);
    }
    const logByDate = new Map(logs.map((l) => [toDateOnly(l.logDate), l]));
    const checkinByDate = new Map(checkins.map((c) => [toDateOnly(c.forDate), c]));

    const sessionFor = (key: string): DaySession | null => {
      const list = sessionsByDate.get(key);
      if (!list?.length) return null;
      const rank = { COMPLETED: 0, SKIPPED: 1, IN_PROGRESS: 2 } as const;
      const best = [...list].sort((a, b) => rank[a.status] - rank[b.status])[0];
      const done = list.filter((s) => s.status === 'COMPLETED');
      const pool = best.status === 'COMPLETED' ? done : [best];
      const sets = pool.flatMap((s) => s.sets);
      return {
        id: best.id,
        status: best.status,
        title: best.title,
        durationSec: pool.reduce((a, s) => a + (s.durationSec ?? 0), 0) || null,
        rating: best.rating,
        sets: sets.length,
        volumeKg: Math.round(sets.reduce((a, s) => a + (num(s.weightKg) ?? 0) * (s.reps ?? 0), 0)),
      };
    };

    const logValues = (key: string): DayLogValues | null => {
      const l = logByDate.get(key);
      if (!l) return null;
      return {
        weightKg: num(l.weightKg),
        steps: l.steps,
        sleepHours: num(l.sleepHours),
        waterLiters: num(l.waterLiters),
        energy: l.energyLevel,
        mood: l.moodLevel,
        soreness: l.sorenessLevel,
        activeMinutes: l.activeMinutes,
      };
    };

    const buildDays = (start: Date, end: Date): TrackerDay[] => {
      const out: TrackerDay[] = [];
      for (let d = start; d <= end; d = addDays(d, 1)) {
        const key = toDateOnly(d);
        const planned = plannedOn(d);
        const session = sessionFor(key);
        const c = checkinByDate.get(key);
        out.push({
          date: key,
          planned,
          state: dayState(planned !== null, session, key === toDateOnly(today)),
          session,
          log: logValues(key),
          checkin: c ? { id: c.id, reviewed: c.reviewedAt !== null } : null,
        });
      }
      return out;
    };

    const days = buildDays(from, today);
    const prevDays = buildDays(prevFrom, addDays(from, -1));
    const metrics = periodMetrics(days);
    const previous = periodMetrics(prevDays);
    const streak = streaks([...prevDays, ...days]);

    // ---- weight
    const weightPoints = new Map<string, number>();
    for (const m of measurements) {
      const w = num(m.weightKg);
      if (w !== null) weightPoints.set(toDateOnly(m.measuredAt), w);
    }
    for (const l of logs) {
      const w = num(l.weightKg);
      if (w !== null) weightPoints.set(toDateOnly(l.logDate), w); // the daily log wins on the same day
    }
    const allWeights = [...weightPoints.entries()].sort(([a], [b]) => a.localeCompare(b));
    const latestEver = await this.latestWeight(clientId);
    const fromKey = toDateOnly(from);
    const inRange = allWeights.filter(([d]) => d >= fromKey).map(([date, value]) => ({ date, value }));
    const startingKg = num(client.profile?.startingWeightKg) ?? (measurements.find((m) => m.weightKg)?.weightKg?.toNumber() ?? allWeights[0]?.[1] ?? null);
    const goalKg = num(client.profile?.goalWeightKg);
    const currentKg = latestEver ?? startingKg;
    const { goalProgressPct, remainingKg, totalChangeKg } = computeWeightProgress({
      startingKg,
      currentKg,
      goalKg,
    });
    let towardGoalInRange: number | null = null;
    if (goalKg !== null && inRange.length >= 2) {
      const first = inRange[0].value;
      const last = inRange[inRange.length - 1].value;
      const down = startingKg !== null ? goalKg < startingKg : goalKg < first;
      towardGoalInRange = round(down ? first - last : last - first);
    }

    // ---- training detail for the current window
    const currentSessions = sessions.filter((s) => s.status === 'COMPLETED' && toDateOnly(s.scheduledDate) >= fromKey);
    const muscle = new Map<string, number>();
    const byExercise = new Map<string, { name: string; muscleGroup: string; sets: number; best: { weightKg: number; reps: number; e1rm: number; date: string } | null }>();
    for (const s of currentSessions) {
      for (const set of s.sets) {
        muscle.set(set.exercise.muscleGroup, (muscle.get(set.exercise.muscleGroup) ?? 0) + 1);
        const row = byExercise.get(set.exerciseId) ?? { name: set.exercise.name, muscleGroup: set.exercise.muscleGroup, sets: 0, best: null };
        row.sets++;
        const w = num(set.weightKg) ?? 0;
        const reps = set.reps ?? 0;
        const est = e1rm(w, reps);
        if (est > 0 && (!row.best || est > row.best.e1rm)) row.best = { weightKg: w, reps, e1rm: est, date: toDateOnly(s.scheduledDate) };
        byExercise.set(set.exerciseId, row);
      }
    }

    const weighted = [...byExercise.entries()].filter(([, r]) => r.best);
    const earlier = weighted.length
      ? await this.prisma.setLog.findMany({
          where: {
            exerciseId: { in: weighted.map(([id]) => id) },
            completed: true,
            isWarmup: false,
            weightKg: { not: null },
            session: { clientId, status: 'COMPLETED', scheduledDate: { lt: from } },
          },
          select: { exerciseId: true, weightKg: true, reps: true },
          orderBy: [{ session: { scheduledDate: 'desc' } }],
          take: 2000,
        })
      : [];
    const previousBest = new Map<string, number>();
    for (const s of earlier) {
      const est = e1rm(num(s.weightKg) ?? 0, s.reps ?? 0);
      if (est > (previousBest.get(s.exerciseId) ?? 0)) previousBest.set(s.exerciseId, est);
    }
    const lifts = weighted
      .map(([id, r]) => {
        const prev = previousBest.get(id) ?? null;
        return {
          exerciseId: id,
          name: r.name,
          muscleGroup: r.muscleGroup,
          sets: r.sets,
          best: r.best!,
          previousE1rm: prev,
          // A first-ever lift is a baseline, not a record.
          isPersonalBest: prev !== null && r.best!.e1rm > prev,
        };
      })
      .sort((a, b) => Number(b.isPersonalBest) - Number(a.isPersonalBest) || b.sets - a.sets)
      .slice(0, 8);

    const weekly = new Map<string, { weekStart: string; volumeKg: number; sessions: number; minutes: number }>();
    for (const d of days) {
      const k = weekStartOf(d.date);
      const row = weekly.get(k) ?? { weekStart: k, volumeKg: 0, sessions: 0, minutes: 0 };
      if (d.session?.status === 'COMPLETED') {
        row.volumeKg += d.session.volumeKg;
        row.sessions++;
        row.minutes += Math.round((d.session.durationSec ?? 0) / 60);
      }
      weekly.set(k, row);
    }

    // ---- program
    const active = [...assignments].reverse().find((a) => a.status === 'ACTIVE') ?? null;
    const upcoming: { date: string; title: string }[] = [];
    for (let i = 1; i <= 14 && upcoming.length < 5; i++) {
      const d = addDays(today, i);
      const t = plannedOn(d);
      if (t) upcoming.push({ date: toDateOnly(d), title: t });
    }

    // ---- measurements: first vs latest recorded value of each
    const bodyChanges = MEASUREMENTS.map((m) => {
      const rows = measurements.map((r) => ({ date: toDateOnly(r.measuredAt), v: m.pick(r) })).filter((r) => r.v !== null);
      if (rows.length === 0) return null;
      const first = rows[0];
      const last = rows[rows.length - 1];
      return { key: m.key, label: m.label, first: first.v!, firstDate: first.date, latest: last.v!, latestDate: last.date, change: round(last.v! - first.v!) };
    }).filter((x) => x !== null);

    // ---- activity
    const lastActivityAt = [lastSession?.startedAt, lastCheckin?.submittedAt, lastLog?.updatedAt, client.lastLoginAt]
      .filter((d): d is Date => d instanceof Date)
      .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
    const daysSinceActivity = lastActivityAt ? Math.max(0, Math.floor((Date.now() - lastActivityAt.getTime()) / 86_400_000)) : null;
    const programEndsInDays = active?.endDate ? daysBetween(today, active.endDate) : null;

    const plateauFromKey = toDateOnly(addDays(today, -35));
    const weightPlateau = detectWeightPlateau(
      allWeights.filter(([d]) => d >= plateauFromKey).map(([date, value]) => ({ date, value })),
      startingKg,
      goalKg,
    );
    const stalledLifts = detectStrengthStagnation(
      sessions
        .filter((s) => s.status === 'COMPLETED')
        .map((s) => ({
          date: toDateOnly(s.scheduledDate),
          sets: s.sets.map((st) => ({
            exerciseId: st.exerciseId,
            name: st.exercise.name,
            weightKg: num(st.weightKg) ?? 0,
            reps: st.reps ?? 0,
          })),
        })),
    );

    const flags = trackerFlags({
      daysSinceActivity,
      missedLast7: days.slice(-7).filter((d) => d.state === 'missed').length,
      unreviewedCheckins: unreviewed,
      unreadMessages: unread,
      hasProgram: active !== null,
      programEndsInDays,
      metrics,
      prCount: lifts.filter((l) => l.isPersonalBest).length,
      weightTowardGoalKg: towardGoalInRange,
      rangeDays,
      weightPlateau,
      stalledLifts,
      recurringPainCount: recentPainCount,
    });

    const dob = client.profile?.dateOfBirth ?? null;
    const age = dob ? Math.floor(daysBetween(dob, today) / 365.25) : null;

    return {
      range: { days: rangeDays, from: fromKey, to: toDateOnly(today), previousFrom: toDateOnly(prevFrom) },
      client: {
        id: client.id,
        fullName: client.fullName,
        email: client.email,
        phone: client.phone,
        username: client.username,
        status: client.status,
        timezone: client.timezone,
        lastLoginAt: client.lastLoginAt,
        memberSince: client.profile?.startedAt ? toDateOnly(client.profile.startedAt) : toDateOnly(client.createdAt),
        age,
        gender: client.profile?.gender ?? null,
        heightCm: num(client.profile?.heightCm),
        goal: client.profile?.goal ?? null,
        experienceLevel: client.profile?.experienceLevel ?? null,
        injuriesNotes: client.profile?.injuriesNotes ?? null,
      },
      program: active
        ? {
            name: active.program.name,
            startDate: toDateOnly(active.startDate),
            endDate: active.endDate ? toDateOnly(active.endDate) : null,
            week: Math.max(1, Math.floor(daysBetween(active.startDate, today) / 7) + 1),
            trainingWeekdays: active.trainingWeekdays,
            endsInDays: programEndsInDays,
          }
        : null,
      upcoming,
      flags,
      metrics,
      previous,
      streak,
      lastActivityAt,
      daysSinceActivity,
      days,
      weight: {
        startingKg,
        currentKg,
        goalKg,
        targetDate: client.profile?.targetDate ? toDateOnly(client.profile.targetDate) : null,
        goalProgressPct,
        remainingKg,
        totalChangeKg,
        changeInRangeKg: inRange.length >= 2 ? round(inRange[inRange.length - 1].value - inRange[0].value) : null,
        points: inRange,
      },
      weekly: [...weekly.values()],
      muscleSets: [...muscle.entries()].map(([group, sets]) => ({ group, sets })).sort((a, b) => b.sets - a.sets),
      lifts,
      body: bodyChanges,
      checkins: {
        unreviewed,
        recent: [...checkins]
          .reverse()
          .slice(0, 6)
          .map((c) => ({ id: c.id, template: c.template.name, forDate: toDateOnly(c.forDate), submittedAt: c.submittedAt, reviewed: c.reviewedAt !== null, coachReply: c.coachReply })),
      },
      messages: {
        unread,
        last: lastMessage ? { body: lastMessage.body, createdAt: lastMessage.createdAt, fromCoach: lastMessage.senderId !== clientId } : null,
      },
      photos: { count: photoCount, lastTakenAt: lastPhoto ? toDateOnly(lastPhoto.takenAt) : null },
      pinnedNotes,
    };
  }

  private async latestWeight(clientId: string): Promise<number | null> {
    const [log, m] = await Promise.all([
      this.prisma.dailyLog.findFirst({ where: { clientId, weightKg: { not: null } }, orderBy: { logDate: 'desc' }, select: { logDate: true, weightKg: true } }),
      this.prisma.bodyMeasurement.findFirst({ where: { clientId, weightKg: { not: null } }, orderBy: { measuredAt: 'desc' }, select: { measuredAt: true, weightKg: true } }),
    ]);
    if (log && (!m || log.logDate >= m.measuredAt)) return num(log.weightKg);
    return num(m?.weightKg);
  }
}
