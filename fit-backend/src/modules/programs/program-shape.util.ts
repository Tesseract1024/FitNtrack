/**
 * Structural comparison of two programs.
 *
 * Used to show the coach exactly what pushing a template would change in a
 * client's plan, and to tell whether a plan has actually drifted from its
 * template (a version bump alone does not prove the content differs — a coach
 * may have renamed a day and renamed it back).
 *
 * Pure functions only: no Prisma, no I/O, fully unit-tested.
 */

export interface ShapeExercise {
  exerciseId: string;
  exerciseName: string;
  sortOrder: number;
  supersetGroup: string | null;
  targetSets: number;
  targetReps: string;
  targetWeightKg: number | null;
  targetRpe: number | null;
  restSeconds: number | null;
  tempo: string | null;
  notes: string | null;
}

export interface ShapeDay {
  dayNumber: number;
  name: string;
  notes: string | null;
  isRestDay: boolean;
  exercises: ShapeExercise[];
}

export type ProgramShape = ShapeDay[];

export interface FieldChange {
  field: string;
  from: string | number | null;
  to: string | number | null;
}

export interface ExerciseChange {
  sortOrder: number;
  exerciseName: string;
  changes: FieldChange[];
}

export interface DayDiff {
  dayNumber: number;
  name: string;
  renamedFrom?: string;
  becameRestDay?: boolean;
  becameTrainingDay?: boolean;
  addedExercises: { sortOrder: number; exerciseName: string }[];
  removedExercises: { sortOrder: number; exerciseName: string }[];
  /** Same position, different exercise */
  replacedExercises: { sortOrder: number; from: string; to: string }[];
  /** Same position, same exercise, different targets */
  changedExercises: ExerciseChange[];
}

export interface ProgramDiff {
  hasChanges: boolean;
  summary: string;
  addedDays: { dayNumber: number; name: string; exerciseCount: number }[];
  removedDays: { dayNumber: number; name: string }[];
  changedDays: DayDiff[];
}

/** Shape of what `programInclude` returns, reduced to what the diff needs. */
interface RawProgramDay {
  dayNumber: number;
  name: string;
  notes: string | null;
  isRestDay: boolean;
  exercises: {
    exerciseId: string;
    sortOrder: number;
    supersetGroup: string | null;
    targetSets: number;
    targetReps: string;
    targetWeightKg: unknown;
    targetRpe: unknown;
    restSeconds: number | null;
    tempo: string | null;
    notes: string | null;
    exercise: { name: string };
  }[];
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return value;
  // Prisma.Decimal
  if (typeof value === 'object' && 'toNumber' in value) {
    return (value as { toNumber(): number }).toNumber();
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? null : parsed;
}

/** Normalises a loaded program's days into a comparable shape. */
export function toProgramShape(days: RawProgramDay[]): ProgramShape {
  return [...days]
    .sort((a, b) => a.dayNumber - b.dayNumber)
    .map((d) => ({
      dayNumber: d.dayNumber,
      name: d.name,
      notes: d.notes ?? null,
      isRestDay: d.isRestDay,
      exercises: [...d.exercises]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((e) => ({
          exerciseId: e.exerciseId,
          exerciseName: e.exercise.name,
          sortOrder: e.sortOrder,
          supersetGroup: e.supersetGroup ?? null,
          targetSets: e.targetSets,
          targetReps: e.targetReps,
          targetWeightKg: toNumberOrNull(e.targetWeightKg),
          targetRpe: toNumberOrNull(e.targetRpe),
          restSeconds: e.restSeconds ?? null,
          tempo: e.tempo ?? null,
          notes: e.notes ?? null,
        })),
    }));
}

const COMPARED_FIELDS: { key: keyof ShapeExercise; label: string }[] = [
  { key: 'targetSets', label: 'sets' },
  { key: 'targetReps', label: 'reps' },
  { key: 'targetWeightKg', label: 'weight (kg)' },
  { key: 'targetRpe', label: 'RPE' },
  { key: 'restSeconds', label: 'rest (s)' },
  { key: 'tempo', label: 'tempo' },
  { key: 'supersetGroup', label: 'superset' },
  { key: 'notes', label: 'notes' },
];

function diffExercise(from: ShapeExercise, to: ShapeExercise): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const { key, label } of COMPARED_FIELDS) {
    const a = from[key] as string | number | null;
    const b = to[key] as string | number | null;
    if (a !== b) changes.push({ field: label, from: a, to: b });
  }
  return changes;
}

function diffDay(from: ShapeDay, to: ShapeDay): DayDiff | null {
  const diff: DayDiff = {
    dayNumber: to.dayNumber,
    name: to.name,
    addedExercises: [],
    removedExercises: [],
    replacedExercises: [],
    changedExercises: [],
  };

  if (from.name !== to.name) diff.renamedFrom = from.name;
  if (!from.isRestDay && to.isRestDay) diff.becameRestDay = true;
  if (from.isRestDay && !to.isRestDay) diff.becameTrainingDay = true;

  // Exercises are compared by position: a program day is an ordered list, and
  // "slot 3 changed from Bench to Incline Bench" is how a coach reads it.
  const maxSlots = Math.max(from.exercises.length, to.exercises.length);
  for (let i = 0; i < maxSlots; i++) {
    const a = from.exercises[i];
    const b = to.exercises[i];
    if (!a && b) {
      diff.addedExercises.push({ sortOrder: b.sortOrder, exerciseName: b.exerciseName });
    } else if (a && !b) {
      diff.removedExercises.push({ sortOrder: a.sortOrder, exerciseName: a.exerciseName });
    } else if (a && b) {
      if (a.exerciseId !== b.exerciseId) {
        diff.replacedExercises.push({
          sortOrder: b.sortOrder,
          from: a.exerciseName,
          to: b.exerciseName,
        });
      } else {
        const changes = diffExercise(a, b);
        if (changes.length > 0) {
          diff.changedExercises.push({
            sortOrder: b.sortOrder,
            exerciseName: b.exerciseName,
            changes,
          });
        }
      }
    }
  }

  const touched =
    diff.renamedFrom !== undefined ||
    diff.becameRestDay === true ||
    diff.becameTrainingDay === true ||
    diff.addedExercises.length > 0 ||
    diff.removedExercises.length > 0 ||
    diff.replacedExercises.length > 0 ||
    diff.changedExercises.length > 0;

  return touched ? diff : null;
}

function plural(n: number, singular: string, pluralForm = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

/** `from` is the current state, `to` is the proposed state. */
export function diffProgramShapes(from: ProgramShape, to: ProgramShape): ProgramDiff {
  const fromByNumber = new Map(from.map((d) => [d.dayNumber, d]));
  const toByNumber = new Map(to.map((d) => [d.dayNumber, d]));

  const addedDays = to
    .filter((d) => !fromByNumber.has(d.dayNumber))
    .map((d) => ({ dayNumber: d.dayNumber, name: d.name, exerciseCount: d.exercises.length }));

  const removedDays = from
    .filter((d) => !toByNumber.has(d.dayNumber))
    .map((d) => ({ dayNumber: d.dayNumber, name: d.name }));

  const changedDays: DayDiff[] = [];
  for (const toDay of to) {
    const fromDay = fromByNumber.get(toDay.dayNumber);
    if (!fromDay) continue;
    const dayDiff = diffDay(fromDay, toDay);
    if (dayDiff) changedDays.push(dayDiff);
  }

  const hasChanges = addedDays.length + removedDays.length + changedDays.length > 0;

  const parts: string[] = [];
  if (addedDays.length) parts.push(`${plural(addedDays.length, 'day')} added`);
  if (removedDays.length) parts.push(`${plural(removedDays.length, 'day')} removed`);
  if (changedDays.length) parts.push(`${plural(changedDays.length, 'day')} changed`);

  return {
    hasChanges,
    summary: hasChanges ? parts.join(', ') : 'No structural differences',
    addedDays,
    removedDays,
    changedDays,
  };
}
