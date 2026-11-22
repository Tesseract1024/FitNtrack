import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { AppConfigService } from '@/config/app-config.service';
import { inviteEmail, passwordResetEmail, temporaryPasswordEmail } from './templates';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Thin wrapper over nodemailer. When SMTP_HOST is not configured (local dev)
 * emails are written to the log instead so the invite link is still visible.
 */
@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private transporter?: Transporter;

  constructor(private readonly config: AppConfigService) {}

  /** False when no SMTP server is configured (zero-cost mode: links are shared manually). */
  get isConfigured(): boolean {
    return Boolean(this.transporter);
  }

  inviteLink(token: string): string {
    return `${this.config.appWebUrl}/accept-invite?token=${encodeURIComponent(token)}`;
  }

  onModuleInit(): void {
    const { host, port, secure, user, pass } = this.config.mail;
    if (!host) {
      this.logger.warn('SMTP_HOST not set - emails will be logged to the console only');
      return;
    }
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user ? { user, pass } : undefined,
    });
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.transporter) {
      this.logger.log(`[DEV MAIL] to=${message.to} subject="${message.subject}"\n${message.text}`);
      return;
    }
    try {
      await this.transporter.sendMail({ from: this.config.mail.from, ...message });
    } catch (err) {
      // Mail failures must never break the business operation; the admin can resend.
      this.logger.error(`Failed to send email to ${message.to}: ${(err as Error).message}`);
      throw err;
    }
  }

  sendInvitation(to: string, fullName: string, token: string, expiresAt: Date): Promise<void> {
    return this.send({ to, ...inviteEmail({ fullName, link: this.inviteLink(token), expiresAt }) });
  }

  sendPasswordReset(to: string, fullName: string, token: string, expiresAt: Date): Promise<void> {
    const link = `${this.config.appWebUrl}/reset-password?token=${encodeURIComponent(token)}`;
    return this.send({ to, ...passwordResetEmail({ fullName, link, expiresAt }) });
  }

  sendTemporaryPassword(to: string, fullName: string, password: string): Promise<void> {
    const link = `${this.config.appWebUrl}/login`;
    return this.send({ to, ...temporaryPasswordEmail({ fullName, link, password }) });
  }
}
