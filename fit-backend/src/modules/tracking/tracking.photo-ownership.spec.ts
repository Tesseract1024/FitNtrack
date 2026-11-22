import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { TrackingService } from './tracking.service';

/** Regression: progress photos follow the same ownership rule as check-in photos. */
describe('Progress photo ownership', () => {
  const A = randomUUID();
  const B = randomUUID();
  const progressPhoto = (owner: string) => `${owner}/progress/${randomUUID()}.jpg`;

  let prisma: { progressPhoto: { create: jest.Mock; findMany: jest.Mock } };
  let storage: { exists: jest.Mock; remove: jest.Mock; getSignedReadUrl: jest.Mock; getSignedReadUrls: jest.Mock };
  let service: TrackingService;

  beforeEach(() => {
    prisma = {
      progressPhoto: {
        create: jest.fn((args: { data: object }) => Promise.resolve({ id: randomUUID(), ...args.data })),
        findMany: jest.fn(),
      },
    };
    storage = {
      exists: jest.fn().mockResolvedValue(true),
      remove: jest.fn(),
      getSignedReadUrl: jest.fn((p: string) => Promise.resolve(`signed:${p}`)),
      getSignedReadUrls: jest.fn((paths: string[]) => Promise.resolve(new Map(paths.map((p) => [p, `signed:${p}`])))),
    };
    service = new TrackingService(prisma as never, storage as never);
  });

  const confirm = (clientId: string, storagePath: string) =>
    service.confirmPhoto(clientId, { storagePath, takenAt: '2026-11-20', mimeType: 'image/jpeg' });

  it("Client A confirms A's photo: success, signed after the check", async () => {
    const path = progressPhoto(A);
    const r = await confirm(A, path);
    expect(r.url).toBe(`signed:${path}`);
  });

  it.each([
    ["B's photo", () => progressPhoto(B)],
    ['traversal that passed the old prefix check', () => `${A}/../${B}/progress/${randomUUID()}.jpg`],
    ['bucket prefix', () => `progress-photos/${A}/progress/${randomUUID()}.jpg`],
  ])('Client A confirming %s is rejected, with no storage call and no signed URL', async (_n, make) => {
    await expect(confirm(A, make())).rejects.toThrow(BadRequestException);
    expect(storage.exists).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
    expect(storage.getSignedReadUrl).not.toHaveBeenCalled();
    expect(prisma.progressPhoto.create).not.toHaveBeenCalled();
  });

  it("listing signs only the client's own paths", async () => {
    const own = progressPhoto(A);
    const foreign = progressPhoto(B);
    prisma.progressPhoto.findMany.mockResolvedValue([
      { id: '1', clientId: A, storagePath: own },
      { id: '2', clientId: A, storagePath: foreign }, // a bad row must never be signed
    ]);
    const list = await service.listPhotos(A, 'Asia/Kolkata');
    expect(storage.getSignedReadUrls).toHaveBeenCalledWith([own]);
    expect(list.find((p) => p.id === '2')?.url).toBeNull();
  });
});
