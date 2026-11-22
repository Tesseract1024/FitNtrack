import { addDays, daysBetween, isoWeekday } from '@/common/utils/date.util';

/**
 * Number of training days in the closed interval [start, date] given the
 * weekdays the client trains on. O(1) regardless of range length.
 */
export function countTrainingDays(start: Date, date: Date, weekdays: number[]): number {
  if (date < start) return 0;
  const total = daysBetween(start, date) + 1;
  const fullWeeks = Math.floor(total / 7);
  let count = fullWeeks * weekdays.length;
  const remainder = total - fullWeeks * 7;
  for (let i = 0; i < remainder; i++) {
    if (weekdays.includes(isoWeekday(addDays(start, fullWeeks * 7 + i)))) count++;
  }
  return count;
}

export interface ScheduleInput {
  startDate: Date;
  endDate: Date | null;
  trainingWeekdays: number[];
  /** program days ordered by dayNumber */
  dayIds: string[];
}

/**
 * Which program day (by index into dayIds) is scheduled on `date`, or null
 * for a rest day / outside the assignment window. Program days are cycled
 * across the client's training weekdays, Kahunas-style: the first training
 * day on/after startDate is day 1, the next is day 2, and so on.
 */
export function programDayIndexFor(input: ScheduleInput, date: Date): number | null {
  if (input.dayIds.length === 0) return null;
  if (date < input.startDate) return null;
  if (input.endDate && date > input.endDate) return null;
  if (!input.trainingWeekdays.includes(isoWeekday(date))) return null;
  const n = countTrainingDays(input.startDate, date, input.trainingWeekdays);
  return (n - 1) % input.dayIds.length;
}
