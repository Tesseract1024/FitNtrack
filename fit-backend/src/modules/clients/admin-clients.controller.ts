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
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { CurrentUser, RequestMetadata, ResponseMessage, Roles } from '@/common/decorators';
import type { RequestMeta } from '@/common/decorators/request-meta.decorator';
import { ClientsService } from './clients.service';
import {
  CoachNoteDto,
  CreateClientDto,
  ListClientsQueryDto,
  ListDeletedClientsQueryDto,
  ResetClientPasswordDto,
  RestoreClientDto,
  UpdateClientDto,
} from './dto/client.dto';

@ApiTags('Admin - Clients')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/clients')
export class AdminClientsController {
  constructor(private readonly clients: ClientsService) {}

  @Get()
  @ApiOperation({ summary: 'List clients (search, filter by status, paginated)' })
  list(@Query() query: ListClientsQueryDto) {
    return this.clients.list(query);
  }

  @Get('deleted')
  @ApiOperation({ summary: 'List soft-deleted clients (newest deletions first)' })
  listDeleted(@Query() query: ListDeletedClientsQueryDto) {
    return this.clients.listDeleted(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Add a client',
    description:
      'Creates an active client who signs in with `username` and the default password `<username>#713`. ' +
      'The response includes `login` ({ username, password }) for the admin to pass on. ' +
      'The client can change both from their profile.',
  })
  @ResponseMessage('Client added')
  create(@Body() dto: CreateClientDto, @CurrentUser() admin: AuthenticatedUser, @RequestMetadata() meta: RequestMeta) {
    return this.clients.create(dto, admin, meta);
  }

  @Get(':clientId')
  @ApiOperation({ summary: 'Client details with profile (supports read-only inspection of deleted clients)' })
  get(@Param('clientId', ParseUUIDPipe) clientId: string) {
    return this.clients.getById(clientId, { includeDeleted: true });
  }

  @Patch(':clientId')
  @ApiOperation({ summary: 'Update client account and profile' })
  @ResponseMessage('Client updated')
  update(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() dto: UpdateClientDto,
    @CurrentUser() admin: AuthenticatedUser,
    @RequestMetadata() meta: RequestMeta,
  ) {
    return this.clients.update(clientId, dto, admin, meta);
  }

  @Delete(':clientId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a client (soft delete, history preserved)' })
  @ResponseMessage('Client removed')
  async remove(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @RequestMetadata() meta: RequestMeta,
  ) {
    await this.clients.remove(clientId, admin, meta);
    return null;
  }

  @Delete(':clientId/permanent')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Permanently delete a client and all their records from the database' })
  @ResponseMessage('Client permanently deleted from database')
  async permanentDelete(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @RequestMetadata() meta: RequestMeta,
  ) {
    await this.clients.permanentDelete(clientId, admin, meta);
    return null;
  }

  @Get(':clientId/export')
  @ApiOperation({ summary: 'Download all client data as PDF, Excel (.xlsx), Word (.docx), or CSV' })
  async exportData(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Query('format') format = 'pdf',
    @CurrentUser() admin: AuthenticatedUser,
    @RequestMetadata() meta: RequestMeta,
    @Res() res: Response,
  ) {
    const file = await this.clients.exportData(clientId, format, admin, meta);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }

  @Post(':clientId/suspend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suspend a client (they are signed out and cannot log in)' })
  @ResponseMessage('Client suspended')
  suspend(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @RequestMetadata() meta: RequestMeta,
  ) {
    return this.clients.setStatus(clientId, 'SUSPENDED', admin, meta);
  }

  @Post(':clientId/reactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reactivate a suspended client' })
  @ResponseMessage('Client reactivated')
  reactivate(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @RequestMetadata() meta: RequestMeta,
  ) {
    return this.clients.setStatus(clientId, 'ACTIVE', admin, meta);
  }

  @Post(':clientId/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore a soft-deleted client account and preserve all history' })
  @ResponseMessage('Client account restored')
  restore(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() dto: RestoreClientDto,
    @CurrentUser() admin: AuthenticatedUser,
    @RequestMetadata() meta: RequestMeta,
  ) {
    return this.clients.restore(clientId, dto ?? {}, admin, meta);
  }

  @Post(':clientId/reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reset a client password to the default',
    description:
      'Sets the password back to `<username>#713`, signs the client out everywhere and returns ' +
      '`{ username, password }`. For a client with no login yet, send `username` to set one up.',
  })
  @ResponseMessage('Password reset')
  resetPassword(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() dto: ResetClientPasswordDto,
    @CurrentUser() admin: AuthenticatedUser,
    @RequestMetadata() meta: RequestMeta,
  ) {
    return this.clients.resetPassword(clientId, dto, admin, meta);
  }

  @Post(':clientId/impersonate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Login as this client',
    description:
      'Returns a short-lived token pair acting as the client. The admin remains the audited actor; ' +
      'password/email changes are blocked while impersonating.',
  })
  @ResponseMessage('Viewing as client')
  impersonate(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @RequestMetadata() meta: RequestMeta,
  ) {
    return this.clients.impersonate(clientId, admin, meta);
  }

  // --- private coach notes -------------------------------------------------

  @Get(':clientId/notes')
  @ApiOperation({ summary: 'Private coach notes about this client' })
  listNotes(@Param('clientId', ParseUUIDPipe) clientId: string) {
    return this.clients.listNotes(clientId);
  }

  @Post(':clientId/notes')
  @ResponseMessage('Note added')
  addNote(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() dto: CoachNoteDto,
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    return this.clients.addNote(clientId, dto, admin);
  }

  @Patch(':clientId/notes/:noteId')
  @ResponseMessage('Note updated')
  updateNote(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Body() dto: CoachNoteDto,
  ) {
    return this.clients.updateNote(clientId, noteId, dto);
  }

  @Delete(':clientId/notes/:noteId')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Note deleted')
  async deleteNote(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
  ) {
    await this.clients.deleteNote(clientId, noteId);
    return null;
  }
}
