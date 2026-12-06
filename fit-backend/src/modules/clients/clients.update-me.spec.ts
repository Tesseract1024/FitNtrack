import { ClientsService } from './clients.service';

describe('ClientsService.updateMe field isolation', () => {
  const userId = '11111111-1111-4111-8111-111111111111';

  it('strips admin-only baseline fields (startingWeightKg, startedAt, targetDate) even if passed to updateMe', async () => {
    const prisma = {
      user: {
        findFirst: jest.fn().mockResolvedValueOnce({
          id: userId,
          email: 'client@example.com',
          username: 'client1',
          usernameType: 'CUSTOM',
          phone: null,
          role: 'CLIENT',
        }).mockResolvedValue(null),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: userId, ...data })),
      },
    };
    const service = new ClientsService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    // Simulate a bypassed DTO payload attempting to tamper with coach-managed fields
    await service.updateMe(userId, {
      fullName: 'Updated Name',
      goalWeightKg: 70,
      dateOfBirth: '1995-05-10',
      gender: 'FEMALE',
      startingWeightKg: 120,
      startedAt: '2020-01-01',
      targetDate: '2025-01-01',
    } as never);

    const call = (prisma.user.update as jest.Mock).mock.calls[0][0];
    const upsertCreate = call.data.profile.upsert.create;
    expect(upsertCreate.goalWeightKg).toBe(70);
    expect(upsertCreate.gender).toBe('FEMALE');
    expect(upsertCreate.dateOfBirth).toEqual(new Date('1995-05-10T00:00:00.000Z'));
    expect(upsertCreate.startingWeightKg).toBeUndefined();
    expect(upsertCreate.startedAt).toBeUndefined();
    expect(upsertCreate.targetDate).toBeUndefined();
  });
});
