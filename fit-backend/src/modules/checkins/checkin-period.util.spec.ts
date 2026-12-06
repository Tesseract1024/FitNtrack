import { CheckinFrequency } from '@prisma/client';
import { parseDateOnly, toDateOnly } from '@/common/utils/date.util';
import { checkinPeriodDate, expectedPeriodKeysInRange } from './checkin-period.util';

describe('checkinPeriodDate', () => {
  const d = (iso: string) => parseDateOnly(iso);

  it('MONTHLY without dueDayOfMonth maps every date in the month to the 1st', () => {
    const rule = { frequency: CheckinFrequency.MONTHLY, dueDayOfMonth: null };
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-11-01')))).toBe('2026-11-01');
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-11-19')))).toBe('2026-11-01');
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-11-30')))).toBe('2026-11-01');
  });

  it('MONTHLY with dueDayOfMonth maps to current month on/after due day, else previous month', () => {
    const rule = { frequency: CheckinFrequency.MONTHLY, dueDayOfMonth: 15 };
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-11-15')))).toBe('2026-11-15');
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-11-29')))).toBe('2026-11-15');
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-11-05')))).toBe('2026-10-15');
    // Year boundary rollover
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-01-05')))).toBe('2025-12-15');
  });

  it('MONTHLY with dueDayOfMonth=31 clamps to shorter months and leap years', () => {
    const rule = { frequency: CheckinFrequency.MONTHLY, dueDayOfMonth: 31 };
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-02-28')))).toBe('2026-02-28');
    expect(toDateOnly(checkinPeriodDate(rule, d('2024-02-29')))).toBe('2024-02-29'); // leap year
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-04-30')))).toBe('2026-04-30');
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-03-10')))).toBe('2026-02-28');
  });

  it('expectedPeriodKeysInRange computes fair expected check-in windows', () => {
    const monthlyAny = { frequency: CheckinFrequency.MONTHLY, dueDayOfMonth: null };
    expect(expectedPeriodKeysInRange(monthlyAny, d('2026-11-10'), d('2026-11-29'))).toEqual(['2026-11-01']);

    const monthly15 = { frequency: CheckinFrequency.MONTHLY, dueDayOfMonth: 15 };
    expect(expectedPeriodKeysInRange(monthly15, d('2026-11-20'), d('2026-11-29'))).toEqual([]);
    expect(expectedPeriodKeysInRange(monthly15, d('2026-11-01'), d('2026-11-29'))).toEqual(['2026-11-15']);
  });

  it('WEEKLY without dueWeekday maps every date in the week to Monday', () => {
    const rule = { frequency: CheckinFrequency.WEEKLY, dueWeekday: null, dueDayOfMonth: null };
    // 2026-12-07 is Monday, 2026-12-13 is Sunday
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-12-07')))).toBe('2026-12-07');
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-12-09')))).toBe('2026-12-07');
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-12-13')))).toBe('2026-12-07');
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-12-06')))).toBe('2026-11-30');
  });

  it('WEEKLY with dueWeekday=7 (Sunday) maps to current or previous Sunday', () => {
    const rule = { frequency: CheckinFrequency.WEEKLY, dueWeekday: 7, dueDayOfMonth: null };
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-12-06')))).toBe('2026-12-06');
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-12-09')))).toBe('2026-12-06');
    expect(toDateOnly(checkinPeriodDate(rule, d('2026-12-13')))).toBe('2026-12-13');
  });

  it('expectedPeriodKeysInRange computes fair expected weekly check-in windows', () => {
    const weeklySunday = { frequency: CheckinFrequency.WEEKLY, dueWeekday: 7, dueDayOfMonth: null };
    // 2026-12-08 (Tue) to 2026-12-12 (Sat): Sunday 2026-12-06 was before `from`, Sunday 2026-12-13 is after `to`
    expect(expectedPeriodKeysInRange(weeklySunday, d('2026-12-08'), d('2026-12-12'))).toEqual([]);
    // 2026-12-01 (Tue) to 2026-12-15 (Tue): Sundays are 2026-12-06 and 2026-12-13
    expect(expectedPeriodKeysInRange(weeklySunday, d('2026-12-01'), d('2026-12-15'))).toEqual([
      '2026-12-06',
      '2026-12-13',
    ]);
  });
});
