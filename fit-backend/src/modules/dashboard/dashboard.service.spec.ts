import { PainStatus, Role, UserStatus } from '@prisma/client';
import { DashboardService } from './dashboard.service';

const dec = (n: number) => ({ toNumber: () => n });
const D = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('DashboardService', () => {
  const clientId = '11111111-1111-4111-8111-111111111111';

  it('surfaces plateauAlerts (weight, strength, pain) and painAlerts in overview()', async () => {
    const prisma = {
      user: {
        groupBy: jest.fn().mockResolvedValue([{ status: UserStatus.ACTIVE, _count: { _all: 1 } }]),
        findMany: jest
          .fn()
          // activeClients
          .mockResolvedValueOnce([
            {
              id: clientId,
              fullName: 'Priya Sharma',
              avatarPath: null,
              status: UserStatus.ACTIVE,
              lastLoginAt: new Date(),
              profile: { startingWeightKg: dec(80), goalWeightKg: dec(70) },
              assignments: [],
              dailyLogs: [],
              workoutSessions: [],
              _count: { checkinSubmissions: 0 },
            },
          ])
          // lastActivityMap users
          .mockResolvedValueOnce([{ id: clientId, lastLoginAt: new Date() }]),
      },
      checkinSubmission: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      workoutSession: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([
          { clientId, scheduledDate: D('2026-11-01'), sets: [{ exerciseId: 'ex-1', weightKg: dec(60), reps: 5, exercise: { name: 'Bench Press' } }] },
          { clientId, scheduledDate: D('2026-11-10'), sets: [{ exerciseId: 'ex-1', weightKg: dec(60), reps: 5, exercise: { name: 'Bench Press' } }] },
          { clientId, scheduledDate: D('2026-11-20'), sets: [{ exerciseId: 'ex-1', weightKg: dec(55), reps: 5, exercise: { name: 'Bench Press' } }] },
        ]),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      dailyLog: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([
          { clientId, logDate: D('2026-11-01'), weightKg: dec(78) },
          { clientId, logDate: D('2026-11-15'), weightKg: dec(78.2) },
          { clientId, logDate: D('2026-11-25'), weightKg: dec(78.1) },
        ]),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      checkinTemplate: { findMany: jest.fn().mockResolvedValue([]) },
      painReport: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'p1',
            clientId,
            bodyArea: 'Shoulder',
            severity: 7,
            reportedDate: D('2026-11-25'),
            client: { fullName: 'Priya Sharma' },
            exercise: { name: 'Bench Press' },
          },
        ]),
        groupBy: jest.fn().mockResolvedValue([{ clientId, _count: { _all: 2 } }]),
      },
      bodyMeasurement: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const service = new DashboardService(prisma as never, {} as never, {} as never);
    const res = await service.overview('UTC');

    expect(res.painAlerts).toHaveLength(1);
    expect(res.plateauAlerts.map((a) => a.kind)).toEqual(
      expect.arrayContaining(['weight', 'strength', 'pain']),
    );
    expect(prisma.painReport.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          clientId: { in: [clientId] },
          status: PainStatus.ACTIVE,
        }),
      }),
    );
  });

  it('does not trigger recurring pain alert when < 2 ACTIVE reports exist (e.g. 1 ACTIVE + 1 RESOLVED or 2 RESOLVED)', async () => {
    const prisma = {
      user: {
        groupBy: jest.fn().mockResolvedValue([{ status: UserStatus.ACTIVE, _count: { _all: 1 } }]),
        findMany: jest
          .fn()
          .mockResolvedValueOnce([
            {
              id: clientId,
              fullName: 'Priya Sharma',
              avatarPath: null,
              status: UserStatus.ACTIVE,
              lastLoginAt: new Date(),
              profile: null,
              assignments: [],
              dailyLogs: [],
              workoutSessions: [],
              _count: { checkinSubmissions: 0 },
            },
          ])
          .mockResolvedValueOnce([{ id: clientId, lastLoginAt: new Date() }]),
      },
      checkinSubmission: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]), groupBy: jest.fn().mockResolvedValue([]) },
      workoutSession: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]), groupBy: jest.fn().mockResolvedValue([]) },
      dailyLog: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]), groupBy: jest.fn().mockResolvedValue([]) },
      checkinTemplate: { findMany: jest.fn().mockResolvedValue([]) },
      painReport: {
        findMany: jest.fn().mockResolvedValue([]),
        // groupBy filtered by status: ACTIVE returns count 1 (only 1 ACTIVE; other was RESOLVED)
        groupBy: jest.fn().mockResolvedValue([{ clientId, _count: { _all: 1 } }]),
      },
      bodyMeasurement: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const service = new DashboardService(prisma as never, {} as never, {} as never);
    const res = await service.overview('UTC');
    expect(res.plateauAlerts.filter((a) => a.kind === 'pain')).toHaveLength(0);
  });

  it('includes deleted clients and activePainReports in clientOverview()', async () => {
    const clients = {
      getById: jest.fn().mockResolvedValue({
        id: clientId,
        role: Role.CLIENT,
        timezone: 'UTC',
        createdAt: D('2026-10-01'),
        deletedAt: D('2026-11-20'),
        profile: { startingWeightKg: dec(80), goalWeightKg: dec(72), targetDate: D('2027-02-01') },
      }),
    };
    const programs = { activeAssignmentFor: jest.fn().mockResolvedValue(null) };
    const prisma = {
      checkinTemplate: { findMany: jest.fn().mockResolvedValue([]) },
      workoutSession: { findMany: jest.fn().mockResolvedValue([]) },
      checkinSubmission: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
      dailyLog: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue({ weightKg: dec(76) }) },
      coachNote: { findMany: jest.fn().mockResolvedValue([]) },
      bodyMeasurement: { findFirst: jest.fn().mockResolvedValue(null) },
      progressPhoto: { count: jest.fn().mockResolvedValue(0) },
      painReport: { count: jest.fn().mockResolvedValue(2) },
    };

    const service = new DashboardService(prisma as never, clients as never, programs as never);
    const res = await service.clientOverview(clientId);

    expect(clients.getById).toHaveBeenCalledWith(clientId, { includeDeleted: true });
    expect(res.activePainReports).toBe(2);
    expect(res.weight.remainingKg).toBe(4);
    expect(res.weight.goalProgressPct).toBe(50);
  });
});
