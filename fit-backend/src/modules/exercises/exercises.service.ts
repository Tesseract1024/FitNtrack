import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Exercise, Prisma } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { paginate } from '@/common/dto/pagination.dto';
import { Paginated } from '@/common/interfaces/api-response.interface';
import { extractYoutubeId, youtubeEmbedUrl, youtubeThumbnail } from '@/common/utils/youtube.util';
import { AuditService } from '@/infrastructure/audit/audit.service';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { CreateExerciseDto, ListExercisesQueryDto, UpdateExerciseDto } from './dto/exercise.dto';

export type ExerciseView = Exercise & { embedUrl: string | null };

@Injectable()
export class ExercisesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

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
      },
    });
    await this.audit.log({ action: 'exercise.created', user: admin, entityType: 'exercise', entityId: exercise.id });
    return this.view(exercise);
  }

  async update(id: string, dto: UpdateExerciseDto, admin: AuthenticatedUser): Promise<ExerciseView> {
    await this.getById(id);
    const video = dto.videoUrl !== undefined ? this.resolveVideo(dto.videoUrl) : {};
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
      },
    });
    await this.audit.log({ action: 'exercise.updated', user: admin, entityType: 'exercise', entityId: id });
    return this.view(exercise);
  }

  /**
   * Exercises referenced by programs or logged sets are archived rather than
   * deleted so history stays intact. Unreferenced ones are deleted outright.
   */
  async archiveOrDelete(id: string, admin: AuthenticatedUser): Promise<{ deleted: boolean }> {
    await this.getById(id);
    const [inPrograms, inLogs] = await Promise.all([
      this.prisma.dayExercise.count({ where: { exerciseId: id } }),
      this.prisma.setLog.count({ where: { exerciseId: id } }),
    ]);
    if (inPrograms + inLogs === 0) {
      await this.prisma.exercise.delete({ where: { id } });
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

  private view(e: Exercise): ExerciseView {
    return { ...e, embedUrl: e.youtubeVideoId ? youtubeEmbedUrl(e.youtubeVideoId) : null };
  }
}
