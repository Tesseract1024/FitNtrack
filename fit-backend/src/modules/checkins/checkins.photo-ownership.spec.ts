import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CheckinsService } from './checkins.service';

/**
 * Regression: a client must never be able to attach (and so get a signed link
 * to) another client's photo through a check-in PHOTO answer.
 */
describe('Check-in photo ownership', () => {
  const A = randomUUID(); // Client A (from A's JWT)
  const B = randomUUID(); // Client B (from B's JWT)
  const checkinPhoto = (owner: string) => `${owner}/checkin/${randomUUID()}.jpg`;

  const template = {
    id: randomUUID(),
    name: 'Monthly review',
    frequency: 'MONTHLY',
    dueDayOfMonth: null,
    questions: [{ id: randomUUID(), label: 'Front photo', type: 'PHOTO', isRequired: true, options: [], unit: null }],
  };
  const qid = template.questions[0].id;

  let prisma: {
    checkinTemplate: { findMany: jest.Mock };
    checkinSubmission: { findUnique: jest.Mock; upsert: jest.Mock };
  };
  let storage: { getSignedReadUrls: jest.Mock; getSignedReadUrl: jest.Mock };
  let service: CheckinsService;

  beforeEach(() => {
    prisma = {
      checkinTemplate: { findMany: jest.fn().mockResolvedValue([template]) },
      checkinSubmission: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn((args: { create: { clientId: string } }) =>
          Promise.resolve({ id: randomUUID(), clientId: args.create.clientId, clientNotes: null, template: { name: template.name }, answers: [] }),
        ),
      },
    };
    storage = {
      getSignedReadUrls: jest.fn((paths: string[]) => Promise.resolve(new Map(paths.map((p) => [p, `signed:${p}`])))),
      getSignedReadUrl: jest.fn(),
    };
    const notifications = { notifyCoachesAbout: jest.fn(), notify: jest.fn() };
    service = new CheckinsService(prisma as never, { log: jest.fn() } as never, storage as never, notifications as never);
  });

  const submit = (clientId: string, valuePath: string) =>
    service.submit(clientId, 'Asia/Kolkata', { templateId: template.id, answers: [{ questionId: qid, valuePath }] });

  const storedPath = () =>
    (prisma.checkinSubmission.upsert.mock.calls[0] as [{ create: { answers: { create: { valuePath?: string }[] } } }])[0].create.answers
      .create[0].valuePath;

  // ------------------------------------------------------------ submit ---

  it("Client A submits A's photo: success", async () => {
    const path = checkinPhoto(A);
    await expect(submit(A, path)).resolves.toBeDefined();
    expect(storedPath()).toBe(path);
  });

  it("Client A submits B's photo: rejected", async () => {
    await expect(submit(A, checkinPhoto(B))).rejects.toThrow(BadRequestException);
    expect(prisma.checkinSubmission.upsert).not.toHaveBeenCalled();
  });

  it("Client B submits B's photo: success", async () => {
    const path = checkinPhoto(B);
    await expect(submit(B, path)).resolves.toBeDefined();
    expect(storedPath()).toBe(path);
  });

  it("Client B submits A's photo: rejected", async () => {
    await expect(submit(B, checkinPhoto(A))).rejects.toThrow(BadRequestException);
    expect(prisma.checkinSubmission.upsert).not.toHaveBeenCalled();
  });

  it('rejected submissions never generate signed URLs', async () => {
    await expect(submit(A, checkinPhoto(B))).rejects.toThrow();
    await expect(submit(B, checkinPhoto(A))).rejects.toThrow();
    expect(storage.getSignedReadUrls).not.toHaveBeenCalled();
    expect(storage.getSignedReadUrl).not.toHaveBeenCalled();
    expect(prisma.checkinSubmission.upsert).not.toHaveBeenCalled();
  });

  it.each([
    ['path traversal into B', () => `${A}/../${B}/checkin/${randomUUID()}.jpg`],
    ['traversal inside own folder', () => `${A}/checkin/../../${B}/checkin/${randomUUID()}.jpg`],
    ['bucket-prefixed path', () => `progress-photos/${A}/checkin/${randomUUID()}.jpg`],
    ['full storage URL', () => `https://x.supabase.co/storage/v1/object/progress-photos/${A}/checkin/${randomUUID()}.jpg`],
    ['leading slash', () => `/${A}/checkin/${randomUUID()}.jpg`],
    ['progress folder (not a check-in upload)', () => `${A}/progress/${randomUUID()}.jpg`],
    ['unknown folder', () => `${A}/other/${randomUUID()}.jpg`],
    ['extra segment', () => `${A}/checkin/x/${randomUUID()}.jpg`],
    ['file name not issued by the API', () => `${A}/checkin/me.jpg`],
    ['disallowed file type', () => `${A}/checkin/${randomUUID()}.svg`],
    ['owner id in other case', () => `${A.toUpperCase()}/checkin/${randomUUID()}.jpg`],
    ['empty string', () => ''],
  ])('rejects an invalid path: %s', async (_name, make) => {
    await expect(submit(A, make())).rejects.toThrow(BadRequestException);
    expect(prisma.checkinSubmission.upsert).not.toHaveBeenCalled();
    expect(storage.getSignedReadUrls).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------- retrieval ---

  describe('reading a submission', () => {
    const stored = (owner: string, paths: string[]) => ({
      id: randomUUID(),
      clientId: owner,
      answers: paths.map((p) => ({ valuePath: p })),
    });

    it("signs only the owner's check-in photos, never a foreign path saved before the fix", async () => {
      const own = checkinPhoto(A);
      const foreign = checkinPhoto(B);
      prisma.checkinSubmission.findUnique.mockResolvedValue(stored(A, [own, foreign]));

      const result = await service.getSubmission('id', A);

      expect(storage.getSignedReadUrls).toHaveBeenCalledWith([own]);
      expect(result.photoUrls).toEqual({ [own]: `signed:${own}` });
      expect(Object.keys(result.photoUrls)).not.toContain(foreign);
    });

    it("the coach's view (no client filter) applies the same rule", async () => {
      const own = checkinPhoto(B);
      prisma.checkinSubmission.findUnique.mockResolvedValue(stored(B, [own, checkinPhoto(A), `${B}/../${A}/checkin/x.jpg`]));
      await service.getSubmission('id');
      expect(storage.getSignedReadUrls).toHaveBeenCalledWith([own]);
    });

    it("Client A cannot read B's submission at all", async () => {
      prisma.checkinSubmission.findUnique.mockResolvedValue(stored(B, [checkinPhoto(B)]));
      await expect(service.getSubmission('id', A)).rejects.toThrow('Check-in not found');
      expect(storage.getSignedReadUrls).not.toHaveBeenCalled();
    });
  });
});
