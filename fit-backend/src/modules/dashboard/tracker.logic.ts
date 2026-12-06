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

export interface WeightPlateauResult {
  status: 'plateau' | 'regression';
  deltaTowardGoalKg: number;
  spanDays: number;
}

export interface StrengthStagnationResult {
  exerciseId: string;
  name: string;
  latestE1rm: number;
  previousBestE1rm: number;
  exposures: number;
}

const isoDaysBetween = (fromIso: string, toIso: string): number =>
  Math.round((new Date(`${toIso}T00:00:00Z`).getTime() - new Date(`${fromIso}T00:00:00Z`).getTime()) / 86_400_000);

/**
 * Detects weight plateau (< 0.2 kg progress over 21+ days) or regression
 * (> 0.5 kg away from goal) when a client has >= 3 weight readings.
 */
export function detectWeightPlateau(
  points: { date: string; value: number }[],
  startingKg: number | null,
  goalKg: number | null,
): WeightPlateauResult | null {
  if (goalKg === null || !Number.isFinite(goalKg) || points.length < 3) return null;
  const first = points[0];
  const last = points[points.length - 1];
  if (!Number.isFinite(first.value) || !Number.isFinite(last.value)) return null;
  const spanDays = isoDaysBetween(first.date, last.date);
  if (spanDays < 21) return null;

  const baseline = startingKg !== null && Number.isFinite(startingKg) ? startingKg : first.value;
  if (goalKg === baseline) return null;

  const losing = goalKg < baseline;
  // Goal already achieved or exceeded: maintaining at/beyond target is not a plateau.
  if (losing ? last.value <= goalKg : last.value >= goalKg) return null;

  const towardGoal = Math.round((losing ? first.value - last.value : last.value - first.value) * 10) / 10;
  if (towardGoal < -0.5) return { status: 'regression', deltaTowardGoalKg: towardGoal, spanDays };
  if (towardGoal < 0.2) return { status: 'plateau', deltaTowardGoalKg: towardGoal, spanDays };
  return null;
}

/**
 * Detects lifts with >= 3 distinct session exposures where the latest Epley
 * e1RM has stalled or declined relative to the prior 2+ exposures.
 */
export function detectStrengthStagnation(
  sessions: {
    date: string;
    sets: { exerciseId: string; name: string; weightKg: number; reps: number }[];
  }[],
): StrengthStagnationResult[] {
  const byEx = new Map<string, { name: string; byDate: Map<string, number> }>();
  for (const s of sessions) {
    for (const st of s.sets) {
      const est = e1rm(st.weightKg, st.reps);
      if (est <= 0) continue;
      const entry = byEx.get(st.exerciseId) ?? { name: st.name, byDate: new Map<string, number>() };
      const cur = entry.byDate.get(s.date) ?? 0;
      if (est > cur) entry.byDate.set(s.date, est);
      byEx.set(st.exerciseId, entry);
    }
  }

  const stalled: StrengthStagnationResult[] = [];
  for (const [exerciseId, info] of byEx.entries()) {
    const ordered = [...info.byDate.entries()].sort(([a], [b]) => a.localeCompare(b));
    if (ordered.length < 3) continue;
    const values = ordered.map(([, v]) => v);
    const latest = values[values.length - 1];
    const prev1 = values[values.length - 2];
    const prev2 = values[values.length - 3];
    const previousBest = Math.max(...values.slice(0, -1));
    if ((latest <= prev1 && prev1 <= prev2) || (latest < previousBest && latest <= prev1)) {
      stalled.push({
        exerciseId,
        name: info.name,
        latestE1rm: latest,
        previousBestE1rm: previousBest,
        exposures: ordered.length,
      });
    }
  }
  return stalled.sort((a, b) => b.exposures - a.exposures);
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
  weightPlateau?: WeightPlateauResult | null;
  stalledLifts?: StrengthStagnationResult[];
  recurringPainCount?: number;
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
  if (f.weightPlateau?.status === 'regression') {
    red.push({ tone: 'red', text: `Weight moving away from goal (${f.weightPlateau.deltaTowardGoalKg} kg over ${f.weightPlateau.spanDays}d)` });
  }
  if ((f.recurringPainCount ?? 0) >= 2) {
    red.push({ tone: 'red', text: `${f.recurringPainCount} pain reports in the last 30 days` });
  }

  if (!f.hasProgram) yellow.push({ tone: 'yellow', text: 'No program assigned' });
  else if (f.programEndsInDays !== null && f.programEndsInDays >= 0 && f.programEndsInDays <= 7) {
    yellow.push({ tone: 'yellow', text: f.programEndsInDays === 0 ? 'Program ends today' : `Program ends in ${plural(f.programEndsInDays, 'day')}` });
  }
  if (f.weightPlateau?.status === 'plateau') {
    yellow.push({ tone: 'yellow', text: `Weight plateaued (${f.weightPlateau.deltaTowardGoalKg >= 0 ? '+' : ''}${f.weightPlateau.deltaTowardGoalKg} kg over ${f.weightPlateau.spanDays}d)` });
  }
  if (f.stalledLifts && f.stalledLifts.length > 0) {
    const names = f.stalledLifts.slice(0, 2).map((l) => l.name).join(', ');
    yellow.push({ tone: 'yellow', text: `Strength stalled on ${names}` });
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
