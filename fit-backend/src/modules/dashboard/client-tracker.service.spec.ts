import { Prisma } from '@prisma/client';
import { ClientTrackerService } from './client-tracker.service';

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const dec = (n: number) => new Prisma.Decimal(n);

/**
 * Wires the service against an in-memory fake of the few Prisma calls it makes.
 * "Today" is pinned by giving the client a timezone and freezing the clock.
 */
function setup() {
  const clientId = '11111111-1111-4111-8111-111111111111';
  const client = {
    id: clientId,
    fullName: 'Asha Rao',
    email: 'asha@example.com',
    phone: null,
    username: 'asha',
    status: 'ACTIVE',
    timezone: 'UTC',
    lastLoginAt: new Date('2026-11-22T06:00:00Z'),
    createdAt: new Date('2026-10-01T00:00:00Z'),
    profile: {
      startingWeightKg: dec(80),
      goalWeightKg: dec(70),
      heightCm: dec(170),
      dateOfBirth: D('1996-05-01'),
      gender: 'FEMALE',
      goal: 'Lose 10 kg',
      experienceLevel: 'Beginner',
      injuriesNotes: null,
      startedAt: D('2026-10-01'),
    },
  };
  // Mon/Wed/Fri plan with two program days, from 2026-11-02.
  const assignment = {
    id: 'a1',
    status: 'ACTIVE',
    startDate: D('2026-11-02'),
    endDate: D('2026-11-27'),
    trainingWeekdays: [1, 3, 5],
    updatedAt: new Date('2026-11-02T00:00:00Z'),
    program: { id: 'p1', name: 'Fat loss phase 1', days: [{ id: 'd1', name: 'Upper', isRestDay: false }, { id: 'd2', name: 'Lower', isRestDay: false }] },
  };
  const benchId = 'e-bench';
  const set = (w: number, reps: number) => ({ exerciseId: benchId, reps, weightKg: dec(w), exercise: { name: 'Bench press', muscleGroup: 'CHEST' } });
  const sessions = [
    // Mon 16 done, Wed 18 skipped, Fri 20 missed; Sat 21 extra
    { id: 's1', scheduledDate: D('2026-11-16'), status: 'COMPLETED', title: 'Upper', durationSec: 3000, rating: 4, completedAt: null, sets: [set(50, 5), set(50, 5)] },
    { id: 's2', scheduledDate: D('2026-11-18'), status: 'SKIPPED', title: 'Lower', durationSec: null, rating: null, completedAt: null, sets: [] },
    { id: 's3', scheduledDate: D('2026-11-21'), status: 'COMPLETED', title: 'Walk', durationSec: 1200, rating: 5, completedAt: null, sets: [] },
  ];
  const prisma = {
    programAssignment: { findMany: jest.fn().mockResolvedValue([assignment]) },
    workoutSession: {
      findMany: jest.fn().mockResolvedValue(sessions),
      findFirst: jest.fn().mockResolvedValue({ startedAt: new Date('2026-11-21T08:00:00Z') }),
    },
    dailyLog: {
      findMany: jest.fn().mockResolvedValue([
        { logDate: D('2026-11-20'), weightKg: dec(78), steps: 9000, sleepHours: dec(7), waterLiters: dec(2.5), energyLevel: 4, moodLevel: 4, sorenessLevel: 2, activeMinutes: 30 },
        { logDate: D('2026-11-22'), weightKg: dec(77), steps: 6000, sleepHours: dec(6), waterLiters: dec(3), energyLevel: 3, moodLevel: 5, sorenessLevel: 3, activeMinutes: null },
      ]),
      findFirst: jest.fn().mockImplementation((args: { orderBy: Record<string, string> }) =>
        Promise.resolve('updatedAt' in args.orderBy ? { updatedAt: new Date('2026-11-22T07:00:00Z') } : { logDate: D('2026-11-22'), weightKg: dec(77) }),
      ),
    },
    checkinSubmission: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'c1', forDate: D('2026-11-22'), submittedAt: new Date(), reviewedAt: null, coachReply: null, template: { name: 'Daily' } },
      ]),
      count: jest.fn().mockResolvedValue(1),
      findFirst: jest.fn().mockResolvedValue({ submittedAt: new Date('2026-11-22T07:00:00Z') }),
    },
    bodyMeasurement: {
      findMany: jest.fn().mockResolvedValue([
        { measuredAt: D('2026-10-01'), weightKg: dec(80), waistCm: dec(90), bodyFatPct: null, neckCm: null, shouldersCm: null, chestCm: null, hipsCm: null, leftArmCm: dec(30), rightArmCm: dec(31), leftThighCm: null, rightThighCm: null, leftCalfCm: null, rightCalfCm: null },
        { measuredAt: D('2026-11-15'), weightKg: dec(78.5), waistCm: dec(86.5), bodyFatPct: null, neckCm: null, shouldersCm: null, chestCm: null, hipsCm: null, leftArmCm: null, rightArmCm: null, leftThighCm: null, rightThighCm: null, leftCalfCm: null, rightCalfCm: null },
      ]),
      findFirst: jest.fn().mockResolvedValue({ measuredAt: D('2026-11-15'), weightKg: dec(78.5) }),
    },
    message: { count: jest.fn().mockResolvedValue(2), findFirst: jest.fn().mockResolvedValue({ body: 'Hi coach', createdAt: new Date(), senderId: clientId }) },
    coachNote: { findMany: jest.fn().mockResolvedValue([]) },
    progressPhoto: { count: jest.fn().mockResolvedValue(3), findFirst: jest.fn().mockResolvedValue({ takenAt: D('2026-11-10') }) },
    painReport: { count: jest.fn().mockResolvedValue(0) },
    setLog: { findMany: jest.fn().mockResolvedValue([{ exerciseId: benchId, weightKg: dec(45), reps: 5 }]) },
  };
  const clients = { getById: jest.fn().mockResolvedValue(client) };
  const service = new ClientTrackerService(prisma as never, clients as never);
  return { service, prisma, clients, clientId };
}

describe('ClientTrackerService.tracker', () => {
  beforeAll(() => {
    jest.useFakeTimers({ now: new Date('2026-11-22T12:00:00Z'), doNotFake: ['nextTick', 'setImmediate'] });
  });
  afterAll(() => jest.useRealTimers());

  it('builds the 7-day ledger with planned, done, skipped, missed, extra and rest days', async () => {
    const { service } = setup();
    const t = await service.tracker('11111111-1111-4111-8111-111111111111', 7);
    expect(t.range).toEqual({ days: 7, from: '2026-11-16', to: '2026-11-22', previousFrom: '2026-11-09' });
    expect(t.days.map((d) => [d.date, d.state, d.planned])).toEqual([
      // Training days since Mon 2 Nov: 2, 4, 6, 9, 11, 13, 16 (7th -> Upper), 18 (Lower), 20 (Upper)
      ['2026-11-16', 'done', 'Upper'],
      ['2026-11-17', 'rest', null],
      ['2026-11-18', 'skipped', 'Lower'],
      ['2026-11-19', 'rest', null],
      ['2026-11-20', 'missed', 'Upper'],
      ['2026-11-21', 'extra', null],
      ['2026-11-22', 'rest', null],
    ]);
    expect(t.metrics).toMatchObject({ planned: 3, completed: 1, skipped: 1, missed: 1, extra: 1, adherencePct: 33, volumeKg: 500, sets: 2, trainingMinutes: 70 });
  });

  it('marks a heavier lift than any earlier one as a personal best', async () => {
    const { service } = setup();
    const t = await service.tracker('11111111-1111-4111-8111-111111111111', 7);
    expect(t.lifts).toHaveLength(1);
    expect(t.lifts[0]).toMatchObject({ name: 'Bench press', isPersonalBest: true, sets: 2 });
    expect(t.lifts[0].best).toMatchObject({ weightKg: 50, reps: 5, e1rm: 58.3 });
    expect(t.muscleSets).toEqual([{ group: 'CHEST', sets: 2 }]);
  });

  it('reports weight against goal, body changes, inbox and flags', async () => {
    const { service } = setup();
    const t = await service.tracker('11111111-1111-4111-8111-111111111111', 7);
    expect(t.weight).toMatchObject({ startingKg: 80, currentKg: 77, goalKg: 70, goalProgressPct: 30, changeInRangeKg: -1 });
    expect(t.body.find((b) => b.key === 'waist')).toMatchObject({ first: 90, latest: 86.5, change: -3.5 });
    expect(t.messages.unread).toBe(2);
    expect(t.client.age).toBe(30);
    expect(t.program).toMatchObject({ name: 'Fat loss phase 1', week: 3, endsInDays: 5 });
    const texts = t.flags.map((f) => f.text);
    expect(texts).toContain('Program ends in 5 days');
    expect(texts).toContain('1 check-in waiting for your review');
    expect(texts).toContain('2 unread messages');
    expect(texts).toContain('1 new personal best in the last 7 days');
    expect(texts).toContain('1 kg closer to goal weight');
  });
});
