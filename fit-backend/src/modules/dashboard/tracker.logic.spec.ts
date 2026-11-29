import { DaySession, dayState, detectStrengthStagnation, detectWeightPlateau, e1rm, periodMetrics, streaks, TrackerDay, trackerFlags, weekStartOf } from './tracker.logic';

const session = (status: DaySession['status'], extra: Partial<DaySession> = {}): DaySession => ({
  id: 's',
  status,
  title: 'Push',
  durationSec: 3600,
  rating: 4,
  sets: 10,
  volumeKg: 1000,
  ...extra,
});

const day = (over: Partial<TrackerDay>): TrackerDay => ({
  date: '2026-11-01',
  planned: null,
  state: 'rest',
  session: null,
  log: null,
  checkin: null,
  ...over,
});

const log = (o: Partial<NonNullable<TrackerDay['log']>> = {}) => ({
  weightKg: null,
  steps: null,
  sleepHours: null,
  waterLiters: null,
  energy: null,
  mood: null,
  soreness: null,
  activeMinutes: null,
  ...o,
});

describe('dayState', () => {
  it('a completed planned workout is done, an unplanned one is extra', () => {
    expect(dayState(true, session('COMPLETED'), false)).toBe('done');
    expect(dayState(false, session('COMPLETED'), false)).toBe('extra');
  });
  it('a skipped workout is skipped even on a rest day', () => {
    expect(dayState(true, session('SKIPPED'), false)).toBe('skipped');
    expect(dayState(false, session('SKIPPED'), false)).toBe('skipped');
  });
  it('a planned past day with nothing done is missed, today is not missed yet', () => {
    expect(dayState(true, null, false)).toBe('missed');
    expect(dayState(true, null, true)).toBe('today');
    expect(dayState(true, session('IN_PROGRESS'), true)).toBe('today');
  });
  it('an unplanned day with nothing is rest', () => {
    expect(dayState(false, null, false)).toBe('rest');
  });
});

describe('periodMetrics', () => {
  it('counts adherence against planned days that are over, and averages logs', () => {
    const days: TrackerDay[] = [
      day({ planned: 'A', state: 'done', session: session('COMPLETED', { volumeKg: 1200, durationSec: 1800 }), log: log({ sleepHours: 7, steps: 8000 }) }),
      day({ planned: 'B', state: 'missed' }),
      day({ planned: 'C', state: 'skipped', session: session('SKIPPED') }),
      day({ state: 'extra', session: session('COMPLETED', { volumeKg: 300, durationSec: 600 }), log: log({ sleepHours: 5 }) }),
      day({ planned: 'D', state: 'today', checkin: { id: 'c', reviewed: false } }),
    ];
    const m = periodMetrics(days);
    expect(m.planned).toBe(4);
    expect(m.completed).toBe(1);
    expect(m.missed).toBe(1);
    expect(m.skipped).toBe(1);
    expect(m.extra).toBe(1);
    expect(m.adherencePct).toBe(33); // 1 of 3 finished planned days; today not counted
    expect(m.volumeKg).toBe(1500);
    expect(m.trainingMinutes).toBe(40);
    expect(m.avgSleepHours).toBe(6);
    expect(m.avgSteps).toBe(8000);
    expect(m.loggedDays).toBe(2);
    expect(m.checkins).toBe(1);
    expect(m.activeDays).toBe(3);
  });
  it('has no adherence when nothing was planned', () => {
    expect(periodMetrics([day({})]).adherencePct).toBeNull();
  });
});

describe('streaks', () => {
  const active = day({ log: log() });
  const idle = day({});
  it('counts back from today, and an idle today does not break it', () => {
    expect(streaks([idle, active, active, active]).current).toBe(3);
    expect(streaks([idle, active, active, idle]).current).toBe(2);
    expect(streaks([active, idle, idle]).current).toBe(0);
  });
  it('tracks the best run', () => {
    expect(streaks([active, active, active, idle, active]).best).toBe(3);
  });
});

describe('e1rm and weekStartOf', () => {
  it('uses Epley and ignores empty sets', () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(100, 5)).toBe(116.7);
    expect(e1rm(0, 5)).toBe(0);
    expect(e1rm(50, 0)).toBe(0);
  });
  it('returns the Monday of the week', () => {
    expect(weekStartOf('2026-11-22')).toBe('2026-11-16'); // Sunday
    expect(weekStartOf('2026-11-16')).toBe('2026-11-16'); // Monday
    expect(weekStartOf('2026-11-18')).toBe('2026-11-16');
  });
});

describe('trackerFlags', () => {
  const base = periodMetrics([]);
  const input = {
    daysSinceActivity: 0,
    missedLast7: 0,
    unreviewedCheckins: 0,
    unreadMessages: 0,
    hasProgram: true,
    programEndsInDays: null,
    metrics: base,
    prCount: 0,
    weightTowardGoalKg: null,
    rangeDays: 30,
  };
  it('is quiet for a client who is on track', () => {
    expect(trackerFlags(input)).toEqual([]);
  });
  it('puts urgent things first', () => {
    const flags = trackerFlags({ ...input, daysSinceActivity: 5, unreviewedCheckins: 2, prCount: 1, hasProgram: false });
    expect(flags.map((f) => f.tone)).toEqual(['red', 'yellow', 'yellow', 'green']);
    expect(flags[0].text).toBe('No activity for 5 days');
    expect(flags[2].text).toBe('2 check-ins waiting for your review');
    expect(flags[3].text).toBe('1 new personal best in the last 30 days');
  });
  it('warns about poor sleep, high soreness and a program ending soon', () => {
    const texts = trackerFlags({ ...input, programEndsInDays: 3, metrics: { ...base, avgSleepHours: 5.5, avgSoreness: 4.2 } }).map((f) => f.text);
    expect(texts).toEqual(['Program ends in 3 days', 'Sleeping 5.5 h a night on average', 'High soreness (4.2/5 on average)']);
  });
  it('praises consistency and progress toward goal weight', () => {
    const texts = trackerFlags({ ...input, metrics: { ...base, adherencePct: 90, completed: 9 }, weightTowardGoalKg: 1.2 }).map((f) => f.text);
    expect(texts).toEqual(['90% of planned workouts done', '1.2 kg closer to goal weight']);
  });
  it('flags weight plateau/regression, strength stagnation and recurring pain', () => {
    const flags = trackerFlags({
      ...input,
      weightPlateau: { status: 'regression', deltaTowardGoalKg: -1.1, spanDays: 25 },
      stalledLifts: [{ exerciseId: 'ex-1', name: 'Squat', latestE1rm: 100, previousBestE1rm: 110, exposures: 3 }],
      recurringPainCount: 2,
    });
    expect(flags.map((f) => f.text)).toEqual([
      'Weight moving away from goal (-1.1 kg over 25d)',
      '2 pain reports in the last 30 days',
      'Strength stalled on Squat',
    ]);
  });
});

describe('detectWeightPlateau & detectStrengthStagnation', () => {
  it('detects weight plateau (< 0.2 kg over 21+ days) and regression', () => {
    expect(
      detectWeightPlateau(
        [
          { date: '2026-11-01', value: 78 },
          { date: '2026-11-12', value: 78.1 },
          { date: '2026-11-25', value: 78.0 },
        ],
        80,
        72,
      ),
    ).toEqual({ status: 'plateau', deltaTowardGoalKg: 0, spanDays: 24 });

    expect(
      detectWeightPlateau(
        [
          { date: '2026-11-01', value: 78 },
          { date: '2026-11-12', value: 78.6 },
          { date: '2026-11-25', value: 79.1 },
        ],
        80,
        72,
      ),
    ).toEqual({ status: 'regression', deltaTowardGoalKg: -1.1, spanDays: 24 });

    expect(
      detectWeightPlateau(
        [
          { date: '2026-11-01', value: 78 },
          { date: '2026-11-12', value: 77.5 },
          { date: '2026-11-25', value: 77.1 },
        ],
        80,
        72,
      ),
    ).toBeNull();

    // Weight-loss goal achieved & exceeded (maintaining at/below 72 kg)
    expect(
      detectWeightPlateau(
        [
          { date: '2026-11-01', value: 72 },
          { date: '2026-11-12', value: 72.1 },
          { date: '2026-11-25', value: 72 },
        ],
        80,
        72,
      ),
    ).toBeNull();
    expect(
      detectWeightPlateau(
        [
          { date: '2026-11-01', value: 71.2 },
          { date: '2026-11-12', value: 71.1 },
          { date: '2026-11-25', value: 71.2 },
        ],
        80,
        72,
      ),
    ).toBeNull();

    // Weight-gain goal achieved & exceeded (maintaining at/above 68 kg)
    expect(
      detectWeightPlateau(
        [
          { date: '2026-11-01', value: 68 },
          { date: '2026-11-12', value: 67.9 },
          { date: '2026-11-25', value: 68 },
        ],
        60,
        68,
      ),
    ).toBeNull();
    expect(
      detectWeightPlateau(
        [
          { date: '2026-11-01', value: 69 },
          { date: '2026-11-12', value: 69.1 },
          { date: '2026-11-25', value: 69 },
        ],
        60,
        68,
      ),
    ).toBeNull();

    // Weight-gain goal not achieved with insufficient progress
    expect(
      detectWeightPlateau(
        [
          { date: '2026-11-01', value: 62 },
          { date: '2026-11-12', value: 62.1 },
          { date: '2026-11-25', value: 62.1 },
        ],
        60,
        68,
      ),
    ).toEqual({ status: 'plateau', deltaTowardGoalKg: 0.1, spanDays: 24 });

    // Maintenance goal (starting === goal)
    expect(
      detectWeightPlateau(
        [
          { date: '2026-11-01', value: 70 },
          { date: '2026-11-12', value: 70.1 },
          { date: '2026-11-25', value: 70 },
        ],
        70,
        70,
      ),
    ).toBeNull();
  });

  it('detects strength stagnation across 3+ exposures', () => {
    const stalled = detectStrengthStagnation([
      { date: '2026-11-01', sets: [{ exerciseId: 'e1', name: 'Bench', weightKg: 80, reps: 5 }] },
      { date: '2026-11-10', sets: [{ exerciseId: 'e1', name: 'Bench', weightKg: 80, reps: 5 }] },
      { date: '2026-11-20', sets: [{ exerciseId: 'e1', name: 'Bench', weightKg: 75, reps: 5 }] },
      { date: '2026-11-01', sets: [{ exerciseId: 'e2', name: 'Row', weightKg: 60, reps: 8 }] },
      { date: '2026-11-10', sets: [{ exerciseId: 'e2', name: 'Row', weightKg: 65, reps: 8 }] },
      { date: '2026-11-20', sets: [{ exerciseId: 'e2', name: 'Row', weightKg: 70, reps: 8 }] },
    ]);
    expect(stalled).toHaveLength(1);
    expect(stalled[0].name).toBe('Bench');
  });
});
