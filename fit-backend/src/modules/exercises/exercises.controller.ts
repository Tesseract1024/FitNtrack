import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { CurrentUser, ResponseMessage, Roles } from '@/common/decorators';
import { CreateExerciseDto, ListExercisesQueryDto, RequestExerciseFileUploadDto, UpdateExerciseDto } from './dto/exercise.dto';
import { ExercisesService } from './exercises.service';

@ApiTags('Admin - Exercises')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/exercises')
export class AdminExercisesController {
  constructor(private readonly exercises: ExercisesService) {}

  @Get()
  @ApiOperation({ summary: 'Exercise library' })
  list(@Query() query: ListExercisesQueryDto) {
    return this.exercises.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Add an exercise (paste a YouTube link as videoUrl)' })
  @ResponseMessage('Exercise created')
  create(@Body() dto: CreateExerciseDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.exercises.create(dto, admin);
  }

  @Post('file-upload-url')
  @ApiOperation({
    summary: 'Step 1 of attaching a workout guide (PDF / Excel / CSV): get a signed upload link',
    description: 'PUT the file to uploadUrl, then send { attachment: { path, name, mimeType, sizeBytes } } with create or update.',
  })
  requestFileUpload(@Body() dto: RequestExerciseFileUploadDto) {
    return this.exercises.requestFileUpload(dto);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.exercises.getById(id);
  }

  @Get(':id/file')
  @ApiOperation({ summary: "A 1-hour link to the exercise's file" })
  file(@Param('id', ParseUUIDPipe) id: string) {
    return this.exercises.fileLink(id);
  }

  @Patch(':id')
  @ResponseMessage('Exercise updated')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateExerciseDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.exercises.update(id, dto, admin);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete if unused, otherwise archive' })
  @ResponseMessage('Exercise removed')
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthenticatedUser) {
    return this.exercises.archiveOrDelete(id, admin);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Exercise restored')
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.exercises.restore(id);
  }
}

/** Read-only library access for clients (used by the workout player). */
@ApiTags('Me - Training')
@ApiBearerAuth()
// Self-scoped: every handler reads the user id from the token, never from the
// request, so ADMIN here sees only the admin's own training data. Coaches train
// too; an admin needs no second account to use the client side of the app.
@Roles(Role.CLIENT, Role.ADMIN)
@Controller('me/exercises')
export class MeExercisesController {
  constructor(private readonly exercises: ExercisesService) {}

  @Get()
  @ApiOperation({ summary: 'Search active exercises for custom workout logging' })
  list(@Query() query: ListExercisesQueryDto) {
    query.includeArchived = false;
    return this.exercises.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Exercise details incl. video embed URL' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.exercises.getById(id);
  }

  @Get(':id/file')
  @ApiOperation({ summary: "A 1-hour link to the exercise's workout guide (PDF opens inline, spreadsheets download)" })
  file(@Param('id', ParseUUIDPipe) id: string) {
    return this.exercises.fileLink(id);
  }
}
