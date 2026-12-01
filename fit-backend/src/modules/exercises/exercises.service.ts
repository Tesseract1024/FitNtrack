import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Exercise, Prisma } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { paginate } from '@/common/dto/pagination.dto';
import { Paginated } from '@/common/interfaces/api-response.interface';
import {
  cleanFileName,
  EXERCISE_FILE_TYPES,
  isLibraryFilePath,
  MAX_EXERCISE_FILE_BYTES,
} from '@/common/utils/exercise-file.util';
import { newId } from '@/common/utils/token.util';
import { extractYoutubeId, youtubeEmbedUrl, youtubeThumbnail } from '@/common/utils/youtube.util';
import { AuditService } from '@/infrastructure/audit/audit.service';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { StorageService } from '@/infrastructure/storage/storage.service';
import {
  CreateExerciseDto,
  ExerciseAttachmentDto,
  ListExercisesQueryDto,
  RequestExerciseFileUploadDto,
  UpdateExerciseDto,
} from './dto/exercise.dto';

/** Public shape of an attached file. The storage path never leaves the server. */
export interface ExerciseFileInfo {
  name: string;
  mimeType: string;
  sizeBytes: number | null;
  kind: 'pdf' | 'spreadsheet';
}

export type ExerciseView = Omit<Exercise, 'attachmentPath' | 'attachmentName' | 'attachmentMime' | 'attachmentSize'> & {
  embedUrl: string | null;
  attachment: ExerciseFileInfo | null;
};

/** A short-lived link to open or download an exercise's file. */
export interface ExerciseFileLink extends ExerciseFileInfo {
  url: string;
  expiresInSeconds: number;
}

const LINK_SECONDS = 3600;

@Injectable()
export class ExercisesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  // -------------------------------------------------------------- files ---

  /** Step 1: a signed link the admin's browser uploads the file to directly. */
  async requestFileUpload(dto: RequestExerciseFileUploadDto) {
    const ext = EXERCISE_FILE_TYPES[dto.mimeType];
    const path = `library/${newId()}.${ext}`;
    const upload = await this.storage.createSignedUpload(path);
    return {
      ...upload,
      name: cleanFileName(dto.fileName, ext),
      maxBytes: MAX_EXERCISE_FILE_BYTES,
      method: 'PUT',
      headers: { 'content-type': dto.mimeType },
    };
  }

  /** A short-lived link to the exercise's file (inline for PDFs, download for spreadsheets). */
  async fileLink(id: string): Promise<ExerciseFileLink> {
    const e = await this.prisma.exercise.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('Exercise not found');
    if (!e.attachmentPath || !isLibraryFilePath(e.attachmentPath)) {
      throw new NotFoundException('This exercise has no file');
    }
    const info = this.fileInfo(e)!;
    const url = await this.storage.getSignedReadUrl(
      e.attachmentPath,
      LINK_SECONDS,
      info.kind === 'pdf' ? undefined : info.name,
    );
    return { ...info, url, expiresInSeconds: LINK_SECONDS };
  }

  /** Validates an uploaded file before it is linked to an exercise. */
  private async resolveAttachment(a: ExerciseAttachmentDto) {
    if (!isLibraryFilePath(a.path, a.mimeType)) {
      throw new BadRequestException('attachment.path is not a file uploaded through this API');
    }
    if (!(await this.storage.exists(a.path))) {
      throw new BadRequestException('The file has not finished uploading. Upload it, then save again.');
    }
    const info = typeof this.storage.getObjectInfo === 'function'
      ? await this.storage.getObjectInfo(a.path)
      : null;
    if (info?.size !== undefined && info.size > MAX_EXERCISE_FILE_BYTES) {
      await this.storage.remove([a.path]);
      throw new BadRequestException('File exceeds the maximum allowed size');
    }
    if (info?.mimetype && !EXERCISE_FILE_TYPES[info.mimetype]) {
      await this.storage.remove([a.path]);
      throw new BadRequestException('Unsupported uploaded file type');
    }
    return {
      attachmentPath: a.path,
      attachmentName: cleanFileName(a.name, EXERCISE_FILE_TYPES[a.mimeType]),
      attachmentMime: a.mimeType,
      attachmentSize: info?.size ?? a.sizeBytes,
    };
  }

  private static readonly noFile = {
    attachmentPath: null,
    attachmentName: null,
    attachmentMime: null,
    attachmentSize: null,
  };

  async list(query: ListExercisesQueryDto): Promise<Paginated<ExerciseView>> {
    const where: Prisma.ExerciseWhereInput = {
      ...(query.includeArchived ? {} : { archivedAt: null }),
      ...(query.muscleGroup ? { muscleGroup: query.muscleGroup } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { equipment: { contains: query.search, mode: 'insensitive' } },
              { tags: { has: query.search.toLowerCase() } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.exercise.findMany({ where, orderBy: { name: 'asc' }, skip: query.skip, take: query.take }),
      this.prisma.exercise.count({ where }),
    ]);
    return paginate(items.map((e) => this.view(e)), total, query);
  }

  async getById(id: string): Promise<ExerciseView> {
    const exercise = await this.prisma.exercise.findUnique({ where: { id } });
    if (!exercise) throw new NotFoundException('Exercise not found');
    return this.view(exercise);
  }

  async create(dto: CreateExerciseDto, admin: AuthenticatedUser): Promise<ExerciseView> {
    const video = this.resolveVideo(dto.videoUrl);
    const file = dto.attachment ? await this.resolveAttachment(dto.attachment) : ExercisesService.noFile;
    const exercise = await this.prisma.exercise.create({
      data: {
        name: dto.name,
        description: dto.description,
        instructions: dto.instructions,
        muscleGroup: dto.muscleGroup,
        secondaryMuscles: dto.secondaryMuscles ?? [],
        equipment: dto.equipment,
        tags: (dto.tags ?? []).map((t) => t.trim().toLowerCase()),
        createdById: admin.id,
        ...video,
        ...file,
      },
    });
    await this.audit.log({ action: 'exercise.created', user: admin, entityType: 'exercise', entityId: exercise.id });
    return this.view(exercise);
  }

  async update(id: string, dto: UpdateExerciseDto, admin: AuthenticatedUser): Promise<ExerciseView> {
    const before = await this.prisma.exercise.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Exercise not found');
    const video = dto.videoUrl !== undefined ? this.resolveVideo(dto.videoUrl) : {};
    // undefined: keep the file. null: remove it. An object: replace it.
    const file =
      dto.attachment === undefined
        ? {}
        : dto.attachment === null
          ? ExercisesService.noFile
          : dto.attachment.path === before.attachmentPath
            ? {}
            : await this.resolveAttachment(dto.attachment);
    const exercise = await this.prisma.exercise.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
        instructions: dto.instructions,
        muscleGroup: dto.muscleGroup,
        secondaryMuscles: dto.secondaryMuscles,
        equipment: dto.equipment,
        tags: dto.tags?.map((t) => t.trim().toLowerCase()),
        ...video,
        ...file,
      },
    });
    // The old file is no longer referenced: free the space.
    if ('attachmentPath' in file && before.attachmentPath && before.attachmentPath !== exercise.attachmentPath) {
      await this.storage.remove([before.attachmentPath]);
    }
    await this.audit.log({ action: 'exercise.updated', user: admin, entityType: 'exercise', entityId: id });
    return this.view(exercise);
  }

  /**
   * Exercises referenced by programs or logged sets are archived rather than
   * deleted so history stays intact. Unreferenced ones are deleted outright.
   */
  async archiveOrDelete(id: string, admin: AuthenticatedUser): Promise<{ deleted: boolean }> {
    const existing = await this.prisma.exercise.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Exercise not found');
    const [inPrograms, inLogs] = await Promise.all([
      this.prisma.dayExercise.count({ where: { exerciseId: id } }),
      this.prisma.setLog.count({ where: { exerciseId: id } }),
    ]);
    if (inPrograms + inLogs === 0) {
      await this.prisma.exercise.delete({ where: { id } });
      if (existing.attachmentPath) await this.storage.remove([existing.attachmentPath]);
      return { deleted: true };
    }
    await this.prisma.exercise.update({ where: { id }, data: { archivedAt: new Date() } });
    await this.audit.log({ action: 'exercise.archived', user: admin, entityType: 'exercise', entityId: id });
    return { deleted: false };
  }

  async restore(id: string): Promise<ExerciseView> {
    await this.getById(id);
    const exercise = await this.prisma.exercise.update({ where: { id }, data: { archivedAt: null } });
    return this.view(exercise);
  }

  private resolveVideo(videoUrl: string | undefined | null) {
    if (!videoUrl) return { videoUrl: null, youtubeVideoId: null, thumbnailUrl: null };
    const youtubeVideoId = extractYoutubeId(videoUrl);
    if (!youtubeVideoId) {
      throw new BadRequestException('videoUrl must be a valid YouTube link');
    }
    return { videoUrl: videoUrl.trim(), youtubeVideoId, thumbnailUrl: youtubeThumbnail(youtubeVideoId) };
  }

  private fileInfo(e: Exercise): ExerciseFileInfo | null {
    if (!e.attachmentPath || !e.attachmentMime) return null;
    return {
      name: e.attachmentName ?? 'Workout guide',
      mimeType: e.attachmentMime,
      sizeBytes: e.attachmentSize,
      kind: e.attachmentMime === 'application/pdf' ? 'pdf' : 'spreadsheet',
    };
  }

  private view(e: Exercise): ExerciseView {
    const { attachmentPath: _p, attachmentName: _n, attachmentMime: _m, attachmentSize: _s, ...rest } = e;
    return {
      ...rest,
      embedUrl: e.youtubeVideoId ? youtubeEmbedUrl(e.youtubeVideoId) : null,
      attachment: this.fileInfo(e),
    };
  }
}
