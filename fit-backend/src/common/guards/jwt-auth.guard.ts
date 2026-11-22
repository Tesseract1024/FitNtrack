import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserStatus } from '@prisma/client';
import type { Request } from 'express';
import { AppConfigService } from '@/config/app-config.service';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { AuthenticatedUser, JwtPayload } from '../auth/jwt-payload.interface';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

/**
 * Global guard. Verifies the bearer access token, loads the user and attaches
 * it to the request. Routes decorated with @Public() bypass it.
 *
 * The DB lookup on every request is deliberate for a ~30-user system: it means
 * suspending or deleting a user takes effect immediately, not after the access
 * token expires.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const token = this.extractBearer(request);
    if (!token) throw new UnauthorizedException('Missing bearer token');

    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token, {
        secret: this.config.jwt.accessSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    if (payload.type !== 'access') throw new UnauthorizedException('Wrong token type');

    const user = await this.prisma.user.findFirst({
      where: { id: payload.sub, deletedAt: null },
      select: { id: true, email: true, username: true, fullName: true, role: true, status: true, timezone: true },
    });
    if (!user) throw new UnauthorizedException('Account no longer exists');
    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Account is not active');
    }

    const authUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      timezone: user.timezone,
    };

    if (payload.act) {
      const actor = await this.prisma.user.findFirst({
        where: { id: payload.act, role: 'ADMIN', status: UserStatus.ACTIVE, deletedAt: null },
        select: { id: true, email: true, fullName: true },
      });
      // If the impersonating admin lost access, the impersonation dies with it.
      if (!actor) throw new UnauthorizedException('Impersonation session is no longer valid');
      authUser.impersonatedBy = actor;
    }

    request.user = authUser;
    return true;
  }

  private extractBearer(request: Request): string | undefined {
    const header = request.headers.authorization;
    if (!header) return undefined;
    const [scheme, token] = header.split(' ');
    return scheme?.toLowerCase() === 'bearer' && token ? token.trim() : undefined;
  }
}
