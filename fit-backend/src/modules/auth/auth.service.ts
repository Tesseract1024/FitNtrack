import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, Role, UsernameType, UserStatus } from '@prisma/client';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { RequestMeta } from '@/common/decorators/request-meta.decorator';
import { looksLikePhone, phoneKey } from '@/common/utils/login.util';
import { generateOpaqueToken, hashToken } from '@/common/utils/token.util';
import { AppConfigService } from '@/config/app-config.service';
import { AuditService } from '@/infrastructure/audit/audit.service';
import { MailService } from '@/infrastructure/mail/mail.service';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import {
  ChangePasswordDto,
  ChangeUsernameDto,
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
  TokenPairResponse,
} from './dto/auth.dto';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

export interface SessionUser {
  id: string;
  email: string;
  username: string | null;
  /** What the username is: a custom name, the email address or the mobile number */
  usernameType: UsernameType;
  /** True while the password is still the admin-issued username#713 */
  usingDefaultPassword: boolean;
  fullName: string;
  role: Role;
  timezone: string;
  avatarPath: string | null;
  impersonatedBy?: { id: string; fullName: string } | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  // ---------------------------------------------------------------- login ---

  async login(dto: LoginDto, meta: RequestMeta): Promise<{ tokens: TokenPairResponse; user: SessionUser }> {
    const identifier = dto.identifier.trim().toLowerCase();
    // A mobile number may be typed with +91, spaces or a leading 0; usernames
    // chosen as "mobile number" store the last 10 digits.
    const mobile = looksLikePhone(identifier) ? phoneKey(identifier) : null;
    const user = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: mobile
          ? [{ username: mobile }, { username: identifier }]
          : [{ email: identifier }, { username: identifier }],
      },
    });

    // Constant failure path: same message for unknown user / wrong password,
    // and we still spend the argon2 cost so timing does not reveal existence.
    const valid = await this.passwords.verify(user?.passwordHash ?? null, dto.password);
    if (!user || !valid) {
      await this.audit.log({
        action: 'auth.login_failed',
        actorId: user?.id ?? null,
        metadata: { identifier },
        meta,
      });
      throw new UnauthorizedException('Invalid username or password');
    }

    if (user.status === UserStatus.INVITED) {
      throw new ForbiddenException('Your login has not been set up yet. Ask your coach for your username and password.');
    }
    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException('Your account has been suspended. Contact your coach.');
    }

    const tokens = await this.tokens.issuePair({ userId: user.id, role: user.role, meta });
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({ action: 'auth.login', actorId: user.id, meta });

    return { tokens, user: this.toSessionUser(user) };
  }

  async refresh(rawToken: string, meta: RequestMeta): Promise<TokenPairResponse> {
    const result = await this.tokens.rotate(rawToken, meta);
    if ('reuseDetected' in result) {
      await this.audit.log({
        action: 'auth.refresh_reuse_detected',
        actorId: result.userId,
        meta,
      });
      throw new UnauthorizedException('Session expired. Please sign in again.');
    }
    return result.pair;
  }

  async logout(user: AuthenticatedUser, refreshToken: string | undefined, meta: RequestMeta): Promise<void> {
    if (refreshToken) {
      await this.tokens.revokeByRawToken(refreshToken, user.id);
    } else {
      await this.tokens.revokeAllForUser(user.id);
    }
    await this.audit.log({ action: 'auth.logout', user, meta });
  }

  async me(user: AuthenticatedUser): Promise<SessionUser> {
    const record = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return {
      ...this.toSessionUser(record),
      impersonatedBy: user.impersonatedBy
        ? { id: user.impersonatedBy.id, fullName: user.impersonatedBy.fullName }
        : null,
    };
  }

  // -------------------------------------------------------------- passwords --

  async changePassword(user: AuthenticatedUser, dto: ChangePasswordDto, meta: RequestMeta): Promise<void> {
    const record = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const ok = await this.passwords.verify(record.passwordHash, dto.currentPassword);
    if (!ok) throw new BadRequestException('Current password is incorrect');
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must be different from the current one');
    }

    const passwordHash = await this.passwords.hash(dto.newPassword);
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash, usingDefaultPassword: false } });
    // Sign out every other device
    await this.tokens.revokeAllForUser(user.id);
    await this.audit.log({ action: 'auth.password_changed', user, meta });
  }

  async forgotPassword(dto: ForgotPasswordDto, meta: RequestMeta): Promise<void> {
    // Zero-cost deployments have no email provider: self-service reset is then
    // handled by the admin (POST /admin/clients/:id/reset-password).
    if (!this.mail.isConfigured) {
      throw new BadRequestException(
        'Self-service password reset is not available. Please contact your coach to reset your password.',
      );
    }
    const user = await this.prisma.user.findFirst({
      where: { email: dto.email, deletedAt: null, status: UserStatus.ACTIVE },
    });
    // Always respond 200 so the endpoint cannot be used to enumerate accounts.
    if (!user) return;

    const token = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + this.config.tokens.passwordResetTtlMinutes * 60_000);
    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt },
    });
    await this.audit.log({ action: 'auth.password_reset_requested', actorId: user.id, meta });

    try {
      await this.mail.sendPasswordReset(user.email, user.fullName, token, expiresAt);
    } catch {
      // already logged by MailService; do not leak to caller
    }
  }

  async resetPassword(dto: ResetPasswordDto, meta: RequestMeta): Promise<void> {
    const reset = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(dto.token) },
      include: { user: true },
    });
    if (!reset || reset.usedAt || reset.expiresAt < new Date() || reset.user.deletedAt || reset.user.status !== UserStatus.ACTIVE) {
      throw new BadRequestException('This reset link is invalid or has expired');
    }

    const passwordHash = await this.passwords.hash(dto.newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: reset.userId }, data: { passwordHash, usingDefaultPassword: false } }),
      this.prisma.passwordResetToken.update({ where: { id: reset.id }, data: { usedAt: new Date() } }),
      this.prisma.passwordResetToken.updateMany({
        where: { userId: reset.userId, usedAt: null, id: { not: reset.id } },
        data: { expiresAt: new Date() },
      }),
    ]);
    await this.tokens.revokeAllForUser(reset.userId);
    await this.audit.log({ action: 'auth.password_reset_completed', actorId: reset.userId, meta });
  }

  /** A strong random password the user may take instead of typing their own. */
  suggestPassword(): { password: string } {
    return { password: this.passwords.generateTemporary(12) };
  }

  // -------------------------------------------------------------- username --

  /**
   * Switch what the user signs in with. Exactly one option applies:
   * EMAIL uses the account email, PHONE the mobile number (last 10 digits),
   * CUSTOM the name they type. A typed name is refused for EMAIL and PHONE.
   */
  async changeUsername(user: AuthenticatedUser, dto: ChangeUsernameDto, meta: RequestMeta): Promise<SessionUser> {
    const record = await this.prisma.user.findFirst({ where: { id: user.id, deletedAt: null } });
    if (!record) throw new NotFoundException('Account not found');

    let username: string;
    if (dto.type === UsernameType.CUSTOM) {
      if (!dto.username) throw new BadRequestException('Enter a username');
      username = dto.username;
    } else {
      if (dto.username !== undefined && dto.username !== null && dto.username !== '') {
        throw new BadRequestException('Leave the username empty when signing in with your email or mobile number');
      }
      if (dto.type === UsernameType.EMAIL) {
        username = record.email.toLowerCase();
      } else {
        const mobile = phoneKey(record.phone);
        if (!mobile) throw new BadRequestException('Add your mobile number to your profile first');
        username = mobile;
      }
    }

    const takenMessage =
      dto.type === UsernameType.CUSTOM
        ? 'That username is already taken'
        : dto.type === UsernameType.EMAIL
          ? 'This email is already used as a username by another account'
          : 'This mobile number is already used as a username by another account';
    const taken = await this.prisma.user.findFirst({
      where: { username, id: { not: record.id } },
      select: { id: true },
    });
    if (taken) throw new ConflictException(takenMessage);

    let updated;
    try {
      updated = await this.prisma.user.update({
        where: { id: record.id },
        data: { username, usernameType: dto.type },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException(takenMessage);
      }
      throw e;
    }
    await this.audit.log({ action: 'auth.username_changed', user, metadata: { type: dto.type }, meta });
    return this.toSessionUser(updated);
  }

  // ---------------------------------------------------------- impersonation --

  /**
   * "Login as client". Issues a short-lived session whose subject is the client
   * and whose actor is the admin. Everything the admin does is audited against
   * the admin's id; sensitive self-service actions are blocked by
   * NotImpersonatingGuard.
   */
  async impersonate(admin: AuthenticatedUser, clientId: string, meta: RequestMeta): Promise<{ tokens: TokenPairResponse; user: SessionUser }> {
    if (admin.role !== Role.ADMIN || admin.impersonatedBy) {
      throw new ForbiddenException('Only an admin can view as a client');
    }
    const client = await this.prisma.user.findFirst({
      where: { id: clientId, role: Role.CLIENT, deletedAt: null },
    });
    if (!client) throw new NotFoundException('Client not found');
    if (client.status !== UserStatus.ACTIVE) {
      throw new BadRequestException('Only active clients can be viewed. Set up their login or reactivate them first.');
    }

    const tokens = await this.tokens.issuePair({
      userId: client.id,
      role: client.role,
      actorId: admin.id,
      meta,
    });
    await this.audit.log({
      action: 'auth.impersonate_start',
      actorId: admin.id,
      subjectId: client.id,
      meta,
    });
    this.logger.log(`Admin ${admin.id} started viewing as client ${client.id}`);

    return {
      tokens,
      user: {
        ...this.toSessionUser(client),
        impersonatedBy: { id: admin.id, fullName: admin.fullName },
      },
    };
  }

  // -------------------------------------------------------------- helpers ---

  private toSessionUser(u: {
    id: string;
    email: string;
    username: string | null;
    usernameType: UsernameType;
    usingDefaultPassword: boolean;
    fullName: string;
    role: Role;
    timezone: string;
    avatarPath: string | null;
  }): SessionUser {
    return {
      id: u.id,
      email: u.email,
      username: u.username,
      usernameType: u.usernameType,
      usingDefaultPassword: u.usingDefaultPassword,
      fullName: u.fullName,
      role: u.role,
      timezone: u.timezone,
      avatarPath: u.avatarPath,
    };
  }
}
