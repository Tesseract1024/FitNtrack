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
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { CurrentUser, ResponseMessage, Roles } from '@/common/decorators';
import { CheckinsService } from './checkins.service';
import {
  AssignTemplateDto,
  CreateCheckinTemplateDto,
  ListSubmissionsQueryDto,
  ReviewCheckinDto,
  SubmitCheckinDto,
  UpdateCheckinTemplateDto,
} from './dto/checkin.dto';

@ApiTags('Admin - Check-in templates')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/checkins')
export class AdminCheckinsController {
  constructor(private readonly checkins: CheckinsService) {}

  @Get('templates')
  @ApiQuery({ name: 'includeInactive', required: false, type: Boolean })
  listTemplates(@Query('includeInactive') includeInactive?: string) {
    return this.checkins.listTemplates(includeInactive === 'true');
  }

  @Post('templates')
  @ApiOperation({ summary: 'Create a check-in form' })
  @ResponseMessage('Template created')
  createTemplate(@Body() dto: CreateCheckinTemplateDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.checkins.createTemplate(dto, admin);
  }

  @Get('templates/:id')
  getTemplate(@Param('id', ParseUUIDPipe) id: string) {
    return this.checkins.getTemplate(id);
  }

  @Patch('templates/:id')
  @ApiOperation({ summary: 'Update a form. Pass question ids to keep history; omitted questions are retired.' })
  @ResponseMessage('Template updated')
  updateTemplate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCheckinTemplateDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.checkins.updateTemplate(id, dto, admin);
  }

  @Delete('templates/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Deactivate a form (submissions are kept)' })
  @ResponseMessage('Template deactivated')
  async deactivate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthenticatedUser) {
    await this.checkins.deactivateTemplate(id, admin);
    return null;
  }

  @Get('templates/:id/assignments')
  templateAssignments(@Param('id', ParseUUIDPipe) id: string) {
    return this.checkins.listTemplateAssignments(id);
  }

  @Post('templates/:id/assignments')
  @ApiOperation({ summary: 'Assign this form to specific clients' })
  @ResponseMessage('Template assigned')
  assign(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignTemplateDto) {
    return this.checkins.assignTemplate(id, dto.clientIds);
  }

  @Delete('templates/:id/assignments/:clientId')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Assignment removed')
  async unassign(@Param('id', ParseUUIDPipe) id: string, @Param('clientId', ParseUUIDPipe) clientId: string) {
    await this.checkins.unassignTemplate(id, clientId);
    return null;
  }

  // --- submissions ---------------------------------------------------------

  @Get('submissions')
  @ApiOperation({ summary: 'All client check-ins (filter unreviewed=true for the review queue)' })
  listSubmissions(@Query() query: ListSubmissionsQueryDto) {
    return this.checkins.listSubmissions(query);
  }

  @Get('submissions/:id')
  getSubmission(@Param('id', ParseUUIDPipe) id: string) {
    return this.checkins.getSubmission(id);
  }

  @Post('submissions/:id/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark reviewed and optionally reply to the client' })
  @ResponseMessage('Check-in reviewed')
  review(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewCheckinDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.checkins.review(id, dto, admin);
  }
}

@ApiTags('Me - Tracking')
@ApiBearerAuth()
// Self-scoped: every handler reads the user id from the token, never from the
// request, so ADMIN here sees only the admin's own training data. Coaches train
// too; an admin needs no second account to use the client side of the app.
@Roles(Role.CLIENT, Role.ADMIN)
@Controller('me/checkins')
export class MeCheckinsController {
  constructor(private readonly checkins: CheckinsService) {}

  @Get('templates')
  @ApiOperation({ summary: 'Check-in forms assigned to me' })
  templates(@CurrentUser('id') clientId: string) {
    return this.checkins.templatesFor(clientId);
  }

  @Get('due')
  @ApiOperation({ summary: "What's due today (or on a date) and whether it's submitted" })
  @ApiQuery({ name: 'date', required: false })
  due(@CurrentUser() user: AuthenticatedUser, @Query('date') date?: string) {
    return this.checkins.dueFor(user.id, user.timezone, date);
  }

  @Post()
  @ApiOperation({ summary: 'Submit (or edit) a check-in' })
  @ResponseMessage('Check-in submitted')
  submit(@CurrentUser() user: AuthenticatedUser, @Body() dto: SubmitCheckinDto) {
    return this.checkins.submit(user.id, user.timezone, dto);
  }

  @Get()
  @ApiOperation({ summary: 'My past check-ins incl. coach replies' })
  mine(@CurrentUser('id') clientId: string, @Query() query: ListSubmissionsQueryDto) {
    return this.checkins.mySubmissions(clientId, query);
  }

  @Get(':id')
  one(@CurrentUser('id') clientId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.checkins.getSubmission(id, clientId);
  }
}
