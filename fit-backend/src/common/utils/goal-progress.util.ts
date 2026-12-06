/**
 * Shared weight-goal calculation used across client progress, coach client
 * overview, and coach tracker endpoints so every view agrees on numbers.
 */
export interface WeightProgress {
  totalChangeKg: number | null;
  remainingKg: number | null;
  goalProgressPct: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;

export function computeWeightProgress(input: {
  startingKg: number | null;
  currentKg: number | null;
  goalKg: number | null;
}): WeightProgress {
  const { startingKg, currentKg, goalKg } = input;
  const totalChangeKg =
    startingKg !== null && currentKg !== null ? round2(currentKg - startingKg) : null;
  const remainingKg =
    currentKg !== null && goalKg !== null ? round1(Math.abs(currentKg - goalKg)) : null;

  let goalProgressPct: number | null = null;
  if (startingKg !== null && goalKg !== null && currentKg !== null && startingKg !== goalKg) {
    goalProgressPct = Math.max(
      0,
      Math.min(100, Math.round(((startingKg - currentKg) / (startingKg - goalKg)) * 100)),
    );
  }

  return { totalChangeKg, remainingKg, goalProgressPct };
}
