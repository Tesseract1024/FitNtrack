import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import {
  CurrentUser,
  ResponseMessage,
  Roles,
  SkipScreeningCheck,
} from '@/common/decorators';
import { NotImpersonatingGuard } from '@/common/guards/not-impersonating.guard';
import { ReviewHealthScreeningDto, SubmitHealthScreeningDto } from './dto/health-screening.dto';
import { HealthScreeningService } from './health-screening.service';

@ApiTags('Health Screening')
@ApiBearerAuth()
@SkipScreeningCheck()
@Controller()
export class HealthScreeningController {
  constructor(private readonly service: HealthScreeningService) {}

  // ----------------------------------------------------------- client APIs ---

  @Get('me/health-screening/form')
  @Roles(Role.CLIENT, Role.ADMIN)
  @ApiOperation({ summary: 'Get the current Health & Fitness Check form definition' })
  getForm() {
    return this.service.getFormDefinition();
  }

  @Get('me/health-screening/status')
  @Roles(Role.CLIENT, Role.ADMIN)
  @ApiOperation({ summary: 'Get the authenticated client health screening status' })
  getStatus(@CurrentUser() user: AuthenticatedUser) {
    if (user.role === Role.ADMIN && !user.impersonatedBy) {
      return {
        required: false,
        canAccessDashboard: true,
        status: 'CLEARED',
        formVersion: this.service.getFormDefinition().version,
        latestSubmission: null,
        historyCount: 0,
      };
    }
    return this.service.getClientStatus(user.id);
  }

  @Get('me/health-screening/history')
  @Roles(Role.CLIENT, Role.ADMIN)
  @ApiOperation({ summary: 'List authenticated client past health screening submissions' })
  getHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getClientHistory(user.id);
  }

  @Post('me/health-screening')
  @Roles(Role.CLIENT)
  @UseGuards(NotImpersonatingGuard)
  @ApiOperation({
    summary: 'Submit Health & Fitness Check answers and agreement',
    description:
      'Blocked while an admin is viewing as client. Preserves historical submissions.',
  })
  @ResponseMessage('Health & Fitness Check submitted')
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubmitHealthScreeningDto,
  ) {
    return this.service.submit(user.id, dto, user);
  }

  // ------------------------------------------------------------ coach APIs ---

  @Get('admin/clients/:clientId/health-screenings')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Coach: get client health screening status and full history' })
  getClientScreenings(@Param('clientId', ParseUUIDPipe) clientId: string) {
    return this.service.getCoachClientScreenings(clientId);
  }

  @Post('admin/health-screenings/:id/review')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Coach: record screening review outcome, notes, and medical clearance' })
  @ResponseMessage('Health screening review saved')
  reviewScreening(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewHealthScreeningDto,
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    return this.service.reviewScreening(id, dto, admin);
  }
}
