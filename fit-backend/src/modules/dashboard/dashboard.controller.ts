import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { CurrentUser, Roles } from '@/common/decorators';
import { ClientTrackerService } from './client-tracker.service';
import { DashboardService } from './dashboard.service';
import { TrackerQueryDto } from './tracker.dto';

@ApiTags('Admin - Dashboard')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/dashboard')
export class DashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly trackerService: ClientTrackerService,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Counts, today/this-week stats, review queue, clients needing attention and the full roster' })
  overview(@CurrentUser() admin: AuthenticatedUser) {
    return this.dashboard.overview(admin.timezone);
  }

  @Get('activity')
  @ApiOperation({ summary: 'Latest client activity across workouts, check-ins, logs and photos' })
  @ApiQuery({ name: 'limit', required: false, example: 30 })
  activity(@Query('limit') limit?: string) {
    const n = Math.min(Math.max(Number(limit) || 30, 1), 100);
    return this.dashboard.activityFeed(n);
  }

  @Get('clients/:clientId')
  @ApiOperation({ summary: 'Single client overview: program, adherence, compliance, streak, weight, recent sessions' })
  client(@Param('clientId', ParseUUIDPipe) clientId: string) {
    return this.dashboard.clientOverview(clientId);
  }

  @Get('clients/:clientId/tracker')
  @ApiOperation({ summary: 'Client tracker: day-by-day ledger, metrics vs the previous window, weight, lifts, body, check-ins, flags' })
  @ApiQuery({ name: 'days', required: false, enum: [7, 30, 90], example: 30 })
  tracker(@Param('clientId', ParseUUIDPipe) clientId: string, @Query() q: TrackerQueryDto) {
    return this.trackerService.tracker(clientId, q.days ?? 30);
  }
}
