import { BadRequestException } from '@nestjs/common';
import { TrackingService } from './tracking.service';

const dec = (n: number) => ({ toNumber: () => n });

describe('TrackingService', () => {
  const clientId = '11111111-1111-4111-8111-111111111111';

  function makeService() {
    const prisma = {
      dailyLog: {
        upsert: jest.fn().mockImplementation(({ create }) => Promise.resolve({ id: 'log-1', ...create })),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      bodyMeasurement: {
        upsert: jest.fn().mockImplementation(({ create }) => Promise.resolve({ id: 'm-1', ...create })),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      clientProfile: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };
    const storage = {};
    return { service: new TrackingService(prisma as never, storage as never), prisma };
  }

  it('rejects future-dated daily logs', async () => {
    const { service } = makeService();
    await expect(
      service.upsertDailyLog(clientId, 'UTC', { logDate: '2099-01-01', weightKg: 75 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('upserts measurements preserving omitted fields', async () => {
    const { service, prisma } = makeService();
    await service.createMeasurement(clientId, { measuredAt: '2026-11-29', waistCm: 84, notes: 'Fasted' });
    expect(prisma.bodyMeasurement.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { waistCm: 84, notes: 'Fasted' },
      }),
    );
  });

  it('computes weightTrend with DailyLog winning ties and unified goal progress', async () => {
    const { service, prisma } = makeService();
    (prisma.dailyLog.findMany as jest.Mock).mockResolvedValueOnce([
      { logDate: new Date('2026-11-01T00:00:00Z'), weightKg: dec(79) },
      { logDate: new Date('2026-11-29T00:00:00Z'), weightKg: dec(76) },
    ]);
    (prisma.bodyMeasurement.findMany as jest.Mock).mockResolvedValueOnce([
      { measuredAt: new Date('2026-11-01T00:00:00Z'), weightKg: dec(79.5) },
    ]);
    (prisma.clientProfile.findUnique as jest.Mock).mockResolvedValueOnce({
      startingWeightKg: dec(80),
      goalWeightKg: dec(72),
      targetDate: new Date('2027-02-01T00:00:00Z'),
    });
    (prisma.dailyLog.findFirst as jest.Mock).mockResolvedValueOnce({
      logDate: new Date('2026-11-29T00:00:00Z'),
      weightKg: dec(76),
    });

    const trend = await service.weightTrend(clientId, 'UTC', '2026-11-01', '2026-11-29');
    expect(trend.points).toEqual([
      { date: '2026-11-01', weightKg: 79 },
      { date: '2026-11-29', weightKg: 76 },
    ]);
    expect(trend.currentWeightKg).toBe(76);
    expect(trend.totalChangeKg).toBe(-4);
    expect(trend.remainingKg).toBe(4);
    expect(trend.goalProgressPct).toBe(50);
    expect(trend.targetDate).toBe('2027-02-01');
  });
});
