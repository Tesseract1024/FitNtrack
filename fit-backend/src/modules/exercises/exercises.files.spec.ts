import { BadRequestException, NotFoundException } from '@nestjs/common';
import { cleanFileName, isLibraryFilePath } from '@/common/utils/exercise-file.util';
import { ExercisesService } from './exercises.service';

const U = '0b8c2a4e-1d2f-4a6b-9c8d-7e6f5a4b3c2d';
const admin = { id: 'a1', email: 'coach@x.in', username: 'coach', fullName: 'Coach', role: 'ADMIN', timezone: 'Asia/Kolkata' } as never;

describe('exercise file paths', () => {
  it('accepts only paths the API issues, with a matching type', () => {
    expect(isLibraryFilePath(`library/${U}.pdf`)).toBe(true);
    expect(isLibraryFilePath(`library/${U}.pdf`, 'application/pdf')).toBe(true);
    expect(isLibraryFilePath(`library/${U}.xlsx`, 'application/pdf')).toBe(false);
    expect(isLibraryFilePath(`${U}/progress/${U}.jpg`)).toBe(false); // a client's photo
    expect(isLibraryFilePath(`library/../${U}/checkin/${U}.pdf`)).toBe(false);
    expect(isLibraryFilePath(`library/${U}.exe`)).toBe(false);
    expect(isLibraryFilePath(null)).toBe(false);
  });

  it('cleans display names', () => {
    expect(cleanFileName('Hip mobility.PDF', 'pdf')).toBe('Hip mobility.pdf');
    expect(cleanFileName('a/b\\c:d*?.xlsx', 'xlsx')).toBe('a b c d.xlsx');
    expect(cleanFileName('   ', 'csv')).toBe('workout-guide.csv');
  });
});

function setup(existing: Record<string, unknown> | null = null, fileExists = true) {
  const row = (over: Record<string, unknown> = {}) => ({
    id: 'e1',
    name: 'Hip mobility',
    description: null,
    instructions: null,
    muscleGroup: 'MOBILITY',
    secondaryMuscles: [],
    equipment: null,
    videoUrl: null,
    youtubeVideoId: null,
    thumbnailUrl: null,
    attachmentPath: null,
    attachmentName: null,
    attachmentMime: null,
    attachmentSize: null,
    tags: [],
    createdById: 'a1',
    createdAt: new Date(),
    updatedAt: new Date(),
    archivedAt: null,
    ...over,
  });
  const prisma = {
    exercise: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve(row(data))),
      update: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve(row({ ...(existing ?? {}), ...data }))),
      findUnique: jest.fn(() => Promise.resolve(existing ? row(existing) : null)),
    },
  };
  const storage = {
    exists: jest.fn(() => Promise.resolve(fileExists)),
    remove: jest.fn(() => Promise.resolve()),
    createSignedUpload: jest.fn((path: string) => Promise.resolve({ path, uploadUrl: 'https://s/u', token: 't', expiresInSeconds: 7200 })),
    getSignedReadUrl: jest.fn(() => Promise.resolve('https://s/read')),
  };
  const audit = { log: jest.fn(() => Promise.resolve()) };
  const service = new ExercisesService(prisma as never, audit as never, storage as never);
  return { service, prisma, storage };
}

describe('ExercisesService files', () => {
  const attachment = { path: `library/${U}.pdf`, name: 'Hip mobility.pdf', mimeType: 'application/pdf', sizeBytes: 1000 };

  it('issues a library path for the right extension', async () => {
    const { service, storage } = setup();
    const r = await service.requestFileUpload({ fileName: 'Plan.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', sizeBytes: 10 });
    expect(r.path).toMatch(/^library\/[0-9a-f-]{36}\.xlsx$/);
    expect(r.name).toBe('Plan.xlsx');
    expect(storage.createSignedUpload).toHaveBeenCalledWith(r.path);
  });

  it('creates an exercise with a file and never returns the storage path', async () => {
    const { service } = setup();
    const v = await service.create({ name: 'Hip mobility', attachment }, admin);
    expect(v.attachment).toEqual({ name: 'Hip mobility.pdf', mimeType: 'application/pdf', sizeBytes: 1000, kind: 'pdf' });
    expect(JSON.stringify(v)).not.toContain('library/');
  });

  it('rejects a path the API did not issue (for example another client photo)', async () => {
    const { service } = setup();
    await expect(
      service.create({ name: 'X', attachment: { ...attachment, path: `${U}/progress/${U}.jpg` } }, admin),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a file that was never uploaded', async () => {
    const { service } = setup(null, false);
    await expect(service.create({ name: 'X', attachment }, admin)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('removing the file clears it and deletes it from storage', async () => {
    const { service, storage } = setup({ attachmentPath: `library/${U}.pdf`, attachmentName: 'a.pdf', attachmentMime: 'application/pdf', attachmentSize: 5 });
    const v = await service.update('e1', { attachment: null }, admin);
    expect(v.attachment).toBeNull();
    expect(storage.remove).toHaveBeenCalledWith([`library/${U}.pdf`]);
  });

  it('a link for a spreadsheet downloads with its name; a PDF opens inline', async () => {
    const pdf = setup({ attachmentPath: `library/${U}.pdf`, attachmentName: 'Guide.pdf', attachmentMime: 'application/pdf', attachmentSize: 5 });
    await pdf.service.fileLink('e1');
    expect(pdf.storage.getSignedReadUrl).toHaveBeenCalledWith(`library/${U}.pdf`, 3600, undefined);
    const xls = setup({ attachmentPath: `library/${U}.xlsx`, attachmentName: 'Plan.xlsx', attachmentMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', attachmentSize: 5 });
    const link = await xls.service.fileLink('e1');
    expect(link.kind).toBe('spreadsheet');
    expect(xls.storage.getSignedReadUrl).toHaveBeenCalledWith(`library/${U}.xlsx`, 3600, 'Plan.xlsx');
  });

  it('asking for a file on an exercise without one is a 404', async () => {
    const { service } = setup({});
    await expect(service.fileLink('e1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
