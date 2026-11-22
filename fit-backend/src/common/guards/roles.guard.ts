import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { AuthenticatedUser } from '../auth/jwt-payload.interface';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Enforces @Roles(). Runs after JwtAuthGuard (guard order = registration order).
 *
 * Important nuance for impersonation: when an admin is acting as a client the
 * request's role is CLIENT, so admin-only routes are NOT reachable from an
 * impersonation session. This stops a leaked impersonation token from
 * escalating back to admin privileges.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const { user } = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    if (!user) return false;
    if (!required.includes(user.role)) {
      throw new ForbiddenException('You do not have permission to perform this action');
    }
    return true;
  }
}
