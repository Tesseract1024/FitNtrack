export interface NumberedSet {
  setNumber: number;
}

export interface SerializableDraftSet extends NumberedSet {
  weightKg: string;
  reps: string;
  rpe: string;
  durationSec: string;
  distanceM: string;
  notes: string;
  isWarmup: boolean;
  completed: boolean;
}

/**
 * Serializes a draft set for PUT /me/sessions/:id/sets, sending explicit `null`
 * for cleared optional fields so Prisma clears previously saved values.
 */
export function serializeDraftSet(exerciseId: string, s: SerializableDraftSet) {
  return {
    exerciseId,
    setNumber: s.setNumber,
    weightKg: s.weightKg.trim() !== '' ? Number(s.weightKg) : null,
    reps: s.reps.trim() !== '' ? Math.round(Number(s.reps)) : null,
    rpe: s.rpe.trim() !== '' ? Number(s.rpe) : null,
    durationSec: s.durationSec.trim() !== '' ? Math.round(Number(s.durationSec)) : null,
    distanceM: s.distanceM.trim() !== '' ? Math.round(Number(s.distanceM)) : null,
    notes: s.notes.trim() !== '' ? s.notes.trim() : null,
    isWarmup: s.isWarmup,
    completed: s.completed,
  };
}

/**
 * Removes the set at `removeIdx` and renumbers the remaining sets sequentially (1..N).
 */
export function renumberSetsAfterRemove<T extends NumberedSet>(sets: T[], removeIdx: number): T[] {
  if (sets.length <= 1 || removeIdx < 0 || removeIdx >= sets.length) return sets;
  return sets
    .filter((_, i) => i !== removeIdx)
    .map((row, i) => ({ ...row, setNumber: i + 1 }));
}

/**
 * Returns persisted setNumbers for `exerciseId` that no longer exist in `currentSets`
 * (for example, the old highest setNumber after removing and renumbering a middle set).
 */
export function staleSetNumbersToDelete(
  persistedSets: { exerciseId: string; setNumber: number }[],
  exerciseId: string,
  currentSets: NumberedSet[],
): number[] {
  const activeNumbers = new Set(currentSets.map((s) => s.setNumber));
  return [...new Set(
    persistedSets
      .filter((s) => s.exerciseId === exerciseId && !activeNumbers.has(s.setNumber))
      .map((s) => s.setNumber),
  )].sort((a, b) => b - a);
}
