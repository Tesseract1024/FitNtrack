import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { CurrentUser, ResponseMessage, Roles } from '@/common/decorators';
import { DateRangeQueryDto } from '@/common/dto/date-range.dto';
import { ClientsService } from '../clients/clients.service';
import { CompleteSessionDto, SaveSetsDto, SkipSessionDto, StartSessionDto } from './dto/workout.dto';
import { WorkoutsService } from './workouts.service';

@ApiTags('Me - Training')
@ApiBearerAuth()
// Self-scoped: every handler reads the user id from the token, never from the
// request, so ADMIN here sees only the admin's own training data. Coaches train
// too; an admin needs no second account to use the client side of the app.
@Roles(Role.CLIENT, Role.ADMIN)
@Controller('me')
export class MeWorkoutsController {
  constructor(private readonly workouts: WorkoutsService) {}

  @Get('program')
  @ApiOperation({ summary: 'My current program (active assignment with all days and exercises)' })
  program(@CurrentUser('id') clientId: string) {
    return this.workouts.currentProgram(clientId);
  }

  @Get('schedule')
  @ApiOperation({ summary: 'Which program day falls on which date, with logged sessions' })
  schedule(@CurrentUser() user: AuthenticatedUser, @Query() q: DateRangeQueryDto) {
    return this.workouts.schedule(user.id, user.timezone, q.from, q.to);
  }

  @Get('workouts/today')
  @ApiOperation({ summary: "Today's workout with targets, videos and last performance" })
  @ApiQuery({ name: 'date', required: false, example: '2026-11-17' })
  today(@CurrentUser() user: AuthenticatedUser, @Query('date') date?: string) {
    return this.workouts.today(user.id, user.timezone, date);
  }

  @Get('sessions')
  @ApiOperation({ summary: 'My logged sessions in a date range (default last 30 days)' })
  sessions(@CurrentUser() user: AuthenticatedUser, @Query() q: DateRangeQueryDto) {
    return this.workouts.listSessions(user.id, user.timezone, q.from, q.to);
  }

  @Post('sessions')
  @ApiOperation({ summary: 'Start (or resume) a session' })
  @ResponseMessage('Session started')
  start(@CurrentUser() user: AuthenticatedUser, @Body() dto: StartSessionDto) {
    return this.workouts.startSession(user.id, user.timezone, dto);
  }

  @Get('sessions/:id')
  session(@CurrentUser('id') clientId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.workouts.getSession(id, clientId);
  }

  @Put('sessions/:id/sets')
  @ApiOperation({ summary: 'Log / update sets (upsert by exercise + set number)' })
  @ResponseMessage('Sets saved')
  saveSets(@CurrentUser('id') clientId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveSetsDto) {
    return this.workouts.saveSets(id, clientId, dto);
  }

  @Delete('sessions/:id/sets/:exerciseId/:setNumber')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Set removed')
  async deleteSet(
    @CurrentUser('id') clientId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('exerciseId', ParseUUIDPipe) exerciseId: string,
    @Param('setNumber', ParseIntPipe) setNumber: number,
  ) {
    await this.workouts.deleteSet(id, clientId, exerciseId, setNumber);
    return null;
  }

  @Post('sessions/:id/complete')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Workout complete - nice work!')
  complete(@CurrentUser('id') clientId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CompleteSessionDto) {
    return this.workouts.completeSession(id, clientId, dto);
  }

  @Post('sessions/:id/skip')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Session skipped')
  skip(@CurrentUser('id') clientId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SkipSessionDto) {
    return this.workouts.skipSession(id, clientId, dto);
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Session deleted')
  async remove(@CurrentUser('id') clientId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.workouts.deleteSession(id, clientId);
    return null;
  }

  @Get('exercises/:exerciseId/history')
  @ApiOperation({ summary: 'My history and best set for an exercise' })
  history(@CurrentUser('id') clientId: string, @Param('exerciseId', ParseUUIDPipe) exerciseId: string) {
    return this.workouts.exerciseHistory(clientId, exerciseId);
  }
}

@ApiTags('Admin - Tracking')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminWorkoutsController {
  constructor(
    private readonly workouts: WorkoutsService,
    private readonly clients: ClientsService,
  ) {}

  @Get('clients/:clientId/program')
  @ApiOperation({ summary: "Client's active program" })
  async program(@Param('clientId', ParseUUIDPipe) clientId: string) {
    await this.clients.assertClient(clientId, { includeDeleted: true });
    return this.workouts.currentProgram(clientId);
  }

  @Get('clients/:clientId/schedule')
  async schedule(@Param('clientId', ParseUUIDPipe) clientId: string, @Query() q: DateRangeQueryDto) {
    const client = await this.clients.getById(clientId, { includeDeleted: true });
    return this.workouts.schedule(clientId, client.timezone, q.from, q.to);
  }

  @Get('clients/:clientId/sessions')
  async sessions(@Param('clientId', ParseUUIDPipe) clientId: string, @Query() q: DateRangeQueryDto) {
    const client = await this.clients.getById(clientId, { includeDeleted: true });
    return this.workouts.listSessions(clientId, client.timezone, q.from, q.to);
  }

  @Get('sessions/:id')
  @ApiOperation({ summary: 'Detailed coach breakdown of a workout session' })
  session(@Param('id', ParseUUIDPipe) id: string) {
    return this.workouts.getCoachSessionDetail(id);
  }

  @Get('clients/:clientId/exercises/:exerciseId/history')
  async history(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Param('exerciseId', ParseUUIDPipe) exerciseId: string,
  ) {
    await this.clients.assertClient(clientId, { includeDeleted: true });
    return this.workouts.exerciseHistory(clientId, exerciseId);
  }
}
