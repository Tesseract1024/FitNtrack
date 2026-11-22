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
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AssignmentStatus, Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { CurrentUser, ResponseMessage, Roles } from '@/common/decorators';
import {
  AssignProgramDto,
  CreateProgramDto,
  DuplicateProgramDto,
  ListProgramsQueryDto,
  PushTemplateDto,
  ReplaceDaysDto,
  UpdateAssignmentDto,
  UpdateProgramDto,
} from './dto/program.dto';
import { ProgramsService } from './programs.service';

class ListAssignmentsQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() programId?: string;
  @ApiPropertyOptional({ enum: AssignmentStatus }) @IsOptional() @IsEnum(AssignmentStatus) status?: AssignmentStatus;
}

class TemplateUsageQueryDto {
  @ApiPropertyOptional({ default: false, description: 'Also include finished assignments' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === true || value === 'true')
  @IsBoolean()
  includeCompleted?: boolean;
}

@ApiTags('Admin - Programs')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminProgramsController {
  constructor(private readonly programs: ProgramsService) {}

  @Get('programs')
  @ApiOperation({
    summary: 'List programs',
    description: "Defaults to library templates. Pass kind=CLIENT_PLAN with clientId to list a client's plans.",
  })
  list(@Query() query: ListProgramsQueryDto) {
    return this.programs.list(query);
  }

  @Post('programs')
  @ApiOperation({
    summary: 'Create a program with its days and exercises',
    description: 'No clientId -> a reusable library template. With clientId -> a bespoke plan for that client.',
  })
  @ResponseMessage('Program created')
  create(@Body() dto: CreateProgramDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.programs.create(dto, admin);
  }

  @Get('programs/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.programs.getById(id);
  }

  @Patch('programs/:id')
  @ApiOperation({ summary: 'Update name/description/goal/duration (does not affect assigned clients)' })
  @ResponseMessage('Program updated')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProgramDto,
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    return this.programs.update(id, dto, admin);
  }

  @Put('programs/:id/days')
  @ApiOperation({
    summary: 'Replace the full day/exercise structure',
    description:
      'On a template: bumps its version and changes nothing for clients already assigned. ' +
      "On a client's plan: affects only that client and marks the plan as locally edited.",
  })
  @ResponseMessage('Program days updated')
  replaceDays(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceDaysDto,
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    return this.programs.replaceDays(id, dto.days, admin);
  }

  @Post('programs/:id/save-as-template')
  @ApiOperation({ summary: 'Copy any program (including a tailored client plan) into a new library template' })
  @ResponseMessage('Saved as template')
  saveAsTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DuplicateProgramDto,
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    return this.programs.duplicateAsTemplate(id, dto, admin);
  }

  @Delete('programs/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Archive a program',
    description: 'Archiving a template is always safe - assigned clients keep their own copies.',
  })
  @ResponseMessage('Program archived')
  async archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthenticatedUser) {
    await this.programs.archive(id, admin);
    return null;
  }

  @Post('programs/:id/restore')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Program restored')
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.programs.restore(id);
  }

  // --- assignment ----------------------------------------------------------

  @Post('programs/:id/assign')
  @ApiOperation({
    summary: 'Give this program to a client',
    description:
      'Assigning a template copies it into a private plan for that client, so later template edits never ' +
      "change what they are training. The response's `program` is that copy.",
  })
  @ResponseMessage('Program assigned')
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignProgramDto,
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    return this.programs.assign(id, dto, admin);
  }

  @Get('assignments')
  @ApiOperation({ summary: 'List assignments, filter by client/program/status' })
  @ApiQuery({ name: 'clientId', required: false })
  @ApiQuery({ name: 'programId', required: false })
  @ApiQuery({ name: 'status', required: false, enum: AssignmentStatus })
  listAssignments(@Query() query: ListAssignmentsQueryDto) {
    return this.programs.listAssignments(query);
  }

  @Patch('assignments/:id')
  @ApiOperation({ summary: 'Change dates, training days, status or notes' })
  @ResponseMessage('Assignment updated')
  updateAssignment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAssignmentDto,
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    return this.programs.updateAssignment(id, dto, admin);
  }

  // --- template propagation ------------------------------------------------

  @Get('programs/:id/usage')
  @ApiOperation({
    summary: 'Who is training on a copy of this template, and what has drifted',
    description:
      'Per client: the template version they were given, whether the template has moved on since ' +
      '(isBehind), whether their plan content actually differs today (contentDiffers), whether you ' +
      'have tailored it (plan.locallyEditedAt), and a one-line summary of what a push would change.',
  })
  usage(@Param('id', ParseUUIDPipe) id: string, @Query() query: TemplateUsageQueryDto) {
    return this.programs.templateUsage(id, query.includeCompleted ?? false);
  }

  @Get('programs/:id/push-preview/:planId')
  @ApiOperation({
    summary: 'Exact diff of what pushing this template would do to one client plan',
    description: 'Days added/removed/renamed, exercises added/removed/swapped, and every changed target.',
  })
  pushPreview(@Param('id', ParseUUIDPipe) id: string, @Param('planId', ParseUUIDPipe) planId: string) {
    return this.programs.previewPush(id, planId);
  }

  @Post('programs/:id/push')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Push this template to clients already assigned a copy of it',
    description:
      'Nothing is ever pushed automatically when you edit a template. Plans that already match are left ' +
      'alone (`unchanged`); plans you have tailored since assigning are skipped and listed in `blocked` ' +
      'unless acknowledgeOverwrite is true.',
  })
  @ResponseMessage('Template pushed')
  push(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PushTemplateDto,
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    return this.programs.pushToClients(id, dto, admin);
  }
}
