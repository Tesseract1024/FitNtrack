import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { AuthenticatedUser } from '../auth/jwt-payload.interface';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { SKIP_SCREENING_KEY } from '../decorators/skip-screening.decorator';
import { HealthScreeningService } from '@/modules/health-screening/health-screening.service';

/**
 * Enforces that CLIENT users must have a CLEARED Health & Fitness Check before
 * accessing workouts, check-ins, tracking, or dashboard endpoints.
 *
 * Admins and admin-impersonation sessions bypass this gate (impersonation
 * cannot submit consent via NotImpersonatingGuard).
 */
@Injectable()
export class ScreeningClearedGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly screening: HealthScreeningService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_SCREENING_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) return true;

    const { user } = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    if (!user) return true;
    if (user.role !== Role.CLIENT || user.impersonatedBy) return true;

    const cleared = await this.screening.isClientCleared(user.id);
    if (!cleared) {
      throw new ForbiddenException(
        'Please complete your Health & Fitness Check before accessing your dashboard or workouts.',
      );
    }
    return true;
  }
}
