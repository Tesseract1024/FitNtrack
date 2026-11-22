import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { AuthenticatedUser } from '../auth/jwt-payload.interface';

/**
 * Blocks sensitive self-service actions (change password, change email) while
 * an admin is impersonating a client. Apply per-handler with @UseGuards().
 */
@Injectable()
export class NotImpersonatingGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    if (user?.impersonatedBy) {
      throw new ForbiddenException('This action is not available while viewing as a client');
    }
    return true;
  }
}
