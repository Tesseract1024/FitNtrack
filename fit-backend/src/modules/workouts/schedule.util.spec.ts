import { parseDateOnly } from '@/common/utils/date.util';
import { countTrainingDays, programDayIndexFor } from './schedule.util';

describe('schedule.util', () => {
  // Monday 2026-11-16 start, train Mon/Wed/Fri, 3-day program
  const input = {
    startDate: parseDateOnly('2026-11-16'),
    endDate: null,
    trainingWeekdays: [1, 3, 5],
    dayIds: ['d1', 'd2', 'd3'],
  };

  it('counts training days inclusively', () => {
    expect(countTrainingDays(input.startDate, parseDateOnly('2026-11-16'), [1, 3, 5])).toBe(1);
    expect(countTrainingDays(input.startDate, parseDateOnly('2026-11-20'), [1, 3, 5])).toBe(3);
    expect(countTrainingDays(input.startDate, parseDateOnly('2026-11-29'), [1, 3, 5])).toBe(6);
  });

  it('cycles program days over training weekdays', () => {
    expect(programDayIndexFor(input, parseDateOnly('2026-11-16'))).toBe(0); // Mon -> day 1
    expect(programDayIndexFor(input, parseDateOnly('2026-11-17'))).toBeNull(); // Tue rest
    expect(programDayIndexFor(input, parseDateOnly('2026-11-18'))).toBe(1); // Wed -> day 2
    expect(programDayIndexFor(input, parseDateOnly('2026-11-20'))).toBe(2); // Fri -> day 3
    expect(programDayIndexFor(input, parseDateOnly('2026-11-23'))).toBe(0); // next Mon -> day 1 again
  });

  it('returns null before start and after end', () => {
    expect(programDayIndexFor(input, parseDateOnly('2026-11-13'))).toBeNull();
    expect(programDayIndexFor({ ...input, endDate: parseDateOnly('2026-11-20') }, parseDateOnly('2026-11-23'))).toBeNull();
  });

  it('handles 5-day split on 3 training days', () => {
    const five = { ...input, dayIds: ['a', 'b', 'c', 'd', 'e'] };
    expect(programDayIndexFor(five, parseDateOnly('2026-11-20'))).toBe(2);
    expect(programDayIndexFor(five, parseDateOnly('2026-11-23'))).toBe(3);
    expect(programDayIndexFor(five, parseDateOnly('2026-11-25'))).toBe(4);
    expect(programDayIndexFor(five, parseDateOnly('2026-11-27'))).toBe(0);
  });
});
