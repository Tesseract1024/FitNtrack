import { Prisma } from '@prisma/client';

/**
 * Recursively converts Prisma Decimal values to plain numbers and leaves
 * everything else untouched, so API consumers (web + Flutter) receive JSON
 * numbers instead of decimal strings.
 */
export function serializeDecimals<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Prisma.Decimal.isDecimal(value)) return (value as unknown as Prisma.Decimal).toNumber() as T;
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map((v) => serializeDecimals(v)) as T;
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = serializeDecimals(v);
    }
    return out as T;
  }
  return value;
}
