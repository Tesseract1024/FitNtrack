import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role, ScreeningStatus } from '@prisma/client';
import { ScreeningClearedGuard } from '@/common/guards/screening-cleared.guard';
import { NotImpersonatingGuard } from '@/common/guards/not-impersonating.guard';
import { HealthScreeningService } from './health-screening.service';

describe('HealthScreeningService & Guards', () => {
  const clientId = '11111111-1111-4111-8111-111111111111';
  const adminId = '22222222-2222-4222-8222-222222222222';
  const clientUser = { id: clientId, email: 'c@test.com', username: 'client1', fullName: 'Test Client', timezone: 'Asia/Kolkata', role: Role.CLIENT };
  const adminUser = { id: adminId, email: 'a@test.com', username: 'coach1', fullName: 'Coach Admin', timezone: 'Asia/Kolkata', role: Role.ADMIN };

  function makeService() {
    const prisma: Record<string, any> = {
      healthScreening: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      user: {
        findFirst: jest.fn(),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
    };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    const notifications = {
      notify: jest.fn().mockResolvedValue(undefined),
      notifyCoachesAbout: jest.fn().mockResolvedValue(undefined),
    };
    return {
      service: new HealthScreeningService(prisma as never, audit as never, notifications as never),
      prisma,
      audit,
      notifications,
    };
  }

  const allNoDto = {
    q1HeartProblems: false,
    q2ChestPain: false,
    q3DizzinessFainting: false,
    q4JointMuscleBack: false,
    q5HealthCondition: false,
    q6Medication: false,
    q7RecentSurgeryInjury: false,
    confirmHonestAnswers: true,
    confirmInjuryRisk: true,
    confirmInformCoach: true,
    agreed: true,
  };

  it('returns PENDING and blocks dashboard for a new client', async () => {
    const { service, prisma } = makeService();
    (prisma.healthScreening.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.healthScreening.count as jest.Mock).mockResolvedValue(0);

    const status = await service.getClientStatus(clientId);
    expect(status.required).toBe(true);
    expect(status.canAccessDashboard).toBe(false);
    expect(status.status).toBe(ScreeningStatus.PENDING);
  });

  it('clears client when all 7 answers are NO and all 3 checkboxes + agreement are true', async () => {
    const { service, prisma, audit } = makeService();
    (prisma.healthScreening.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.healthScreening.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'scr-1',
      submittedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      reviewedAt: null,
      reviewedById: null,
      coachReviewNotes: null,
      medicalClearanceReceived: false,
      medicalClearanceNotes: null,
      medicalClearanceDate: null,
      ...data,
    }));

    const res = await service.submit(clientId, allNoDto, clientUser);
    expect(res.status).toBe(ScreeningStatus.CLEARED);
    expect(res.canAccessDashboard).toBe(true);
    expect(res.required).toBe(false);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'health_screening.cleared', subjectId: clientId }),
    );
  });

  it('flags NEEDS_FOLLOW_UP and notifies coaches when any answer is YES', async () => {
    const { service, prisma, notifications } = makeService();
    (prisma.healthScreening.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.healthScreening.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'scr-2',
      submittedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      reviewedAt: null,
      reviewedById: null,
      coachReviewNotes: null,
      medicalClearanceReceived: false,
      medicalClearanceNotes: null,
      medicalClearanceDate: null,
      ...data,
    }));

    const res = await service.submit(
      clientId,
      { ...allNoDto, q4JointMuscleBack: true, currentInjuriesDiscomfort: 'Mild knee soreness' },
      clientUser,
    );
    expect(res.status).toBe(ScreeningStatus.NEEDS_FOLLOW_UP);
    expect(res.canAccessDashboard).toBe(false);
    expect(res.submission.medicalClearanceRequired).toBe(true);
    expect(notifications.notifyCoachesAbout).toHaveBeenCalled();
  });

  it('records DECLINED when client selects I Don\'t Agree and keeps access restricted', async () => {
    const { service, prisma, notifications } = makeService();
    (prisma.healthScreening.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.healthScreening.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'scr-3',
      submittedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      reviewedAt: null,
      reviewedById: null,
      coachReviewNotes: null,
      medicalClearanceReceived: false,
      medicalClearanceNotes: null,
      medicalClearanceDate: null,
      ...data,
    }));

    const res = await service.submit(clientId, { ...allNoDto, agreed: false }, clientUser);
    expect(res.status).toBe(ScreeningStatus.DECLINED);
    expect(res.canAccessDashboard).toBe(false);
    expect(notifications.notifyCoachesAbout).toHaveBeenCalled();
  });

  it('rejects agreement if any of the 3 checkboxes is unchecked', async () => {
    const { service } = makeService();
    await expect(
      service.submit(clientId, { ...allNoDto, confirmInjuryRisk: false }, clientUser),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents duplicate submission when already CLEARED for current form version', async () => {
    const { service, prisma } = makeService();
    (prisma.healthScreening.findFirst as jest.Mock).mockResolvedValue({
      id: 'scr-1',
      status: ScreeningStatus.CLEARED,
      formVersion: '1.0',
    });

    await expect(service.submit(clientId, allNoDto, clientUser)).rejects.toThrow(ConflictException);
  });

  it('strips private coachReviewNotes from client history', async () => {
    const { service, prisma } = makeService();
    (prisma.healthScreening.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'scr-1',
        clientId,
        formVersion: '1.0',
        ...allNoDto,
        currentInjuriesDiscomfort: null,
        additionalNotes: null,
        status: ScreeningStatus.CLEARED,
        submittedAt: new Date(),
        reviewedAt: new Date(),
        reviewedById: adminId,
        coachReviewNotes: 'PRIVATE COACH NOTE',
        medicalClearanceRequired: false,
        medicalClearanceReceived: false,
        medicalClearanceNotes: 'PRIVATE CLEARANCE NOTE',
        medicalClearanceDate: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const history = await service.getClientHistory(clientId);
    expect(history).toHaveLength(1);
    expect((history[0] as unknown as Record<string, unknown>).coachReviewNotes).toBeUndefined();
    expect((history[0] as unknown as Record<string, unknown>).medicalClearanceNotes).toBeUndefined();
  });

  it('allows coach to clear a flagged submission and notifies client', async () => {
    const { service, prisma, notifications, audit } = makeService();
    (prisma.healthScreening.findUnique as jest.Mock).mockResolvedValue({
      id: 'scr-2',
      clientId,
      status: ScreeningStatus.NEEDS_FOLLOW_UP,
    });
    (prisma.healthScreening.update as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'scr-2',
      clientId,
      ...data,
    }));

    const updated = await service.reviewScreening(
      'scr-2',
      {
        status: ScreeningStatus.CLEARED,
        coachReviewNotes: 'Cleared after physio note',
        medicalClearanceRequired: true,
        medicalClearanceReceived: true,
        medicalClearanceDate: '2026-12-07',
      },
      adminUser,
    );
    expect(updated.status).toBe(ScreeningStatus.CLEARED);
    expect(notifications.notify).toHaveBeenCalledWith(
      clientId,
      expect.objectContaining({ type: 'health_screening_cleared' }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'health_screening.reviewed' }),
    );
  });

  it('ScreeningClearedGuard blocks un-cleared CLIENT and allows CLEARED CLIENT, ADMIN, and impersonation', async () => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as unknown as Reflector;
    const screening = { isClientCleared: jest.fn() };
    const guard = new ScreeningClearedGuard(reflector, screening as never);
    const makeCtx = (user: unknown) =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
      }) as never;

    screening.isClientCleared.mockResolvedValueOnce(false);
    await expect(guard.canActivate(makeCtx(clientUser))).rejects.toThrow(ForbiddenException);

    screening.isClientCleared.mockResolvedValueOnce(true);
    await expect(guard.canActivate(makeCtx(clientUser))).resolves.toBe(true);

    await expect(guard.canActivate(makeCtx(adminUser))).resolves.toBe(true);
    await expect(
      guard.canActivate(makeCtx({ ...clientUser, impersonatedBy: adminId })),
    ).resolves.toBe(true);
  });

  it('NotImpersonatingGuard blocks admin-impersonating consent submission', () => {
    const guard = new NotImpersonatingGuard();
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({ user: { ...clientUser, impersonatedBy: adminId } }),
      }),
    } as never;
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });
});
