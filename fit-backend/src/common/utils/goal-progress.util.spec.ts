import { computeWeightProgress } from './goal-progress.util';

describe('computeWeightProgress', () => {
  it('computes progress for weight loss', () => {
    expect(computeWeightProgress({ startingKg: 80, currentKg: 76, goalKg: 72 })).toEqual({
      totalChangeKg: -4,
      remainingKg: 4,
      goalProgressPct: 50,
    });
  });

  it('computes progress for weight gain', () => {
    expect(computeWeightProgress({ startingKg: 60, currentKg: 63, goalKg: 66 })).toEqual({
      totalChangeKg: 3,
      remainingKg: 3,
      goalProgressPct: 50,
    });
  });

  it('clamps progress between 0 and 100 on regression or overshoot', () => {
    expect(computeWeightProgress({ startingKg: 80, currentKg: 82, goalKg: 70 })).toEqual({
      totalChangeKg: 2,
      remainingKg: 12,
      goalProgressPct: 0,
    });
    expect(computeWeightProgress({ startingKg: 80, currentKg: 68, goalKg: 70 })).toEqual({
      totalChangeKg: -12,
      remainingKg: 2,
      goalProgressPct: 100,
    });
  });

  it('returns null goalProgressPct when starting equals goal or values are missing', () => {
    expect(computeWeightProgress({ startingKg: 75, currentKg: 75, goalKg: 75 })).toEqual({
      totalChangeKg: 0,
      remainingKg: 0,
      goalProgressPct: null,
    });
    expect(computeWeightProgress({ startingKg: null, currentKg: 75, goalKg: 70 })).toEqual({
      totalChangeKg: null,
      remainingKg: 5,
      goalProgressPct: null,
    });
  });
});
