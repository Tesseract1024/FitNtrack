import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { CurrentUser, ResponseMessage, Roles } from '@/common/decorators';
import { DateRangeQueryDto } from '@/common/dto/date-range.dto';
import { CheckinsService } from '../checkins/checkins.service';
import { ClientsService } from '../clients/clients.service';
import { resolveRange } from '@/common/utils/date.util';
import { ConfirmPhotoDto, CreateMeasurementDto, RequestPhotoUploadDto, UpsertDailyLogDto } from './dto/tracking.dto';
import { TrackingService } from './tracking.service';

@ApiTags('Me - Tracking')
@ApiBearerAuth()
// Self-scoped: every handler reads the user id from the token, never from the
// request, so ADMIN here sees only the admin's own training data. Coaches train
// too; an admin needs no second account to use the client side of the app.
@Roles(Role.CLIENT, Role.ADMIN)
@Controller('me')
export class MeTrackingController {
  constructor(
    private readonly tracking: TrackingService,
    private readonly checkins: CheckinsService,
  ) {}

  // daily logs
  @Get('daily-logs')
  @ApiOperation({ summary: 'My daily activity logs (default last 30 days)' })
  dailyLogs(@CurrentUser() user: AuthenticatedUser, @Query() q: DateRangeQueryDto) {
    return this.tracking.listDailyLogs(user.id, user.timezone, q.from, q.to);
  }

  @Put('daily-logs')
  @ApiOperation({ summary: 'Create or update the log for a day (weight, steps, sleep, water, mood...)' })
  @ResponseMessage('Daily log saved')
  upsertDailyLog(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpsertDailyLogDto) {
    return this.tracking.upsertDailyLog(user.id, user.timezone, dto);
  }

  @Delete('daily-logs/:date')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Daily log deleted')
  async deleteDailyLog(@CurrentUser('id') clientId: string, @Param('date') date: string) {
    await this.tracking.deleteDailyLog(clientId, date);
    return null;
  }

  // weekly log
  @Get('weekly-log')
  @ApiOperation({ summary: 'My current-week activity log (Monday-Sunday)' })
  weeklyLog(@CurrentUser() user: AuthenticatedUser) {
    return this.tracking.getWeeklyLog(user.id, user.timezone);
  }

  @Put('weekly-log')
  @ApiOperation({ summary: 'Create or update the weekly activity log for the current week' })
  @ResponseMessage('Weekly log saved')
  upsertWeeklyLog(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpsertDailyLogDto) {
    return this.tracking.upsertWeeklyLog(user.id, user.timezone, dto);
  }

  // measurements
  @Get('measurements')
  measurements(@CurrentUser() user: AuthenticatedUser, @Query() q: DateRangeQueryDto) {
    return this.tracking.listMeasurements(user.id, user.timezone, q.from, q.to);
  }

  @Post('measurements')
  @ResponseMessage('Measurement saved')
  createMeasurement(@CurrentUser('id') clientId: string, @Body() dto: CreateMeasurementDto) {
    return this.tracking.createMeasurement(clientId, dto);
  }

  @Delete('measurements/:id')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Measurement deleted')
  async deleteMeasurement(@CurrentUser('id') clientId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.tracking.deleteMeasurement(clientId, id);
    return null;
  }

  // photos
  @Post('photos/upload-url')
  @ApiOperation({ summary: 'Step 1: get a signed URL, then PUT the file to it' })
  requestUpload(@CurrentUser('id') clientId: string, @Body() dto: RequestPhotoUploadDto) {
    return this.tracking.requestPhotoUpload(clientId, dto);
  }

  @Post('photos')
  @ApiOperation({ summary: 'Step 2: confirm the upload and save the progress photo record' })
  @ResponseMessage('Photo saved')
  confirmPhoto(@CurrentUser('id') clientId: string, @Body() dto: ConfirmPhotoDto) {
    return this.tracking.confirmPhoto(clientId, dto);
  }

  @Get('photos')
  photos(@CurrentUser() user: AuthenticatedUser, @Query() q: DateRangeQueryDto) {
    return this.tracking.listPhotos(user.id, user.timezone, q.from, q.to);
  }

  @Delete('photos/:id')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Photo deleted')
  async deletePhoto(@CurrentUser('id') clientId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.tracking.deletePhoto(clientId, id);
    return null;
  }

  // progress
  @Get('progress/weight')
  @ApiOperation({ summary: 'Weight trend vs starting/goal weight' })
  weight(@CurrentUser() user: AuthenticatedUser, @Query() q: DateRangeQueryDto) {
    return this.tracking.weightTrend(user.id, user.timezone, q.from, q.to);
  }

  @Get('progress/metrics')
  @ApiOperation({ summary: 'Time series of my metric check-in questions' })
  metrics(@CurrentUser() user: AuthenticatedUser, @Query() q: DateRangeQueryDto) {
    const range = resolveRange(q.from, q.to, user.timezone, 90);
    return this.checkins.metrics(user.id, range.from, range.to);
  }
}

@ApiTags('Admin - Tracking')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/clients/:clientId')
export class AdminTrackingController {
  constructor(
    private readonly tracking: TrackingService,
    private readonly checkins: CheckinsService,
    private readonly clients: ClientsService,
  ) {}

  @Get('daily-logs')
  async dailyLogs(@Param('clientId', ParseUUIDPipe) clientId: string, @Query() q: DateRangeQueryDto) {
    const c = await this.clients.getById(clientId, { includeDeleted: true });
    return this.tracking.listDailyLogs(clientId, c.timezone, q.from, q.to);
  }

  @Get('measurements')
  async measurements(@Param('clientId', ParseUUIDPipe) clientId: string, @Query() q: DateRangeQueryDto) {
    const c = await this.clients.getById(clientId, { includeDeleted: true });
    return this.tracking.listMeasurements(clientId, c.timezone, q.from, q.to);
  }

  @Post('measurements')
  @ApiOperation({ summary: 'Coach records measurements taken in person' })
  @ResponseMessage('Measurement saved')
  async createMeasurement(@Param('clientId', ParseUUIDPipe) clientId: string, @Body() dto: CreateMeasurementDto) {
    await this.clients.assertClient(clientId);
    return this.tracking.createMeasurement(clientId, dto);
  }

  @Get('photos')
  async photos(@Param('clientId', ParseUUIDPipe) clientId: string, @Query() q: DateRangeQueryDto) {
    const c = await this.clients.getById(clientId, { includeDeleted: true });
    return this.tracking.listPhotos(clientId, c.timezone, q.from, q.to);
  }

  @Get('progress/weight')
  async weight(@Param('clientId', ParseUUIDPipe) clientId: string, @Query() q: DateRangeQueryDto) {
    const c = await this.clients.getById(clientId, { includeDeleted: true });
    return this.tracking.weightTrend(clientId, c.timezone, q.from, q.to);
  }

  @Get('progress/metrics')
  async metrics(@Param('clientId', ParseUUIDPipe) clientId: string, @Query() q: DateRangeQueryDto) {
    const c = await this.clients.getById(clientId, { includeDeleted: true });
    const range = resolveRange(q.from, q.to, c.timezone, 90);
    return this.checkins.metrics(clientId, range.from, range.to);
  }
}
