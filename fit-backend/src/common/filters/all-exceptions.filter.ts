import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { ApiErrorResponse } from '../interfaces/api-response.interface';

/**
 * Single exception filter for the whole app. Translates HttpExceptions,
 * Prisma errors and unknown errors into the standard error envelope and
 * makes sure internals never leak to clients.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { id?: string }>();

    const { status, error, message, details } = this.normalise(exception);

    if (status >= 500) {
      const err = exception instanceof Error ? exception : undefined;
      this.logger.error(
        `${request.method} ${request.url} -> ${status}: ${err?.message ?? String(exception)}`,
        err?.stack,
      );
    }

    const body: ApiErrorResponse = {
      success: false,
      statusCode: status,
      error,
      message,
      ...(details !== undefined ? { details } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
      requestId: request.id ?? (request.headers['x-request-id'] as string | undefined),
    };

    response.status(status).json(body);
  }

  private normalise(exception: unknown): {
    status: number;
    error: string;
    message: string;
    details?: unknown;
  } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        return { status, error: this.codeFor(status), message: res };
      }
      const obj = res as { message?: string | string[]; error?: string };
      if (Array.isArray(obj.message)) {
        // class-validator output
        return {
          status,
          error: 'VALIDATION_ERROR',
          message: 'Validation failed',
          details: obj.message,
        };
      }
      return {
        status,
        error: obj.error ? this.slug(obj.error) : this.codeFor(status),
        message: obj.message ?? exception.message,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002': {
          const target = (exception.meta?.target as string[] | undefined)?.join(', ');
          return {
            status: HttpStatus.CONFLICT,
            error: 'CONFLICT',
            message: target ? `A record with the same ${target} already exists` : 'Duplicate record',
          };
        }
        case 'P2025':
          return { status: HttpStatus.NOT_FOUND, error: 'NOT_FOUND', message: 'Record not found' };
        case 'P2003':
          return {
            status: HttpStatus.BAD_REQUEST,
            error: 'INVALID_REFERENCE',
            message: 'Referenced record does not exist',
          };
        case 'P2028':
          // Transaction timed out / already closed - almost always database latency.
          return {
            status: HttpStatus.SERVICE_UNAVAILABLE,
            error: 'TRANSACTION_TIMEOUT',
            message:
              'The database took too long to respond and the operation was rolled back. Please try again.',
          };
        case 'P1001':
        case 'P1002':
          return {
            status: HttpStatus.SERVICE_UNAVAILABLE,
            error: 'DATABASE_UNREACHABLE',
            message: 'Could not reach the database. Please try again shortly.',
          };
        default:
          break;
      }
    }

    if (exception instanceof Prisma.PrismaClientInitializationError) {
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'DATABASE_UNREACHABLE',
        message: 'Could not reach the database. Please try again shortly.',
      };
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      return {
        status: HttpStatus.BAD_REQUEST,
        error: 'BAD_REQUEST',
        message: 'Invalid data supplied',
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Something went wrong. Please try again.',
    };
  }

  private codeFor(status: number): string {
    return HttpStatus[status] ?? 'ERROR';
  }

  private slug(text: string): string {
    return text.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  }
}
