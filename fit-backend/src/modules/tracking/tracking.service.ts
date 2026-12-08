import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { parseDateOnly, resolveRange, toDateOnly, todayIn } from '@/common/utils/date.util';
import { computeWeightProgress } from '@/common/utils/goal-progress.util';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { ALLOWED_IMAGE_TYPES, StorageService } from '@/infrastructure/storage/storage.service';
import { isOwnedPhotoPath } from '@/common/utils/photo-path.util';
import { ConfirmPhotoDto, CreateMeasurementDto, RequestPhotoUploadDto, UpsertDailyLogDto } from './dto/tracking.dto';

/** Free-tier guardrail: ~30 clients x 60 photos x ~1.5 MB stays well inside Supabase's 1 GB. */
const MAX_PHOTOS_PER_CLIENT = 60;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

@Injectable()
export class TrackingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  // --------------------------------------------------------- daily logs ---

  async upsertDailyLog(clientId: string, timezone: string, dto: UpsertDailyLogDto) {
    const logDate = dto.logDate ? parseDateOnly(dto.logDate) : todayIn(timezone);
    if (logDate > todayIn(timezone)) throw new BadRequestException('Cannot log a future date');
    const { logDate: _ignored, ...data } = dto;
    return this.prisma.dailyLog.upsert({
      where: { clientId_logDate: { clientId, logDate } },
      create: { clientId, logDate, ...data },
      update: data,
    });
  }

  listDailyLogs(clientId: string, timezone: string, from?: string, to?: string) {
    const range = resolveRange(from, to, timezone, 30);
    return this.prisma.dailyLog.findMany({
      where: { clientId, logDate: { gte: range.from, lte: range.to } },
      orderBy: { logDate: 'desc' },
    });
  }

  async deleteDailyLog(clientId: string, dateStr: string): Promise<void> {
    const { count } = await this.prisma.dailyLog.deleteMany({ where: { clientId, logDate: parseDateOnly(dateStr) } });
    if (!count) throw new NotFoundException('No log for that date');
  }

  private currentWeekBounds(timezone: string) {
    const today = todayIn(timezone);
    const dow = today.getUTCDay();
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    const weekStart = new Date(today.getTime() + diffToMon * 86_400_000);
    const weekEnd = new Date(weekStart.getTime() + 6 * 86_400_000);
    return {
      today,
      weekStart,
      weekEnd,
      weekStartIso: weekStart.toISOString().slice(0, 10),
      weekEndIso: weekEnd.toISOString().slice(0, 10),
    };
  }

  async getWeeklyLog(clientId: string, timezone: string) {
    const { weekStart, weekEnd, weekStartIso, weekEndIso } = this.currentWeekBounds(timezone);
    const logs = await this.prisma.dailyLog.findMany({
      where: { clientId, logDate: { gte: weekStart, lte: weekEnd } },
      orderBy: { logDate: 'desc' },
      take: 1,
    });
    return {
      weekStart: weekStartIso,
      weekEnd: weekEndIso,
      log: logs[0] ?? null,
    };
  }

  async upsertWeeklyLog(clientId: string, timezone: string, dto: UpsertDailyLogDto) {
    const { today, weekStart, weekEnd, weekStartIso, weekEndIso } = this.currentWeekBounds(timezone);
    const existing = await this.prisma.dailyLog.findFirst({
      where: { clientId, logDate: { gte: weekStart, lte: weekEnd } },
      orderBy: { logDate: 'desc' },
      select: { logDate: true },
    });
    const targetDate = existing?.logDate ?? today;
    const { logDate: _ignored, ...data } = dto;
    const saved = await this.prisma.dailyLog.upsert({
      where: { clientId_logDate: { clientId, logDate: targetDate } },
      create: { clientId, logDate: targetDate, ...data },
      update: data,
    });
    return {
      weekStart: weekStartIso,
      weekEnd: weekEndIso,
      log: saved,
    };
  }

  // ------------------------------------------------------- measurements ---

  async createMeasurement(clientId: string, dto: CreateMeasurementDto) {
    const { measuredAt, ...values } = dto;
    const date = parseDateOnly(measuredAt);
    return this.prisma.bodyMeasurement.upsert({
      where: { clientId_measuredAt: { clientId, measuredAt: date } },
      create: { clientId, measuredAt: date, ...values },
      update: values,
    });
  }

  listMeasurements(clientId: string, timezone: string, from?: string, to?: string) {
    const range = resolveRange(from, to, timezone, 365);
    return this.prisma.bodyMeasurement.findMany({
      where: { clientId, measuredAt: { gte: range.from, lte: range.to } },
      orderBy: { measuredAt: 'desc' },
    });
  }

  async deleteMeasurement(clientId: string, id: string): Promise<void> {
    const { count } = await this.prisma.bodyMeasurement.deleteMany({ where: { id, clientId } });
    if (!count) throw new NotFoundException('Measurement not found');
  }

  // ------------------------------------------------------------- photos ---

  async requestPhotoUpload(clientId: string, dto: RequestPhotoUploadDto) {
    if (dto.purpose !== 'checkin') {
      const count = await this.prisma.progressPhoto.count({ where: { clientId } });
      if (count >= MAX_PHOTOS_PER_CLIENT) {
        throw new BadRequestException(
          `Photo limit reached (${MAX_PHOTOS_PER_CLIENT}). Delete older photos to upload new ones.`,
        );
      }
    }
    const path = this.storage.buildObjectPath(clientId, dto.purpose ?? 'progress', dto.mimeType);
    const upload = await this.storage.createSignedUpload(path);
    return { ...upload, maxBytes: MAX_PHOTO_BYTES, method: 'PUT', headers: { 'content-type': dto.mimeType } };
  }

  async confirmPhoto(clientId: string, dto: ConfirmPhotoDto) {
    // Exact shape + owner check (the old prefix check let "<me>/../<other>/..." through).
    if (!isOwnedPhotoPath(dto.storagePath, clientId)) {
      throw new BadRequestException('storagePath does not belong to you');
    }
    if (dto.sizeBytes && dto.sizeBytes > MAX_PHOTO_BYTES) {
      await this.storage.remove([dto.storagePath]);
      throw new BadRequestException('Photo exceeds the 5 MB limit');
    }
    const exists = await this.storage.exists(dto.storagePath);
    if (!exists) throw new BadRequestException('Upload not found. Upload the file first, then confirm.');

    const info = typeof this.storage.getObjectInfo === 'function'
      ? await this.storage.getObjectInfo(dto.storagePath)
      : null;
    if (info?.size !== undefined && info.size > MAX_PHOTO_BYTES) {
      await this.storage.remove([dto.storagePath]);
      throw new BadRequestException('Photo exceeds the 5 MB limit');
    }
    if (info?.mimetype && !ALLOWED_IMAGE_TYPES[info.mimetype]) {
      await this.storage.remove([dto.storagePath]);
      throw new BadRequestException('Unsupported uploaded file type');
    }

    const photo = await this.prisma.progressPhoto.create({
      data: {
        clientId,
        storagePath: dto.storagePath,
        takenAt: parseDateOnly(dto.takenAt),
        pose: dto.pose,
        mimeType: dto.mimeType,
        sizeBytes: dto.sizeBytes ?? info?.size,
        notes: dto.notes,
      },
    });
    return { ...photo, url: await this.storage.getSignedReadUrl(photo.storagePath) };
  }

  async listPhotos(clientId: string, timezone: string, from?: string, to?: string) {
    const range = resolveRange(from, to, timezone, 365);
    const photos = await this.prisma.progressPhoto.findMany({
      where: { clientId, takenAt: { gte: range.from, lte: range.to } },
      orderBy: [{ takenAt: 'desc' }, { createdAt: 'desc' }],
    });
    // Sign only paths owned by the photo's client (defence in depth for old rows).
    const urls = await this.storage.getSignedReadUrls(
      photos.map((p) => p.storagePath).filter((path) => isOwnedPhotoPath(path, clientId)),
    );
    return photos.map((p) => ({ ...p, url: urls.get(p.storagePath) ?? null }));
  }

  async deletePhoto(clientId: string, id: string): Promise<void> {
    const photo = await this.prisma.progressPhoto.findFirst({ where: { id, clientId } });
    if (!photo) throw new NotFoundException('Photo not found');
    await this.prisma.progressPhoto.delete({ where: { id } });
    await this.storage.remove([photo.storagePath]);
  }

  // ----------------------------------------------------------- progress ---

  /** Weight trend merged from daily logs and measurements, plus profile anchors. */
  async weightTrend(clientId: string, timezone: string, from?: string, to?: string) {
    const range = resolveRange(from, to, timezone, 90);
    const [logs, measurements, profile, latestLog, latestMeasurement] = await Promise.all([
      this.prisma.dailyLog.findMany({
        where: { clientId, weightKg: { not: null }, logDate: { gte: range.from, lte: range.to } },
        select: { logDate: true, weightKg: true },
      }),
      this.prisma.bodyMeasurement.findMany({
        where: { clientId, weightKg: { not: null }, measuredAt: { gte: range.from, lte: range.to } },
        select: { measuredAt: true, weightKg: true },
      }),
      this.prisma.clientProfile.findUnique({
        where: { userId: clientId },
        select: { startingWeightKg: true, goalWeightKg: true, targetDate: true },
      }),
      this.prisma.dailyLog.findFirst({
        where: { clientId, weightKg: { not: null } },
        orderBy: { logDate: 'desc' },
        select: { logDate: true, weightKg: true },
      }),
      this.prisma.bodyMeasurement.findFirst({
        where: { clientId, weightKg: { not: null } },
        orderBy: { measuredAt: 'desc' },
        select: { measuredAt: true, weightKg: true },
      }),
    ]);

    const byDate = new Map<string, number>();
    for (const m of measurements) byDate.set(m.measuredAt.toISOString().slice(0, 10), m.weightKg!.toNumber());
    for (const l of logs) byDate.set(l.logDate.toISOString().slice(0, 10), l.weightKg!.toNumber());
    const points = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, weightKg]) => ({ date, weightKg }));

    const first = points[0]?.weightKg ?? null;
    const last = points[points.length - 1]?.weightKg ?? null;
    const startingWeightKg = profile?.startingWeightKg?.toNumber() ?? null;
    const goalWeightKg = profile?.goalWeightKg?.toNumber() ?? null;
    const latestEver =
      latestLog && (!latestMeasurement || latestLog.logDate >= latestMeasurement.measuredAt)
        ? latestLog.weightKg!.toNumber()
        : (latestMeasurement?.weightKg?.toNumber() ?? null);
    const currentWeightKg = latestEver ?? startingWeightKg;
    const progress = computeWeightProgress({
      startingKg: startingWeightKg,
      currentKg: currentWeightKg,
      goalKg: goalWeightKg,
    });

    return {
      startingWeightKg,
      currentWeightKg,
      goalWeightKg,
      targetDate: profile?.targetDate ? toDateOnly(profile.targetDate) : null,
      changeKg: first !== null && last !== null ? Math.round((last - first) * 100) / 100 : null,
      ...progress,
      points,
    };
  }
}
