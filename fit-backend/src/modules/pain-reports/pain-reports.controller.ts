import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { CurrentUser, ResponseMessage, Roles } from '@/common/decorators';
import {
  CreatePainReportDto,
  ListPainReportsQueryDto,
  RespondPainReportDto,
} from './dto/pain-report.dto';
import { PainReportsService } from './pain-reports.service';

@ApiTags('Me - Pain Reports')
@ApiBearerAuth()
@Roles(Role.CLIENT, Role.ADMIN)
@Controller('me/pain-reports')
export class MePainReportsController {
  constructor(private readonly painReports: PainReportsService) {}

  @Get()
  @ApiOperation({ summary: 'List my pain and discomfort reports' })
  list(@CurrentUser('id') clientId: string, @Query() query: ListPainReportsQueryDto) {
    return this.painReports.listForClient(clientId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Report pain or discomfort (optionally linked to a session or exercise)' })
  @ResponseMessage('Pain report submitted')
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePainReportDto) {
    return this.painReports.createForClient(user.id, user.timezone, dto);
  }

  @Post(':id/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark one of my pain reports as resolved' })
  @ResponseMessage('Marked as resolved')
  resolve(@CurrentUser('id') clientId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.painReports.resolveForClient(clientId, id);
  }
}

@ApiTags('Admin - Pain Reports')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/clients/:clientId/pain-reports')
export class AdminPainReportsController {
  constructor(private readonly painReports: PainReportsService) {}

  @Get()
  @ApiOperation({ summary: 'List pain and discomfort reports for a client (read-only for deleted clients)' })
  list(@Param('clientId', ParseUUIDPipe) clientId: string, @Query() query: ListPainReportsQueryDto) {
    return this.painReports.listForAdmin(clientId, query);
  }

  @Post(':id/respond')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add a coach response and/or update status on a pain report' })
  @ResponseMessage('Pain report updated')
  respond(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: RespondPainReportDto,
  ) {
    return this.painReports.respondByAdmin(clientId, id, admin, dto);
  }
}
