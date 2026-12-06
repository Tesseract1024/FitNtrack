import { BadRequestException } from '@nestjs/common';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * All "calendar day" values (check-in dates, log dates, schedule dates) are
 * stored as Postgres DATE and travel over the API as YYYY-MM-DD strings.
 * Prisma represents DATE columns as a JS Date at UTC midnight, so these
 * helpers always work in UTC to avoid off-by-one-day bugs.
 */

export function parseDateOnly(value: string): Date {
  if (!DATE_ONLY.test(value)) {
    throw new BadRequestException(`Invalid date "${value}", expected YYYY-MM-DD`);
  }
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException(`Invalid date "${value}"`);
  }
  return d;
}

export function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Today's calendar date in the given IANA timezone, as UTC-midnight Date. */
export function todayIn(timezone: string, now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now); // en-CA yields YYYY-MM-DD
  return parseDateOnly(parts);
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

export function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

/** ISO weekday: 1 = Monday ... 7 = Sunday */
export function isoWeekday(date: Date): number {
  const d = date.getUTCDay();
  return d === 0 ? 7 : d;
}

/** Resolve a from/to query into concrete bounds, defaulting to the last N days. */
export function resolveRange(
  from: string | undefined,
  to: string | undefined,
  timezone: string,
  defaultDays = 30,
): { from: Date; to: Date } {
  const end = to ? parseDateOnly(to) : todayIn(timezone);
  const start = from ? parseDateOnly(from) : addDays(end, -(defaultDays - 1));
  if (start > end) throw new BadRequestException('"from" must be on or before "to"');
  return { from: start, to: end };
}

/** Parses "15m", "1h", "30d" style TTLs into seconds. */
export function ttlToSeconds(ttl: string): number {
  const match = /^(\d+)\s*(s|m|h|d)$/i.exec(ttl.trim());
  if (!match) throw new Error(`Invalid TTL "${ttl}"`);
  const n = Number(match[1]);
  switch (match[2].toLowerCase()) {
    case 's':
      return n;
    case 'm':
      return n * 60;
    case 'h':
      return n * 3600;
    default:
      return n * 86400;
  }
}
