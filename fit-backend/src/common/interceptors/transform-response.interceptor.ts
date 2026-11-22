import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { RESPONSE_MESSAGE_KEY } from '../decorators/response-message.decorator';
import { ApiResponse, Paginated } from '../interfaces/api-response.interface';
import { serializeDecimals } from '../utils/serialize.util';

function isPaginated(value: unknown): value is Paginated<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as Paginated<unknown>).items) &&
    typeof (value as Paginated<unknown>).meta === 'object'
  );
}

/**
 * Wraps handler results in the { success, message, data, meta? } envelope.
 * Paginated results ({ items, meta }) are flattened so `data` is the array
 * and `meta` carries paging info.
 */
@Injectable()
export class TransformResponseInterceptor<T> implements NestInterceptor<T, ApiResponse<T>> {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<ApiResponse<T>> {
    const message =
      this.reflector.getAllAndOverride<string>(RESPONSE_MESSAGE_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'OK';

    return next.handle().pipe(
      map((raw: T): ApiResponse<T> => {
        const payload = serializeDecimals(raw);
        if (isPaginated(payload)) {
          return { success: true, message, data: payload.items as T, meta: payload.meta };
        }
        return { success: true, message, data: payload ?? null };
      }),
    );
  }
}
