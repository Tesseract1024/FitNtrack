import { diffProgramShapes, ProgramShape, ShapeDay, ShapeExercise, toProgramShape } from './program-shape.util';

function ex(overrides: Partial<ShapeExercise> & { exerciseId: string; sortOrder: number }): ShapeExercise {
  return {
    exerciseName: overrides.exerciseId.toUpperCase(),
    supersetGroup: null,
    targetSets: 3,
    targetReps: '10',
    targetWeightKg: null,
    targetRpe: null,
    restSeconds: 90,
    tempo: null,
    notes: null,
    ...overrides,
  };
}

function day(dayNumber: number, exercises: ShapeExercise[], overrides: Partial<ShapeDay> = {}): ShapeDay {
  return {
    dayNumber,
    name: `Day ${dayNumber}`,
    notes: null,
    isRestDay: false,
    exercises,
    ...overrides,
  };
}

describe('toProgramShape', () => {
  it('sorts days and exercises, and converts Decimal targets to numbers', () => {
    const shape = toProgramShape([
      {
        dayNumber: 2,
        name: 'Lower',
        notes: null,
        isRestDay: false,
        exercises: [
          {
            exerciseId: 'b',
            sortOrder: 2,
            supersetGroup: null,
            targetSets: 3,
            targetReps: '8',
            targetWeightKg: { toNumber: () => 80 },
            targetRpe: { toNumber: () => 8.5 },
            restSeconds: 120,
            tempo: null,
            notes: null,
            exercise: { name: 'Deadlift' },
          },
          {
            exerciseId: 'a',
            sortOrder: 1,
            supersetGroup: null,
            targetSets: 4,
            targetReps: '5',
            targetWeightKg: null,
            targetRpe: null,
            restSeconds: null,
            tempo: null,
            notes: null,
            exercise: { name: 'Squat' },
          },
        ],
      },
      { dayNumber: 1, name: 'Upper', notes: null, isRestDay: false, exercises: [] },
    ]);

    expect(shape.map((d) => d.dayNumber)).toEqual([1, 2]);
    expect(shape[1].exercises.map((e) => e.exerciseName)).toEqual(['Squat', 'Deadlift']);
    expect(shape[1].exercises[1].targetWeightKg).toBe(80);
    expect(shape[1].exercises[1].targetRpe).toBe(8.5);
  });
});

describe('diffProgramShapes', () => {
  const base: ProgramShape = [
    day(1, [ex({ exerciseId: 'squat', sortOrder: 1 }), ex({ exerciseId: 'bench', sortOrder: 2 })]),
    day(2, [ex({ exerciseId: 'row', sortOrder: 1 })]),
  ];

  it('reports no changes for identical shapes', () => {
    const diff = diffProgramShapes(base, structuredClone(base));
    expect(diff.hasChanges).toBe(false);
    expect(diff.summary).toBe('No structural differences');
    expect(diff.changedDays).toHaveLength(0);
  });

  it('detects added and removed days', () => {
    const next: ProgramShape = [base[0], day(3, [ex({ exerciseId: 'ohp', sortOrder: 1 })])];
    const diff = diffProgramShapes(base, next);

    expect(diff.addedDays).toEqual([{ dayNumber: 3, name: 'Day 3', exerciseCount: 1 }]);
    expect(diff.removedDays).toEqual([{ dayNumber: 2, name: 'Day 2' }]);
    expect(diff.summary).toBe('1 day added, 1 day removed');
  });

  it('detects a target change on the same exercise', () => {
    const next = structuredClone(base);
    next[0].exercises[0].targetSets = 5;
    next[0].exercises[0].targetReps = '5';

    const diff = diffProgramShapes(base, next);
    expect(diff.hasChanges).toBe(true);
    expect(diff.changedDays).toHaveLength(1);
    expect(diff.changedDays[0].changedExercises[0].changes).toEqual([
      { field: 'sets', from: 3, to: 5 },
      { field: 'reps', from: '10', to: '5' },
    ]);
  });

  it('reports a swapped exercise as a replacement, not add + remove', () => {
    const next = structuredClone(base);
    next[0].exercises[1] = ex({ exerciseId: 'incline', sortOrder: 2, exerciseName: 'Incline bench' });

    const diff = diffProgramShapes(base, next);
    const d1 = diff.changedDays[0];
    expect(d1.replacedExercises).toEqual([{ sortOrder: 2, from: 'BENCH', to: 'Incline bench' }]);
    expect(d1.addedExercises).toHaveLength(0);
    expect(d1.removedExercises).toHaveLength(0);
  });

  it('detects appended and dropped exercises within a day', () => {
    const added = structuredClone(base);
    added[1].exercises.push(ex({ exerciseId: 'curl', sortOrder: 2 }));
    expect(diffProgramShapes(base, added).changedDays[0].addedExercises).toEqual([
      { sortOrder: 2, exerciseName: 'CURL' },
    ]);

    const dropped = structuredClone(base);
    dropped[0].exercises.pop();
    expect(diffProgramShapes(base, dropped).changedDays[0].removedExercises).toEqual([
      { sortOrder: 2, exerciseName: 'BENCH' },
    ]);
  });

  it('detects renames and rest-day flips', () => {
    const next = structuredClone(base);
    next[1].name = 'Recovery';
    next[1].isRestDay = true;
    next[1].exercises = [];

    const diff = diffProgramShapes(base, next);
    const changed = diff.changedDays.find((d) => d.dayNumber === 2)!;
    expect(changed.renamedFrom).toBe('Day 2');
    expect(changed.becameRestDay).toBe(true);
    expect(changed.removedExercises).toHaveLength(1);
  });

  it('ignores reordering noise by comparing positions, and counts only real changes', () => {
    const next = structuredClone(base);
    // same exercises, same positions, only a note added on slot 1
    next[0].exercises[0].notes = 'Pause at the bottom';
    const diff = diffProgramShapes(base, next);
    expect(diff.summary).toBe('1 day changed');
    expect(diff.changedDays[0].changedExercises[0].changes).toEqual([
      { field: 'notes', from: null, to: 'Pause at the bottom' },
    ]);
  });
});
