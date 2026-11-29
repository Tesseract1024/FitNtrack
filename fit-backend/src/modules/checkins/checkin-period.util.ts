import { CheckinFrequency } from '@prisma/client';
import { addDays, toDateOnly } from '@/common/utils/date.util';

export interface CheckinScheduleRule {
  frequency?: CheckinFrequency;
  dueDayOfMonth: number | null;
}

/** Number of days in the UTC calendar month (month0 is 0-indexed: 0=Jan..11=Dec). */
export function daysInMonthUtc(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

/** Date at UTC midnight on `targetDay` of `(year, month0)`, clamped to the month's last day. */
export function clampedMonthDate(year: number, month0: number, targetDay: number): Date {
  const day = Math.min(Math.max(1, targetDay), daysInMonthUtc(year, month0));
  return new Date(Date.UTC(year, month0, day));
}

/**
 * The canonical calendar period date (`forDate`) a monthly check-in submission on `date`
 * belongs to:
 * - With `dueDayOfMonth`: most recent monthly due day (clamped to month length, e.g.
 *   31 -> 28/29 in Feb) on or before `date`.
 * - Without `dueDayOfMonth`: 1st of `date`'s calendar month.
 */
export function checkinPeriodDate(rule: CheckinScheduleRule, date: Date): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  if (!rule.dueDayOfMonth) {
    return new Date(Date.UTC(y, m, 1));
  }

  const thisMonthDue = clampedMonthDate(y, m, rule.dueDayOfMonth);
  if (date.getTime() >= thisMonthDue.getTime()) {
    return thisMonthDue;
  }

  const prevMonth0 = m === 0 ? 11 : m - 1;
  const prevYear = m === 0 ? y - 1 : y;
  return clampedMonthDate(prevYear, prevMonth0, rule.dueDayOfMonth);
}

/**
 * Distinct expected `forDate` keys (YYYY-MM-DD) for `rule` across `[from, to]`,
 * ensuring a newly created client isn't penalized for periods that fell before
 * `from`.
 */
export function expectedPeriodKeysInRange(rule: CheckinScheduleRule, from: Date, to: Date): string[] {
  if (from > to) return [];
  const fromKey = toDateOnly(from);
  const seen = new Set<string>();

  for (let d = from; d <= to; d = addDays(d, 1)) {
    const p = checkinPeriodDate(rule, d);
    const key = toDateOnly(p);
    if (!rule.dueDayOfMonth) {
      // Any day in that calendar month makes that month's check-in expected.
      seen.add(key);
    } else if (key >= fromKey) {
      seen.add(key);
    }
  }

  return [...seen].sort();
}
