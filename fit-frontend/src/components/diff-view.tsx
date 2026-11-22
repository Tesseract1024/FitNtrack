import type { ProgramDiff } from '@/lib/types';

const FIELD: Record<string, string> = { targetSets: 'sets', targetReps: 'reps', targetWeightKg: 'weight', targetRpe: 'RPE', restSeconds: 'rest', tempo: 'tempo', notes: 'note', supersetGroup: 'superset group' };
const v = (x: string | number | null) => (x === null || x === '' ? 'none' : String(x));

/** What pushing a template would change in one client's plan, day by day. */
export function DiffView({ diff }: { diff: ProgramDiff }) {
  if (!diff.hasChanges) return <p className="muted">This plan already matches the template.</p>;
  return (
    <div className="space-y-5 text-[0.93rem]">
      <p className="font-semibold">{diff.summary}</p>
      {diff.addedDays.map((d) => <p key={`a${d.dayNumber}`} className="flex gap-2"><span className="plate plate-green mt-1 !h-4" />Adds day {d.dayNumber}, {d.name}, with {d.exerciseCount} {d.exerciseCount === 1 ? "exercise" : "exercises"}</p>)}
      {diff.removedDays.map((d) => <p key={`r${d.dayNumber}`} className="flex gap-2"><span className="plate plate-red mt-1 !h-4" />Removes day {d.dayNumber}, {d.name}</p>)}
      {diff.changedDays.map((d) => (
        <div key={d.dayNumber} className="border-l-2 border-rule-strong pl-4">
          <p className="font-semibold">Day {d.dayNumber}: {d.name}{d.renamedFrom ? <span className="faint font-normal"> (was {d.renamedFrom})</span> : null}</p>
          <ul className="muted mt-1 space-y-0.5">
            {d.becameRestDay ? <li>Becomes a rest day</li> : null}
            {d.becameTrainingDay ? <li>Becomes a training day</li> : null}
            {d.addedExercises.map((e) => <li key={`a${e.sortOrder}`} className="text-green">Adds {e.exerciseName}</li>)}
            {d.removedExercises.map((e) => <li key={`r${e.sortOrder}`} className="text-red">Removes {e.exerciseName}</li>)}
            {d.replacedExercises.map((e) => <li key={`s${e.sortOrder}`}>Swaps {e.from} for {e.to}</li>)}
            {d.changedExercises.map((e) => <li key={`c${e.sortOrder}`}>{e.exerciseName}: {e.changes.map((c) => `${FIELD[c.field] ?? c.field} ${v(c.from)} to ${v(c.to)}`).join(', ')}</li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}
