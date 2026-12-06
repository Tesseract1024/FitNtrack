import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SetLogDto } from './dto/workout.dto';
import { WorkoutsService } from './workouts.service';

describe('WorkoutsService (custom sessions, ownership & resumption)', () => {
  const clientId = '11111111-1111-4111-8111-111111111111';
  const otherClientId = '22222222-2222-4222-8222-222222222222';

  function makeService(overrides: Record<string, unknown> = {}) {
    const prisma = {
      workoutSession: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'new-sess', sets: [], ...data })),
        update: jest.fn().mockImplementation(({ where, data }) => Promise.resolve({ id: where.id, sets: [], ...data })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        delete: jest.fn().mockResolvedValue(undefined),
      },
      setLog: {
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      exercise: {
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn().mockResolvedValue({ id: 'ex-1', name: 'Bench Press', muscleGroup: 'CHEST', youtubeVideoId: null }),
      },
      $transaction: jest.fn().mockImplementation((arg: unknown) =>
        typeof arg === 'function' ? (arg as (tx: unknown) => unknown)(prisma) : Promise.all(arg as Promise<unknown>[]),
      ),
      ...overrides,
    };
    const programs = {
      activeAssignmentFor: jest.fn().mockResolvedValue(null),
    };
    const notifications = {
      notifyCoachesAbout: jest.fn().mockResolvedValue(undefined),
    };
    return {
      service: new WorkoutsService(prisma as never, programs as never, notifications as never),
      prisma,
      programs,
      notifications,
    };
  }

  it('returns an in-progress custom session in today() when client has no active assignment', async () => {
    const customSession = {
      id: 'cust-1',
      clientId,
      programDayId: null,
      title: 'Zone 2 Run',
      status: 'IN_PROGRESS',
      sets: [{ exerciseId: 'ex-1' }],
    };
    const { service, prisma } = makeService();
    (prisma.workoutSession.findFirst as jest.Mock).mockResolvedValueOnce(customSession);

    const res = await service.today(clientId, 'Asia/Kolkata', '2026-11-30');
    expect(res.assignment).toBeNull();
    expect(res.programDay).toBeNull();
    expect(res.session).toEqual(customSession);
    expect(prisma.workoutSession.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ clientId, status: 'IN_PROGRESS' }),
      }),
    );
  });

  it('surfaces a flexible or catch-up programmed session and its programDay in today()', async () => {
    const day1 = { id: 'day-1', dayNumber: 1, name: 'Push Day', isRestDay: false, exercises: [] };
    const flexSession = {
      id: 'sess-flex',
      clientId,
      programDayId: 'day-1',
      title: 'Push Day',
      status: 'IN_PROGRESS',
      sets: [],
    };
    const { service, prisma, programs } = makeService();
    programs.activeAssignmentFor.mockResolvedValue({
      id: 'assign-flex',
      programId: 'prog-flex',
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
      trainingWeekdays: [],
      program: { id: 'prog-flex', name: '1-Month Flex', days: [day1] },
    });
    (prisma.workoutSession.findFirst as jest.Mock).mockResolvedValueOnce(flexSession);

    const res = await service.today(clientId, 'UTC', '2026-12-06');
    expect(res.programDay).toEqual(day1);
    expect(res.session).toEqual(flexSession);
  });

  it('returns a custom session in today() on a rest day', async () => {
    const restDay = { id: 'day-rest', dayNumber: 1, name: 'Rest & Walk', isRestDay: true, exercises: [] };
    const customSession = {
      id: 'cust-rest',
      clientId,
      programDayId: null,
      title: 'Mobility Flow',
      status: 'IN_PROGRESS',
      sets: [],
    };
    const { service, prisma, programs } = makeService();
    programs.activeAssignmentFor.mockResolvedValue({
      id: 'assign-1',
      programId: 'prog-1',
      startDate: new Date('2026-11-30T00:00:00.000Z'), // Monday (ISO 1)
      endDate: null,
      trainingWeekdays: [1],
      program: { id: 'prog-1', name: 'PPL', days: [restDay] },
    });
    // First findFirst checks programSession (none), second checks IN_PROGRESS custom session
    (prisma.workoutSession.findFirst as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(customSession);

    const res = await service.today(clientId, 'UTC', '2026-11-30');
    expect(res.programDay).toEqual(restDay);
    expect(res.session).toEqual(customSession);
  });

  it('preserves scheduled programmed workouts and never replaces them with custom sessions', async () => {
    const trainDay = { id: 'day-1', dayNumber: 1, name: 'Upper A', isRestDay: false, exercises: [] };
    const progSession = { id: 'prog-sess', clientId, programDayId: 'day-1', status: 'COMPLETED', sets: [] };
    const { service, prisma, programs } = makeService();
    programs.activeAssignmentFor.mockResolvedValue({
      id: 'assign-1',
      programId: 'prog-1',
      startDate: new Date('2026-11-30T00:00:00.000Z'),
      endDate: null,
      trainingWeekdays: [1],
      program: { id: 'prog-1', name: 'Upper/Lower', days: [trainDay] },
    });
    (prisma.workoutSession.findFirst as jest.Mock).mockResolvedValueOnce(progSession);

    const res = await service.today(clientId, 'UTC', '2026-11-30');
    expect(res.session).toEqual(progSession);
    expect(prisma.workoutSession.findFirst).toHaveBeenCalledTimes(1);
  });

  it('resumes an existing IN_PROGRESS custom session in startSession() without creating a duplicate', async () => {
    const existing = { id: 'cust-1', clientId, programDayId: null, title: 'Zone 2 Run', status: 'IN_PROGRESS', sets: [] };
    const { service, prisma } = makeService();
    (prisma.workoutSession.findFirst as jest.Mock).mockResolvedValueOnce(existing);

    const res = await service.startSession(clientId, 'UTC', { scheduledDate: '2026-11-30', title: 'Zone 2 Run' });
    expect(res).toEqual(existing);
    expect(prisma.workoutSession.create).not.toHaveBeenCalled();
  });

  it('does not reopen a COMPLETED custom session in startSession(), allowing multiple sessions per day', async () => {
    const { service, prisma } = makeService();
    (prisma.workoutSession.findFirst as jest.Mock).mockResolvedValueOnce(null);

    const res = await service.startSession(clientId, 'UTC', { scheduledDate: '2026-11-30', title: 'Evening Run' });
    expect(prisma.workoutSession.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: 'IN_PROGRESS', programDayId: null }),
      }),
    );
    expect(prisma.workoutSession.create).toHaveBeenCalledTimes(1);
    expect(res.title).toBe('Evening Run');
  });

  it('enforces client ownership in getSession()', async () => {
    const { service, prisma } = makeService();
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce({ id: 's-1', clientId: otherClientId, sets: [] });
    await expect(service.getSession('s-1', clientId)).rejects.toThrow(NotFoundException);
  });

  it('forbids deleting COMPLETED sessions', async () => {
    const { service, prisma } = makeService();
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce({ id: 's-1', clientId, status: 'COMPLETED', sets: [] });
    await expect(service.deleteSession('s-1', clientId)).rejects.toThrow(ForbiddenException);
    expect(prisma.workoutSession.delete).not.toHaveBeenCalled();
  });

  it('loads and updates the exact selected sessionId when multiple sessions exist on one date', async () => {
    const { service, prisma } = makeService();
    const s2 = { id: 'sess-2', clientId, title: 'Evening Run', scheduledDate: new Date('2026-11-29T00:00:00Z'), status: 'COMPLETED', sets: [] };
    (prisma.workoutSession.findUnique as jest.Mock)
      .mockResolvedValueOnce(s2)
      .mockResolvedValueOnce(s2);

    await service.saveSets('sess-2', clientId, {
      sets: [{ exerciseId: 'ex-1', setNumber: 1, reps: 10, weightKg: 50, completed: true }],
    });

    expect(prisma.workoutSession.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'sess-2' } }),
    );
    expect(prisma.setLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sessionId_exerciseId_setNumber: { sessionId: 'sess-2', exerciseId: 'ex-1', setNumber: 1 } },
      }),
    );
  });

  it('blocks saving sets to another client session', async () => {
    const { service, prisma } = makeService();
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'other-sess',
      clientId: otherClientId,
      status: 'IN_PROGRESS',
      sets: [],
    });

    await expect(
      service.saveSets('other-sess', clientId, {
        sets: [{ exerciseId: 'ex-1', setNumber: 1, reps: 8, weightKg: 40 }],
      }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.setLog.upsert).not.toHaveBeenCalled();
  });

  it('persists explicit null for cleared optional set fields while preserving other fields', async () => {
    const { service, prisma } = makeService();
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValue({
      id: 'sess-clear',
      clientId,
      status: 'IN_PROGRESS',
      sets: [],
    });

    await service.saveSets('sess-clear', clientId, {
      sets: [
        {
          exerciseId: 'ex-1',
          setNumber: 1,
          weightKg: null,
          reps: null,
          rpe: null,
          durationSec: null,
          distanceM: null,
          notes: null,
          isWarmup: false,
          completed: true,
        },
        {
          exerciseId: 'ex-1',
          setNumber: 2,
          weightKg: 80,
          reps: 8,
          rpe: 8,
          durationSec: null,
          distanceM: null,
          notes: 'Keep me',
          isWarmup: false,
          completed: true,
        },
      ],
    });

    expect(prisma.setLog.upsert).toHaveBeenCalledTimes(2);
    const firstUpsert = (prisma.setLog.upsert as jest.Mock).mock.calls[0][0];
    expect(firstUpsert.update).toEqual(
      expect.objectContaining({
        weightKg: null,
        reps: null,
        rpe: null,
        durationSec: null,
        distanceM: null,
        notes: null,
      }),
    );
    const secondUpsert = (prisma.setLog.upsert as jest.Mock).mock.calls[1][0];
    expect(secondUpsert.update).toEqual(
      expect.objectContaining({
        weightKg: 80,
        reps: 8,
        rpe: 8,
        durationSec: null,
        distanceM: null,
        notes: 'Keep me',
      }),
    );
  });

  it('validates SetLogDto: accepts null for cleared optional fields and rejects invalid numbers', async () => {
    const valid = plainToInstance(SetLogDto, {
      exerciseId: '11111111-1111-4111-8111-111111111111',
      setNumber: 1,
      weightKg: null,
      reps: null,
      rpe: null,
      durationSec: null,
      distanceM: null,
      notes: null,
    });
    expect(await validate(valid)).toHaveLength(0);

    const invalid = plainToInstance(SetLogDto, {
      exerciseId: '11111111-1111-4111-8111-111111111111',
      setNumber: 1,
      weightKg: -5,
      rpe: 12,
    });
    const errors = await validate(invalid);
    expect(errors.map((e) => e.property)).toEqual(expect.arrayContaining(['weightKg', 'rpe']));
  });

  it('deletes only the targeted (sessionId, exerciseId, setNumber) and blocks cross-client deleteSet', async () => {
    const { service, prisma } = makeService();
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'sess-1',
      clientId,
      status: 'IN_PROGRESS',
      sets: [],
    });

    await service.deleteSet('sess-1', clientId, 'ex-1', 4);
    expect(prisma.setLog.deleteMany).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1', exerciseId: 'ex-1', setNumber: 4 },
    });

    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'other-sess',
      clientId: otherClientId,
      status: 'IN_PROGRESS',
      sets: [],
    });
    await expect(service.deleteSet('other-sess', clientId, 'ex-1', 4)).rejects.toThrow(NotFoundException);
  });

  it('completes an IN_PROGRESS session, calculating durationSec and setting completedAt', async () => {
    const { service, prisma, notifications } = makeService();
    const existing = {
      id: 'sess-prog',
      clientId,
      title: 'Upper A',
      status: 'IN_PROGRESS',
      startedAt: new Date(Date.now() - 2700 * 1000),
      completedAt: null,
      durationSec: null,
      sets: [],
    };
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce(existing);

    await service.completeSession('sess-prog', clientId, { rating: 5, notes: 'Strong day' });

    const call = (prisma.workoutSession.update as jest.Mock).mock.calls[0][0];
    expect(call.where).toEqual({ id: 'sess-prog' });
    expect(call.data.status).toBe('COMPLETED');
    expect(call.data.completedAt).toBeInstanceOf(Date);
    expect(call.data.durationSec).toBeGreaterThanOrEqual(2695);
    expect(call.data.durationSec).toBeLessThanOrEqual(2705);
    expect(call.data.rating).toBe(5);
    expect(call.data.notes).toBe('Strong day');
    expect(notifications.notifyCoachesAbout).toHaveBeenCalledTimes(1);
  });

  it('preserves durationSec and completedAt when updating only notes on a COMPLETED session', async () => {
    const { service, prisma, notifications } = makeService();
    const originalCompletedAt = new Date('2026-11-29T08:45:00Z');
    const existing = {
      id: 'sess-done-notes',
      clientId,
      title: 'Upper A',
      status: 'COMPLETED',
      startedAt: new Date('2026-11-29T08:00:00Z'),
      completedAt: originalCompletedAt,
      durationSec: 2700,
      rating: 5,
      notes: 'Initial note',
      sets: [],
    };
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce(existing);

    await service.completeSession('sess-done-notes', clientId, { notes: 'Updated note' });

    const call = (prisma.workoutSession.update as jest.Mock).mock.calls[0][0];
    expect(call.data).toEqual({ status: 'COMPLETED', notes: 'Updated note' });
    expect(call.data).not.toHaveProperty('durationSec');
    expect(call.data).not.toHaveProperty('completedAt');
    expect(call.data).not.toHaveProperty('rating');
    expect(notifications.notifyCoachesAbout).not.toHaveBeenCalled();
  });

  it('preserves durationSec and completedAt when updating only rating on a COMPLETED session', async () => {
    const { service, prisma, notifications } = makeService();
    const existing = {
      id: 'sess-done-rating',
      clientId,
      title: 'Upper A',
      status: 'COMPLETED',
      startedAt: new Date('2026-11-29T08:00:00Z'),
      completedAt: new Date('2026-11-29T08:45:00Z'),
      durationSec: 2700,
      rating: 5,
      notes: 'Initial note',
      sets: [],
    };
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce(existing);

    await service.completeSession('sess-done-rating', clientId, { rating: 3 });

    const call = (prisma.workoutSession.update as jest.Mock).mock.calls[0][0];
    expect(call.data).toEqual({ status: 'COMPLETED', rating: 3 });
    expect(call.data).not.toHaveProperty('durationSec');
    expect(call.data).not.toHaveProperty('completedAt');
    expect(call.data).not.toHaveProperty('notes');
    expect(notifications.notifyCoachesAbout).not.toHaveBeenCalled();
  });

  it('updates rating and notes on a COMPLETED session while preserving durationSec and completedAt', async () => {
    const { service, prisma, notifications } = makeService();
    const existing = {
      id: 'sess-done',
      clientId,
      title: 'Upper A',
      status: 'COMPLETED',
      startedAt: new Date('2026-11-29T08:00:00Z'),
      completedAt: new Date('2026-11-29T08:45:00Z'),
      durationSec: 2700,
      sets: [],
    };
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce(existing);

    await service.completeSession('sess-done', clientId, { rating: 4, notes: 'Updated note' });

    const call = (prisma.workoutSession.update as jest.Mock).mock.calls[0][0];
    expect(call.where).toEqual({ id: 'sess-done' });
    expect(call.data).toEqual({ status: 'COMPLETED', rating: 4, notes: 'Updated note' });
    expect(call.data).not.toHaveProperty('durationSec');
    expect(call.data).not.toHaveProperty('completedAt');
    expect(notifications.notifyCoachesAbout).not.toHaveBeenCalled();
  });

  it('respects explicitly provided durationSec on both IN_PROGRESS and COMPLETED sessions', async () => {
    const { service, prisma } = makeService();
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'sess-1',
      clientId,
      title: 'Upper A',
      status: 'IN_PROGRESS',
      startedAt: new Date('2026-11-29T08:00:00Z'),
      sets: [],
    });
    await service.completeSession('sess-1', clientId, { durationSec: 1800, rating: 4 });
    expect((prisma.workoutSession.update as jest.Mock).mock.calls[0][0].data.durationSec).toBe(1800);

    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'sess-2',
      clientId,
      title: 'Upper A',
      status: 'COMPLETED',
      startedAt: new Date('2026-11-29T08:00:00Z'),
      completedAt: new Date('2026-11-29T08:45:00Z'),
      durationSec: 2700,
      sets: [],
    });
    await service.completeSession('sess-2', clientId, { durationSec: 2400 });
    const call2 = (prisma.workoutSession.update as jest.Mock).mock.calls[1][0];
    expect(call2.data).toEqual({ status: 'COMPLETED', durationSec: 2400 });
    expect(call2.data).not.toHaveProperty('completedAt');
  });

  it('rejects completing another client session', async () => {
    const { service, prisma } = makeService();
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'other-sess',
      clientId: otherClientId,
      status: 'IN_PROGRESS',
      startedAt: new Date(),
      sets: [],
    });

    await expect(service.completeSession('other-sess', clientId, { rating: 5 })).rejects.toThrow(NotFoundException);
    expect(prisma.workoutSession.update).not.toHaveBeenCalled();
  });

  it('suppresses duplicate coach notification when concurrent completeSession loses the status transition', async () => {
    const { service, prisma, notifications } = makeService();
    (prisma.workoutSession.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'sess-race',
      clientId,
      title: 'Upper A',
      status: 'IN_PROGRESS',
      startedAt: new Date('2026-11-29T08:00:00Z'),
      sets: [],
    });
    (prisma.workoutSession.updateMany as jest.Mock).mockResolvedValueOnce({ count: 0 });

    await service.completeSession('sess-race', clientId, { rating: 4 });
    expect(notifications.notifyCoachesAbout).not.toHaveBeenCalled();
  });

  describe('exerciseHistory Epley 1RM calculation', () => {
    const dec = (n: number) => ({ toNumber: () => n });
    const makeSet = (sessionId: string, date: string, weightKg: number | null, reps: number | null) => ({
      id: `${sessionId}-${weightKg}-${reps}`,
      setNumber: 1,
      weightKg: weightKg != null ? dec(weightKg) : null,
      reps,
      session: { id: sessionId, scheduledDate: new Date(`${date}T00:00:00.000Z`) },
    });

    it('returns exact weight when reps === 1 (100 kg × 1 = 100 kg, 80 kg × 1 = 80 kg)', async () => {
      const { service, prisma } = makeService();
      (prisma.setLog.findMany as jest.Mock).mockResolvedValueOnce([
        makeSet('s1', '2026-11-20', 100, 1),
      ]);
      const res100 = await service.exerciseHistory(clientId, 'ex-1');
      expect(res100.best?.estimated1Rm).toBe(100);

      (prisma.setLog.findMany as jest.Mock).mockResolvedValueOnce([
        makeSet('s2', '2026-11-21', 80, 1),
      ]);
      const res80 = await service.exerciseHistory(clientId, 'ex-1');
      expect(res80.best?.estimated1Rm).toBe(80);
    });

    it('computes Epley formula for multi-rep sets (60×5 = 70 kg, 40×10 = 53.3 kg)', async () => {
      const { service, prisma } = makeService();
      (prisma.setLog.findMany as jest.Mock).mockResolvedValueOnce([
        makeSet('s1', '2026-11-20', 60, 5),
      ]);
      const res60 = await service.exerciseHistory(clientId, 'ex-1');
      expect(res60.best?.estimated1Rm).toBe(70);

      (prisma.setLog.findMany as jest.Mock).mockResolvedValueOnce([
        makeSet('s2', '2026-11-21', 40, 10),
      ]);
      const res40 = await service.exerciseHistory(clientId, 'ex-1');
      expect(res40.best?.estimated1Rm).toBe(53.3);
    });

    it('picks the true best across mixed sets and safely ignores null/zero values', async () => {
      const { service, prisma } = makeService();
      (prisma.setLog.findMany as jest.Mock).mockResolvedValueOnce([
        makeSet('s1', '2026-11-18', null, 5),
        makeSet('s2', '2026-11-19', 100, 0),
        makeSet('s3', '2026-11-20', 80, 1),
        makeSet('s4', '2026-11-21', 75, 5), // 87.5 kg
      ]);
      const res = await service.exerciseHistory(clientId, 'ex-1');
      expect(res.best).toEqual({
        weightKg: 75,
        reps: 5,
        date: '2026-11-21',
        estimated1Rm: 87.5,
      });
      expect(res.sessions).toHaveLength(4);
    });
  });
});
