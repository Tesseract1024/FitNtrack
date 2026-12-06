import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, SessionStatus } from '@prisma/client';
import { addDays, parseDateOnly, resolveRange, toDateOnly, todayIn } from '@/common/utils/date.util';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { NotificationsService } from '@/infrastructure/notifications/notifications.service';
import { ProgramsService } from '../programs/programs.service';
import { CompleteSessionDto, SaveSetsDto, SkipSessionDto, StartSessionDto } from './dto/workout.dto';
import { programDayIndexFor } from './schedule.util';
import { e1rm } from '../dashboard/tracker.logic';

const num = (d: Prisma.Decimal | number | null | undefined): number | null =>
  d === null || d === undefined ? null : typeof d === 'number' ? d : d.toNumber();

const sessionInclude = {
  programDay: { select: { id: true, dayNumber: true, name: true } },
  assignment: { select: { id: true, program: { select: { id: true, name: true } } } },
  sets: {
    orderBy: [{ exerciseId: 'asc' }, { setNumber: 'asc' }],
    include: {
      exercise: {
        select: {
          id: true,
          name: true,
          muscleGroup: true,
          equipment: true,
          thumbnailUrl: true,
          youtubeVideoId: true,
          attachmentName: true,
          attachmentMime: true,
        },
      },
    },
  },
} satisfies Prisma.WorkoutSessionInclude;

export type SessionDetail = Prisma.WorkoutSessionGetPayload<{ include: typeof sessionInclude }>;

export interface ScheduleEntry {
  date: string;
  isTrainingDay: boolean;
  programDay: { id: string; dayNumber: number; name: string; isRestDay: boolean; exerciseCount: number } | null;
  session: { id: string; status: SessionStatus; completedAt: Date | null } | null;
}

@Injectable()
export class WorkoutsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly programs: ProgramsService,
    private readonly notifications: NotificationsService,
  ) {}

  // ----------------------------------------------------------- schedule ---

  /** Active program for the client, including full day/exercise detail. */
  async currentProgram(clientId: string) {
    const assignment = await this.programs.activeAssignmentFor(clientId);
    if (!assignment) return null;
    return assignment;
  }

  async schedule(clientId: string, timezone: string, from?: string, to?: string): Promise<ScheduleEntry[]> {
    const range = resolveRange(from, to, timezone, 7);
    if (range.to.getTime() - range.from.getTime() > 92 * 86_400_000) {
      throw new BadRequestException('Schedule range cannot exceed 92 days');
    }

    const assignment = await this.programs.activeAssignmentFor(clientId);
    const sessions = await this.prisma.workoutSession.findMany({
      where: { clientId, scheduledDate: { gte: range.from, lte: range.to } },
      select: { id: true, status: true, completedAt: true, scheduledDate: true, programDayId: true },
    });

    const days = assignment?.program.days ?? [];
    const scheduleInput = assignment
      ? {
          startDate: assignment.startDate,
          endDate: assignment.endDate,
          trainingWeekdays: assignment.trainingWeekdays,
          dayIds: days.map((d) => d.id),
        }
      : null;

    const entries: ScheduleEntry[] = [];
    for (let d = range.from; d <= range.to; d = addDays(d, 1)) {
      const idx = scheduleInput ? programDayIndexFor(scheduleInput, d) : null;
      const scheduledDay = idx === null ? null : days[idx];
      const session =
        sessions.find((s) => toDateOnly(s.scheduledDate) === toDateOnly(d) && (!scheduledDay || s.programDayId === scheduledDay.id)) ??
        sessions.find((s) => toDateOnly(s.scheduledDate) === toDateOnly(d)) ??
        null;
      const day = scheduledDay ?? (session?.programDayId ? (days.find((x) => x.id === session.programDayId) ?? null) : null);
      entries.push({
        date: toDateOnly(d),
        isTrainingDay: scheduledDay !== null ? !scheduledDay.isRestDay : session?.programDayId != null,
        programDay: day
          ? { id: day.id, dayNumber: day.dayNumber, name: day.name, isRestDay: day.isRestDay, exerciseCount: day.exercises.length }
          : null,
        session: session ? { id: session.id, status: session.status, completedAt: session.completedAt } : null,
      });
    }
    return entries;
  }

  /**
   * Everything the app needs to render "today": the program day with target
   * sets/reps, each exercise's video, and the last time the client performed
   * each exercise so they can beat it.
   */
  async today(clientId: string, timezone: string, dateStr?: string) {
    const date = dateStr ? parseDateOnly(dateStr) : todayIn(timezone);
    const assignment = await this.programs.activeAssignmentFor(clientId);

    const days = assignment?.program.days ?? [];
    const idx = assignment
      ? programDayIndexFor(
          {
            startDate: assignment.startDate,
            endDate: assignment.endDate,
            trainingWeekdays: assignment.trainingWeekdays,
            dayIds: days.map((d) => d.id),
          },
          date,
        )
      : null;
    const programDay = idx === null ? null : days[idx];

    const programSession = programDay
      ? await this.prisma.workoutSession.findFirst({
          where: { clientId, scheduledDate: date, programDayId: programDay.id },
          include: sessionInclude,
        })
      : null;

    // Never replace a scheduled programmed session with a custom session.
    // On rest days / flexible days / off-days / no-program, surface an in-progress
    // session (programmed or custom) first, else a completed session on that date.
    let session = programSession;
    if (!session) {
      session = await this.prisma.workoutSession.findFirst({
        where: { clientId, scheduledDate: date, status: 'IN_PROGRESS' },
        include: sessionInclude,
        orderBy: { startedAt: 'desc' },
      });
    }
    if (!session && (!programDay || programDay.isRestDay)) {
      session = await this.prisma.workoutSession.findFirst({
        where: { clientId, scheduledDate: date, status: 'COMPLETED' },
        include: sessionInclude,
        orderBy: [{ completedAt: 'desc' }, { startedAt: 'desc' }],
      });
    }

    const effectiveProgramDay =
      session?.programDayId ? (days.find((d) => d.id === session.programDayId) ?? programDay) : programDay;

    const exerciseIds = [
      ...(effectiveProgramDay ? effectiveProgramDay.exercises.map((e) => e.exerciseId) : []),
      ...(session ? session.sets.map((s) => s.exerciseId) : []),
    ];
    const previous = exerciseIds.length > 0 ? await this.lastPerformance(clientId, [...new Set(exerciseIds)]) : {};

    return {
      date: toDateOnly(date),
      assignment: assignment
        ? { id: assignment.id, programId: assignment.programId, programName: assignment.program.name }
        : null,
      programDay: effectiveProgramDay,
      session,
      previous,
    };
  }

  private async findCustomSessionForDate(
    clientId: string,
    scheduledDate: Date,
    includeCompleted: boolean,
  ): Promise<SessionDetail | null> {
    const inProgress = await this.prisma.workoutSession.findFirst({
      where: { clientId, scheduledDate, programDayId: null, status: 'IN_PROGRESS' },
      include: sessionInclude,
      orderBy: { startedAt: 'desc' },
    });
    if (inProgress || !includeCompleted) return inProgress;
    return this.prisma.workoutSession.findFirst({
      where: { clientId, scheduledDate, programDayId: null, status: 'COMPLETED' },
      include: sessionInclude,
      orderBy: [{ completedAt: 'desc' }, { startedAt: 'desc' }],
    });
  }

  // ----------------------------------------------------------- sessions ---

  async listSessions(clientId: string, timezone: string, from?: string, to?: string): Promise<SessionDetail[]> {
    const range = resolveRange(from, to, timezone, 30);
    return this.prisma.workoutSession.findMany({
      where: { clientId, scheduledDate: { gte: range.from, lte: range.to } },
      include: sessionInclude,
      orderBy: [{ scheduledDate: 'desc' }, { startedAt: 'desc' }],
    });
  }

  async getSession(sessionId: string, clientId?: string): Promise<SessionDetail> {
    const session = await this.prisma.workoutSession.findUnique({ where: { id: sessionId }, include: sessionInclude });
    if (!session || (clientId && session.clientId !== clientId)) throw new NotFoundException('Session not found');
    return session;
  }

  /**
   * Rich coach-facing breakdown for a single session: prescribed vs logged
   * sets, total volume, per-exercise volume delta vs the client's previous
   * completed session, and Personal Best (PB) flags.
   */
  async getCoachSessionDetail(sessionId: string) {
    const session = await this.prisma.workoutSession.findUnique({
      where: { id: sessionId },
      include: {
        ...sessionInclude,
        programDay: {
          select: {
            id: true,
            dayNumber: true,
            name: true,
            exercises: {
              orderBy: { sortOrder: 'asc' },
              include: {
                exercise: {
                  select: {
                    id: true,
                    name: true,
                    muscleGroup: true,
                    equipment: true,
                    thumbnailUrl: true,
                    youtubeVideoId: true,
                    attachmentName: true,
                    attachmentMime: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!session) throw new NotFoundException('Session not found');

    const setsByExercise = new Map<string, typeof session.sets>();
    for (const s of session.sets) {
      const list = setsByExercise.get(s.exerciseId) ?? [];
      list.push(s);
      setsByExercise.set(s.exerciseId, list);
    }

    type PrescribedMeta = {
      exerciseId: string;
      name: string;
      muscleGroup: string;
      equipment: string | null;
      targetSets: number | null;
      targetReps: string | null;
      targetWeightKg: number | null;
      targetRpe: number | null;
      notes: string | null;
    };

    const ordered: PrescribedMeta[] = [];
    const seen = new Set<string>();
    for (const pe of session.programDay?.exercises ?? []) {
      seen.add(pe.exerciseId);
      ordered.push({
        exerciseId: pe.exerciseId,
        name: pe.exercise.name,
        muscleGroup: pe.exercise.muscleGroup,
        equipment: pe.exercise.equipment ?? null,
        targetSets: pe.targetSets,
        targetReps: pe.targetReps,
        targetWeightKg: num(pe.targetWeightKg),
        targetRpe: num(pe.targetRpe),
        notes: pe.notes ?? null,
      });
    }
    for (const s of session.sets) {
      if (seen.has(s.exerciseId)) continue;
      seen.add(s.exerciseId);
      ordered.push({
        exerciseId: s.exerciseId,
        name: s.exercise.name,
        muscleGroup: s.exercise.muscleGroup,
        equipment: s.exercise.equipment ?? null,
        targetSets: null,
        targetReps: null,
        targetWeightKg: null,
        targetRpe: null,
        notes: null,
      });
    }

    const exerciseIds = ordered.map((e) => e.exerciseId);
    const earlierSets = exerciseIds.length
      ? await this.prisma.setLog.findMany({
          where: {
            exerciseId: { in: exerciseIds },
            completed: true,
            isWarmup: false,
            session: {
              clientId: session.clientId,
              status: SessionStatus.COMPLETED,
              id: { not: session.id },
              scheduledDate: { lte: session.scheduledDate },
            },
          },
          select: {
            exerciseId: true,
            sessionId: true,
            weightKg: true,
            reps: true,
            session: { select: { scheduledDate: true } },
          },
          orderBy: [{ session: { scheduledDate: 'desc' } }, { setNumber: 'asc' }],
          take: 2000,
        })
      : [];

    const prevSessionIdByEx = new Map<string, string>();
    const prevVolumeByEx = new Map<string, number>();
    const prevBestE1rmByEx = new Map<string, number>();

    for (const row of earlierSets) {
      const w = num(row.weightKg) ?? 0;
      const reps = row.reps ?? 0;
      const est = e1rm(w, reps);
      if (est > (prevBestE1rmByEx.get(row.exerciseId) ?? 0)) {
        prevBestE1rmByEx.set(row.exerciseId, est);
      }
      const firstPrevSession = prevSessionIdByEx.get(row.exerciseId) ?? row.sessionId;
      if (!prevSessionIdByEx.has(row.exerciseId)) {
        prevSessionIdByEx.set(row.exerciseId, firstPrevSession);
      }
      if (row.sessionId === firstPrevSession) {
        prevVolumeByEx.set(row.exerciseId, (prevVolumeByEx.get(row.exerciseId) ?? 0) + w * reps);
      }
    }

    let totalVolumeKg = 0;
    let prescribedSets = 0;
    let loggedSets = 0;

    const exercises = ordered.map((meta, idx) => {
      const exSets = (setsByExercise.get(meta.exerciseId) ?? []).sort((a, b) => a.setNumber - b.setNumber);
      let volumeKg = 0;
      let bestE1rmInSession = 0;
      for (const s of exSets) {
        if (!s.completed) continue;
        loggedSets++;
        if (s.isWarmup) continue;
        const w = num(s.weightKg) ?? 0;
        const reps = s.reps ?? 0;
        volumeKg += w * reps;
        const est = e1rm(w, reps);
        if (est > bestE1rmInSession) bestE1rmInSession = est;
      }
      volumeKg = Math.round(volumeKg * 10) / 10;
      totalVolumeKg += volumeKg;
      if (meta.targetSets) prescribedSets += meta.targetSets;

      const prevVolRaw = prevVolumeByEx.get(meta.exerciseId);
      const previousVolumeKg = prevVolRaw !== undefined ? Math.round(prevVolRaw * 10) / 10 : null;
      const volumeDeltaKg = previousVolumeKg !== null ? Math.round((volumeKg - previousVolumeKg) * 10) / 10 : null;
      const prevBest = prevBestE1rmByEx.get(meta.exerciseId) ?? 0;
      const isPb = bestE1rmInSession > 0 && prevBest > 0 && bestE1rmInSession > prevBest;

      return {
        letter: idx < 26 ? String.fromCharCode(65 + idx) : String(idx + 1),
        ...meta,
        volumeKg,
        previousVolumeKg,
        volumeDeltaKg,
        isPb,
        sets: exSets.map((s) => ({
          id: s.id,
          setNumber: s.setNumber,
          reps: s.reps,
          weightKg: num(s.weightKg),
          rpe: num(s.rpe),
          durationSec: s.durationSec,
          distanceM: s.distanceM,
          isWarmup: s.isWarmup,
          completed: s.completed,
          notes: s.notes,
        })),
      };
    });

    if (prescribedSets === 0) prescribedSets = Math.max(loggedSets, session.sets.length);

    return {
      ...session,
      summary: {
        totalVolumeKg: Math.round(totalVolumeKg * 10) / 10,
        loggedSets,
        prescribedSets,
      },
      exercises,
    };
  }

  async startSession(clientId: string, timezone: string, dto: StartSessionDto): Promise<SessionDetail> {
    const scheduledDate = dto.scheduledDate ? parseDateOnly(dto.scheduledDate) : todayIn(timezone);
    const assignment = await this.programs.activeAssignmentFor(clientId);

    let programDayId: string | null = null;
    let title = dto.title?.trim() || 'Custom workout';

    if (dto.programDayId) {
      const day = assignment?.program.days.find((d) => d.id === dto.programDayId);
      if (!day) throw new BadRequestException('That day is not part of your current program');
      programDayId = day.id;
      title = day.name;
    } else if (!dto.title?.trim() && assignment) {
      const days = assignment.program.days;
      const idx = programDayIndexFor(
        {
          startDate: assignment.startDate,
          endDate: assignment.endDate,
          trainingWeekdays: assignment.trainingWeekdays,
          dayIds: days.map((d) => d.id),
        },
        scheduledDate,
      );
      if (idx !== null) {
        programDayId = days[idx].id;
        title = days[idx].name;
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (programDayId) {
        // Resume rather than duplicate
        const existing = await tx.workoutSession.findFirst({
          where: { clientId, scheduledDate, programDayId, status: { in: ['IN_PROGRESS', 'COMPLETED'] } },
          include: sessionInclude,
        });
        if (existing) return existing;
      } else {
        // Resume an existing IN_PROGRESS custom session with the same title on this date
        // rather than creating duplicates, while never reopening COMPLETED sessions.
        const existingCustom = await tx.workoutSession.findFirst({
          where: {
            clientId,
            scheduledDate,
            programDayId: null,
            status: 'IN_PROGRESS',
            title: { equals: title, mode: 'insensitive' },
          },
          include: sessionInclude,
          orderBy: { startedAt: 'desc' },
        });
        if (existingCustom) return existingCustom;
      }

      return tx.workoutSession.create({
        data: {
          clientId,
          assignmentId: programDayId ? assignment?.id : null,
          programDayId,
          scheduledDate,
          title,
        },
        include: sessionInclude,
      });
    });
  }

  async saveSets(sessionId: string, clientId: string, dto: SaveSetsDto): Promise<SessionDetail> {
    const session = await this.getSession(sessionId, clientId);
    if (session.status === 'SKIPPED') throw new BadRequestException('Cannot log sets on a skipped session');

    const exerciseIds = [...new Set(dto.sets.map((s) => s.exerciseId))];
    const known = await this.prisma.exercise.count({ where: { id: { in: exerciseIds } } });
    if (known !== exerciseIds.length) throw new BadRequestException('Unknown exercise id in sets');

    await this.prisma.$transaction(
      dto.sets.map((s) =>
        this.prisma.setLog.upsert({
          where: { sessionId_exerciseId_setNumber: { sessionId, exerciseId: s.exerciseId, setNumber: s.setNumber } },
          create: {
            sessionId,
            exerciseId: s.exerciseId,
            setNumber: s.setNumber,
            reps: s.reps,
            weightKg: s.weightKg,
            durationSec: s.durationSec,
            distanceM: s.distanceM,
            rpe: s.rpe,
            isWarmup: s.isWarmup ?? false,
            completed: s.completed ?? true,
            notes: s.notes,
          },
          update: {
            reps: s.reps,
            weightKg: s.weightKg,
            durationSec: s.durationSec,
            distanceM: s.distanceM,
            rpe: s.rpe,
            isWarmup: s.isWarmup,
            completed: s.completed,
            notes: s.notes,
            loggedAt: new Date(),
          },
        }),
      ),
    );
    return this.getSession(sessionId, clientId);
  }

  async deleteSet(sessionId: string, clientId: string, exerciseId: string, setNumber: number): Promise<void> {
    await this.getSession(sessionId, clientId);
    await this.prisma.setLog.deleteMany({ where: { sessionId, exerciseId, setNumber } });
  }

  async completeSession(sessionId: string, clientId: string, dto: CompleteSessionDto): Promise<SessionDetail> {
    const session = await this.getSession(sessionId, clientId);
    if (session.status === 'SKIPPED') throw new BadRequestException('Session was skipped');

    const isAlreadyCompleted = session.status === 'COMPLETED';
    const completedAt = new Date();
    const computedDurationSec = Math.round((completedAt.getTime() - session.startedAt.getTime()) / 1000);

    const { done, firstCompletion } = await this.prisma.$transaction(async (tx) => {
      const transitioned = isAlreadyCompleted
        ? { count: 0 }
        : await tx.workoutSession.updateMany({
            where: { id: sessionId, status: 'IN_PROGRESS' },
            data: { status: 'COMPLETED' },
          });

      const updated = await tx.workoutSession.update({
        where: { id: sessionId },
        data: {
          status: 'COMPLETED',
          ...(isAlreadyCompleted ? {} : { completedAt }),
          ...(dto.durationSec !== undefined
            ? { durationSec: dto.durationSec }
            : isAlreadyCompleted
              ? {}
              : { durationSec: computedDurationSec }),
          ...(dto.rating !== undefined ? { rating: dto.rating } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        },
        include: sessionInclude,
      });
      return { done: updated, firstCompletion: !isAlreadyCompleted && transitioned.count === 1 };
    });
    // Only the first completion notifies (finishing again just updates notes/rating).
    if (firstCompletion) {
      const mins = done.durationSec ? Math.round(done.durationSec / 60) : null;
      await this.notifications.notifyCoachesAbout(clientId, (name) => ({
        type: 'workout_completed',
        title: `${name} finished ${done.title}`,
        body: [mins ? `${mins} min` : null, dto.rating ? `rated ${dto.rating}/5` : null, dto.notes?.trim() || null]
          .filter(Boolean)
          .join('. ') || null,
        link: `client:${clientId}`,
      }));
    }
    return done;
  }

  async skipSession(sessionId: string, clientId: string, dto: SkipSessionDto): Promise<SessionDetail> {
    const session = await this.getSession(sessionId, clientId);
    if (session.status === 'COMPLETED') throw new BadRequestException('Session already completed');
    const skipped = await this.prisma.workoutSession.update({
      where: { id: sessionId },
      data: { status: 'SKIPPED', notes: dto.notes, completedAt: new Date() },
      include: sessionInclude,
    });
    if (session.status !== 'SKIPPED') {
      await this.notifications.notifyCoachesAbout(clientId, (name) => ({
        type: 'workout_skipped',
        title: `${name} skipped ${skipped.title}`,
        body: dto.notes?.trim() || null,
        link: `client:${clientId}`,
      }));
    }
    return skipped;
  }

  /** Clients may only delete sessions they have not completed. */
  async deleteSession(sessionId: string, clientId: string): Promise<void> {
    const session = await this.getSession(sessionId, clientId);
    if (session.status === 'COMPLETED') {
      throw new ForbiddenException('Completed sessions cannot be deleted. Ask your coach if this was a mistake.');
    }
    await this.prisma.workoutSession.delete({ where: { id: sessionId } });
  }

  // ------------------------------------------------------------ history ---

  /** Recent sets + best set per exercise, for progress charts. */
  async exerciseHistory(clientId: string, exerciseId: string, limit = 20) {
    const exercise = await this.prisma.exercise.findUnique({
      where: { id: exerciseId },
      select: { id: true, name: true, muscleGroup: true, youtubeVideoId: true },
    });
    if (!exercise) throw new NotFoundException('Exercise not found');

    const sets = await this.prisma.setLog.findMany({
      where: { exerciseId, isWarmup: false, completed: true, session: { clientId, status: 'COMPLETED' } },
      include: { session: { select: { id: true, scheduledDate: true } } },
      orderBy: [{ session: { scheduledDate: 'desc' } }, { setNumber: 'asc' }],
      take: 500,
    });

    // Group into sessions (most recent first), keep `limit` sessions
    const bySession = new Map<string, { sessionId: string; date: string; sets: typeof sets }>();
    for (const s of sets) {
      const key = s.session.id;
      if (!bySession.has(key)) {
        if (bySession.size >= limit) continue;
        bySession.set(key, { sessionId: key, date: toDateOnly(s.session.scheduledDate), sets: [] });
      }
      bySession.get(key)!.sets.push(s);
    }

    let best: { weightKg: number; reps: number; date: string; estimated1Rm: number } | null = null;
    for (const s of sets) {
      const w = s.weightKg?.toNumber() ?? 0;
      const r = s.reps ?? 0;
      if (w <= 0 || r <= 0) continue;
      const e1rm = r === 1 ? Math.round(w * 10) / 10 : Math.round(w * (1 + r / 30) * 10) / 10; // Epley
      if (!best || e1rm > best.estimated1Rm) {
        best = { weightKg: w, reps: r, date: toDateOnly(s.session.scheduledDate), estimated1Rm: e1rm };
      }
    }

    return { exercise, best, sessions: [...bySession.values()] };
  }

  /** Last completed set(s) per exercise, keyed by exerciseId. */
  private async lastPerformance(clientId: string, exerciseIds: string[]) {
    const result: Record<string, { date: string; sets: { setNumber: number; reps: number | null; weightKg: number | null }[] }> = {};
    if (exerciseIds.length === 0) return result;

    const perExercise = await Promise.all(
      exerciseIds.map((exerciseId) =>
        this.prisma.setLog.findMany({
          where: { exerciseId, isWarmup: false, session: { clientId, status: 'COMPLETED' } },
          include: { session: { select: { id: true, scheduledDate: true } } },
          orderBy: [{ session: { scheduledDate: 'desc' } }, { setNumber: 'asc' }],
          take: 30,
        }),
      ),
    );

    for (const recent of perExercise) {
      let latestSessionId: string | undefined;
      for (const s of recent) {
        latestSessionId ??= s.session.id;
        if (latestSessionId !== s.session.id) continue;
        result[s.exerciseId] ??= { date: toDateOnly(s.session.scheduledDate), sets: [] };
        result[s.exerciseId].sets.push({
          setNumber: s.setNumber,
          reps: s.reps,
          weightKg: s.weightKg?.toNumber() ?? null,
        });
      }
    }
    return result;
  }
}
