import { Role } from '@prisma/client';
import { NotificationsService, shortDay } from './notifications.service';

describe('NotificationsService', () => {
  const prisma = {
    notification: { createMany: jest.fn(), findMany: jest.fn(), count: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
  };
  const service = new NotificationsService(prisma as never);

  beforeEach(() => jest.clearAllMocks());

  it('saves one row per distinct user and trims long text', async () => {
    await service.notify(['a', 'b', 'a', ''], { type: 'program_assigned', title: 'x'.repeat(300), body: 'y'.repeat(900), link: 'program' });
    const data = (prisma.notification.createMany.mock.calls[0] as [{ data: { userId: string; title: string; body: string }[] }])[0].data;
    expect(data.map((d) => d.userId)).toEqual(['a', 'b']);
    expect(data[0].title).toHaveLength(160);
    expect(data[0].body).toHaveLength(500);
  });

  it('never throws: a failed notification must not fail the action that caused it', async () => {
    prisma.notification.createMany.mockRejectedValueOnce(new Error('db down'));
    await expect(service.notify('a', { type: 't', title: 'x' })).resolves.toBeUndefined();
  });

  it('tells every active coach about a client', async () => {
    prisma.user.findUnique.mockResolvedValue({ fullName: 'Hunar', role: Role.CLIENT });
    prisma.user.findMany.mockResolvedValue([{ id: 'coach1' }, { id: 'coach2' }]);
    await service.notifyCoachesAbout('c1', (name) => ({ type: 'workout_completed', title: `${name} finished Upper` }));
    const data = (prisma.notification.createMany.mock.calls[0] as [{ data: { userId: string; title: string }[] }])[0].data;
    expect(data.map((d) => d.userId)).toEqual(['coach1', 'coach2']);
    expect(data[0].title).toBe('Hunar finished Upper');
  });

  it("does not notify when the 'client' is a coach logging their own training", async () => {
    prisma.user.findUnique.mockResolvedValue({ fullName: 'Coach', role: Role.ADMIN });
    await service.notifyCoachesAbout('coach1', () => ({ type: 'workout_completed', title: 'x' }));
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });

  it('only marks the caller’s own notifications as read', async () => {
    await service.markRead('me', 'n1');
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { id: 'n1', userId: 'me', readAt: null },
      data: { readAt: expect.any(Date) as Date },
    });
  });

  it('formats DATE columns without shifting the day', () => {
    expect(shortDay(new Date('2026-11-24T00:00:00.000Z'))).toBe('24 Nov');
  });
});
