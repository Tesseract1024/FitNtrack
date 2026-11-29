import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PainStatus, PainTiming } from '@prisma/client';
import { PainReportsService } from './pain-reports.service';

describe('PainReportsService', () => {
  const clientId = '11111111-1111-4111-8111-111111111111';
  const admin = { id: 'admin-1', role: 'ADMIN' } as never;

  function makeService(overrides: Record<string, unknown> = {}) {
    const prisma = {
      workoutSession: { findFirst: jest.fn().mockResolvedValue({ id: 'sess-1' }) },
      exercise: { findUnique: jest.fn().mockResolvedValue({ id: 'ex-1', name: 'Overhead Press' }) },
      painReport: {
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'pr-1', ...data })),
        findFirst: jest.fn().mockResolvedValue({ id: 'pr-1', clientId, bodyArea: 'Left shoulder', status: PainStatus.ACTIVE, resolvedAt: null }),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'pr-1', ...data })),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: clientId, deletedAt: null }),
      },
      $transaction: jest.fn().mockResolvedValue([[], 0]),
      ...overrides,
    };
    const notifications = {
      notifyCoachesAbout: jest.fn().mockResolvedValue(undefined),
      notify: jest.fn().mockResolvedValue(undefined),
    };
    return { service: new PainReportsService(prisma as never, notifications as never), prisma, notifications };
  }

  it('rejects creating a pain report linked to another client session', async () => {
    const { service } = makeService({
      workoutSession: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    await expect(
      service.createForClient(clientId, 'Asia/Kolkata', {
        sessionId: 'other-session',
        bodyArea: 'Knee',
        severity: 6,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('creates a pain report and notifies coaches', async () => {
    const { service, prisma, notifications } = makeService();
    const res = await service.createForClient(clientId, 'Asia/Kolkata', {
      sessionId: 'sess-1',
      exerciseId: 'ex-1',
      bodyArea: 'Left shoulder',
      severity: 7,
      timing: PainTiming.DURING_WORKOUT,
      notes: 'Pinch at lockout',
    });
    expect(prisma.painReport.create).toHaveBeenCalledTimes(1);
    expect(notifications.notifyCoachesAbout).toHaveBeenCalledTimes(1);
    expect(res.bodyArea).toBe('Left shoulder');
  });

  it('blocks coach response on soft-deleted clients', async () => {
    const { service } = makeService({
      user: { findFirst: jest.fn().mockResolvedValue({ id: clientId, deletedAt: new Date() }) },
    });
    await expect(
      service.respondByAdmin(clientId, 'pr-1', admin, { coachResponse: 'Rest it', status: PainStatus.RESOLVED }),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows coach to respond and resolve an active pain report', async () => {
    const { service, prisma, notifications } = makeService();
    const res = await service.respondByAdmin(clientId, 'pr-1', admin, {
      coachResponse: 'Swap to landmine press this week',
      status: PainStatus.RESOLVED,
    });
    expect(prisma.painReport.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          coachResponse: 'Swap to landmine press this week',
          status: PainStatus.RESOLVED,
        }),
      }),
    );
    expect(notifications.notify).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(PainStatus.RESOLVED);
  });
});
