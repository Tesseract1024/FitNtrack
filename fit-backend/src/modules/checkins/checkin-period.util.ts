import { CheckinFrequency } from '@prisma/client';
import { addDays, isoWeekday, toDateOnly } from '@/common/utils/date.util';

export interface CheckinScheduleRule {
  frequency?: CheckinFrequency;
  dueWeekday?: number | null;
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
 * The canonical calendar period date (`forDate`) a check-in submission on `date`
 * belongs to:
 * - WEEKLY with `dueWeekday` (1=Mon..7=Sun): most recent `dueWeekday` on or before `date`.
 * - WEEKLY without `dueWeekday`: Monday of `date`'s ISO week.
 * - MONTHLY with `dueDayOfMonth`: most recent monthly due day (clamped to month length, e.g.
 *   31 -> 28/29 in Feb) on or before `date`.
 * - MONTHLY without `dueDayOfMonth`: 1st of `date`'s calendar month.
 */
export function checkinPeriodDate(rule: CheckinScheduleRule, date: Date): Date {
  if (rule.frequency === CheckinFrequency.WEEKLY) {
    const targetWeekday = rule.dueWeekday && rule.dueWeekday >= 1 && rule.dueWeekday <= 7 ? rule.dueWeekday : 1;
    const diff = (isoWeekday(date) - targetWeekday + 7) % 7;
    return addDays(date, -diff);
  }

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
  const isUnpinned =
    rule.frequency === CheckinFrequency.WEEKLY ? !rule.dueWeekday : !rule.dueDayOfMonth;

  for (let d = from; d <= to; d = addDays(d, 1)) {
    const p = checkinPeriodDate(rule, d);
    const key = toDateOnly(p);
    if (isUnpinned) {
      // Any day in that week/month makes that period's check-in expected.
      seen.add(key);
    } else if (key >= fromKey) {
      seen.add(key);
    }
  }

  return [...seen].sort();
}
