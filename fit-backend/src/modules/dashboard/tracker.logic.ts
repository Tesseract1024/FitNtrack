/**
 * Pure helpers for the per-client tracker. Everything here works on plain
 * values so it can be unit-tested without a database.
 */

export type DayState = 'done' | 'extra' | 'skipped' | 'missed' | 'today' | 'rest';

export interface DayLogValues {
  weightKg: number | null;
  steps: number | null;
  sleepHours: number | null;
  waterLiters: number | null;
  energy: number | null;
  mood: number | null;
  soreness: number | null;
  activeMinutes: number | null;
}

export interface DaySession {
  id: string;
  status: 'COMPLETED' | 'SKIPPED' | 'IN_PROGRESS';
  title: string;
  durationSec: number | null;
  rating: number | null;
  sets: number;
  volumeKg: number;
}

export interface TrackerDay {
  date: string;
  /** Program day planned for this date, null on rest days / no program. */
  planned: string | null;
  state: DayState;
  session: DaySession | null;
  log: DayLogValues | null;
  checkin: { id: string; reviewed: boolean } | null;
}

/**
 * Status of one calendar day. A completed session always counts, planned or not.
 * A planned day in the past with nothing completed or skipped is "missed".
 */
export function dayState(planned: boolean, session: DaySession | null, isToday: boolean): DayState {
  if (session?.status === 'COMPLETED') return planned ? 'done' : 'extra';
  if (session?.status === 'SKIPPED') return 'skipped';
  if (!planned) return 'rest';
  return isToday ? 'today' : 'missed';
}

export interface PeriodMetrics {
  planned: number;
  completed: number;
  /** completed sessions on days without a plan */
  extra: number;
  skipped: number;
  missed: number;
  adherencePct: number | null;
  trainingMinutes: number;
  volumeKg: number;
  sets: number;
  avgRating: number | null;
  avgSleepHours: number | null;
  avgSteps: number | null;
  avgWaterLiters: number | null;
  avgEnergy: number | null;
  avgMood: number | null;
  avgSoreness: number | null;
  loggedDays: number;
  checkins: number;
  activeDays: number;
}

export function avg(values: (number | null | undefined)[], digits = 1): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (nums.length === 0) return null;
  const f = 10 ** digits;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * f) / f;
}

/**
 * Metrics for a run of days. "today" is not counted as missed (the day isn't over),
 * and it only counts towards adherence once the workout is done.
 */
export function periodMetrics(days: TrackerDay[]): PeriodMetrics {
  const count = (s: DayState) => days.filter((d) => d.state === s).length;
  const completed = count('done');
  const skipped = count('skipped');
  const missed = count('missed');
  const plannedSoFar = days.filter((d) => d.planned && d.state !== 'today').length;
  const sessions = days.map((d) => d.session).filter((s): s is DaySession => s?.status === 'COMPLETED');
  const logs = days.map((d) => d.log).filter((l): l is DayLogValues => l !== null);
  return {
    planned: days.filter((d) => d.planned).length,
    completed,
    extra: count('extra'),
    skipped,
    missed,
    adherencePct: plannedSoFar ? Math.round((completed / plannedSoFar) * 100) : null,
    trainingMinutes: Math.round(sessions.reduce((a, s) => a + (s.durationSec ?? 0), 0) / 60),
    volumeKg: Math.round(sessions.reduce((a, s) => a + s.volumeKg, 0)),
    sets: sessions.reduce((a, s) => a + s.sets, 0),
    avgRating: avg(sessions.map((s) => s.rating)),
    avgSleepHours: avg(logs.map((l) => l.sleepHours)),
    avgSteps: avg(logs.map((l) => l.steps), 0),
    avgWaterLiters: avg(logs.map((l) => l.waterLiters)),
    avgEnergy: avg(logs.map((l) => l.energy)),
    avgMood: avg(logs.map((l) => l.mood)),
    avgSoreness: avg(logs.map((l) => l.soreness)),
    loggedDays: logs.length,
    checkins: days.filter((d) => d.checkin).length,
    activeDays: days.filter((d) => d.log || d.checkin || d.session?.status === 'COMPLETED').length,
  };
}

/** A day counts towards the streak if the client logged, checked in or trained. */
export const isActiveDay = (d: TrackerDay) => Boolean(d.log || d.checkin || d.session?.status === 'COMPLETED');

/**
 * Current streak counts back from today; today not being active yet doesn't
 * break it (the client still has time), so counting starts from yesterday then.
 */
export function streaks(days: TrackerDay[]): { current: number; best: number } {
  let best = 0;
  let run = 0;
  for (const d of days) {
    run = isActiveDay(d) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  let current = 0;
  let i = days.length - 1;
  if (i >= 0 && !isActiveDay(days[i])) i--;
  for (; i >= 0 && isActiveDay(days[i]); i--) current++;
  return { current, best };
}

/** Epley estimated one-rep max. */
export function e1rm(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return weightKg;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

/** Monday of the ISO week, as YYYY-MM-DD. */
export function weekStartOf(date: string): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  const wd = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (wd - 1));
  return d.toISOString().slice(0, 10);
}

export interface Flag {
  tone: 'red' | 'yellow' | 'green';
  text: string;
}

export interface FlagInput {
  daysSinceActivity: number | null;
  missedLast7: number;
  unreviewedCheckins: number;
  unreadMessages: number;
  hasProgram: boolean;
  programEndsInDays: number | null;
  metrics: PeriodMetrics;
  prCount: number;
  weightTowardGoalKg: number | null;
  rangeDays: number;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Plain-language things the coach should know, most urgent first. */
export function trackerFlags(f: FlagInput): Flag[] {
  const red: Flag[] = [];
  const yellow: Flag[] = [];
  const green: Flag[] = [];

  if (f.daysSinceActivity === null) red.push({ tone: 'red', text: 'Hasn’t logged anything yet' });
  else if (f.daysSinceActivity >= 3) red.push({ tone: 'red', text: `No activity for ${f.daysSinceActivity} days` });
  if (f.missedLast7 >= 2) red.push({ tone: 'red', text: `Missed ${plural(f.missedLast7, 'planned workout')} in the last 7 days` });

  if (!f.hasProgram) yellow.push({ tone: 'yellow', text: 'No program assigned' });
  else if (f.programEndsInDays !== null && f.programEndsInDays >= 0 && f.programEndsInDays <= 7) {
    yellow.push({ tone: 'yellow', text: f.programEndsInDays === 0 ? 'Program ends today' : `Program ends in ${plural(f.programEndsInDays, 'day')}` });
  }
  if (f.unreviewedCheckins > 0) yellow.push({ tone: 'yellow', text: `${plural(f.unreviewedCheckins, 'check-in')} waiting for your review` });
  if (f.unreadMessages > 0) yellow.push({ tone: 'yellow', text: `${plural(f.unreadMessages, 'unread message')}` });
  if (f.metrics.avgSleepHours !== null && f.metrics.avgSleepHours < 6) yellow.push({ tone: 'yellow', text: `Sleeping ${f.metrics.avgSleepHours} h a night on average` });
  if (f.metrics.avgSoreness !== null && f.metrics.avgSoreness >= 4) yellow.push({ tone: 'yellow', text: `High soreness (${f.metrics.avgSoreness}/5 on average)` });

  if (f.metrics.adherencePct !== null && f.metrics.adherencePct >= 85 && f.metrics.completed >= 3) {
    green.push({ tone: 'green', text: `${f.metrics.adherencePct}% of planned workouts done` });
  }
  if (f.prCount > 0) green.push({ tone: 'green', text: `${plural(f.prCount, 'new personal best')} in the last ${f.rangeDays} days` });
  if (f.weightTowardGoalKg !== null && f.weightTowardGoalKg >= 0.5) {
    green.push({ tone: 'green', text: `${f.weightTowardGoalKg} kg closer to goal weight` });
  }
  return [...red, ...yellow, ...green];
}
