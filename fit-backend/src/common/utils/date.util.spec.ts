import { BadRequestException } from '@nestjs/common';
import { addDays, isoWeekday, parseDateOnly, toDateOnly, todayIn, ttlToSeconds } from './date.util';

describe('date.util', () => {
  it('parses and formats date-only values as UTC midnight', () => {
    const d = parseDateOnly('2026-11-17');
    expect(d.toISOString()).toBe('2026-11-17T00:00:00.000Z');
    expect(toDateOnly(d)).toBe('2026-11-17');
  });

  it('rejects malformed and calendar-rollover dates', () => {
    expect(() => parseDateOnly('17/11/2026')).toThrow(BadRequestException);
    expect(() => parseDateOnly('2026-13-40')).toThrow(BadRequestException);
    expect(() => parseDateOnly('2026-02-29')).toThrow(BadRequestException);
    expect(() => parseDateOnly('2026-02-31')).toThrow(BadRequestException);
    expect(() => parseDateOnly('2026-04-31')).toThrow(BadRequestException);
  });

  it('computes today in a timezone', () => {
    // 2026-11-16 20:00 UTC is already 2026-11-17 in Kolkata (UTC+5:30)
    const now = new Date('2026-11-16T20:00:00.000Z');
    expect(toDateOnly(todayIn('Asia/Kolkata', now))).toBe('2026-11-17');
    expect(toDateOnly(todayIn('America/Los_Angeles', now))).toBe('2026-11-16');
  });

  it('isoWeekday maps Sunday to 7', () => {
    expect(isoWeekday(parseDateOnly('2026-11-15'))).toBe(7); // Sunday
    expect(isoWeekday(parseDateOnly('2026-11-16'))).toBe(1); // Monday
  });

  it('addDays works across month boundaries', () => {
    expect(toDateOnly(addDays(parseDateOnly('2026-11-30'), 1))).toBe('2026-12-01');
  });

  it('ttlToSeconds', () => {
    expect(ttlToSeconds('15m')).toBe(900);
    expect(ttlToSeconds('1h')).toBe(3600);
    expect(ttlToSeconds('30d')).toBe(2_592_000);
    expect(() => ttlToSeconds('soon')).toThrow();
  });
});
