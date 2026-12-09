'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useToast } from './toast';
import { Chip, Empty, Field, LoadingRows, Sheet } from './ui';
import { apiPage, patch, post, put } from '@/lib/api';
import { titleCase } from '@/lib/format';
import type { Exercise, ProgramDetail } from '@/lib/types';

interface Row {
  key: string; exerciseId: string; name: string; muscle: string;
  targetSets: string; targetReps: string; targetWeightKg: string; targetRpe: string; restSeconds: string; tempo: string; notes: string; supersetGroup: string;
}
interface DayState { key: string; name: string; isRestDay: boolean; notes: string; rows: Row[] }
interface State { name: string; description: string; goal: string; durationWeeks: string; days: DayState[] }

let seq = 0;
const key = () => `k${++seq}`;

const emptyRow = (e: { id: string; name: string; muscleGroup: string }): Row => ({
  key: key(), exerciseId: e.id, name: e.name, muscle: e.muscleGroup, targetSets: '3', targetReps: '10', targetWeightKg: '', targetRpe: '', restSeconds: '', tempo: '', notes: '', supersetGroup: '',
});

function fromProgram(p: ProgramDetail | null): State {
  if (!p) return { name: '', description: '', goal: '', durationWeeks: '', days: [{ key: key(), name: 'Day 1', isRestDay: false, notes: '', rows: [] }] };
  return {
    name: p.name, description: p.description ?? '', goal: p.goal ?? '', durationWeeks: p.durationWeeks?.toString() ?? '',
    days: p.days.map((d) => ({
      key: key(), name: d.name, isRestDay: d.isRestDay, notes: d.notes ?? '',
      rows: d.exercises.map((e) => ({
        key: key(), exerciseId: e.exerciseId, name: e.exercise.name, muscle: e.exercise.muscleGroup, targetSets: String(e.targetSets), targetReps: e.targetReps,
        targetWeightKg: e.targetWeightKg?.toString() ?? '', targetRpe: e.targetRpe?.toString() ?? '', restSeconds: e.restSeconds?.toString() ?? '', tempo: e.tempo ?? '', notes: e.notes ?? '', supersetGroup: e.supersetGroup ?? '',
      })),
    })),
  };
}

const move = <T,>(arr: T[], i: number, d: -1 | 1): T[] => {
  const j = i + d;
  if (j < 0 || j >= arr.length) return arr;
  const c = [...arr];
  [c[i], c[j]] = [c[j], c[i]];
  return c;
};

function Picker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (e: Exercise) => void }) {
  const [s, setS] = useState('');
  const [d, setD] = useState('');
  useEffect(() => { const t = setTimeout(() => setD(s), 200); return () => clearTimeout(t); }, [s]);
  useEffect(() => { if (open) { setS(''); setD(''); } }, [open]);
  const q = useQuery({ queryKey: ['exercise-picker', d], queryFn: () => apiPage<Exercise>('admin/exercises', { search: d, pageSize: 40 }), enabled: open });
  return (
    <Sheet open={open} onClose={onClose} title="Add an exercise">
      <input className="input mb-3" autoFocus type="search" placeholder="Search your library" value={s} onChange={(e) => setS(e.target.value)} aria-label="Search exercises" />
      {q.isLoading ? <LoadingRows rows={4} /> : q.data && q.data.items.length === 0 ? (
        <Empty title={d ? 'Nothing matches' : 'Your exercise library is empty'}>Add exercises on the Exercises page first, then come back.</Empty>
      ) : (
        <ul className="-mx-2 max-h-[22rem] overflow-y-auto">
          {q.data?.items.map((e) => (
            <li key={e.id}>
              <button className="flex w-full items-center justify-between gap-3 rounded-[var(--radius-control)] px-2 py-2 text-left hover:bg-blue-tint" onClick={() => { onPick(e); onClose(); }}>
                <span className="font-semibold">{e.name}</span><span className="faint text-sm">{titleCase(e.muscleGroup)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

const num = (s: string) => (s.trim() === '' ? undefined : Number(s));

const NEW_PROGRAM_DRAFT_KEY = 'fitntrack:program-draft:new';

function hasDraftContent(s: State): boolean {
  if (s.name.trim() || s.goal.trim() || s.description.trim() || s.durationWeeks.trim()) return true;
  if (s.days.length !== 1) return true;
  const d = s.days[0];
  return d.name.trim() !== 'Day 1' || d.isRestDay || d.notes.trim() !== '' || d.rows.length > 0;
}

function readNewProgramDraft(): State | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(NEW_PROGRAM_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<State>;
    if (!parsed || !Array.isArray(parsed.days) || parsed.days.length === 0) return null;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      description: typeof parsed.description === 'string' ? parsed.description : '',
      goal: typeof parsed.goal === 'string' ? parsed.goal : '',
      durationWeeks: typeof parsed.durationWeeks === 'string' ? parsed.durationWeeks : '',
      days: parsed.days.map((d, idx) => ({
        key: key(),
        name: typeof d?.name === 'string' ? d.name : `Day ${idx + 1}`,
        isRestDay: Boolean(d?.isRestDay),
        notes: typeof d?.notes === 'string' ? d.notes : '',
        rows: Array.isArray(d?.rows)
          ? d.rows.map((r) => ({
              key: key(),
              exerciseId: typeof r?.exerciseId === 'string' ? r.exerciseId : '',
              name: typeof r?.name === 'string' ? r.name : 'Exercise',
              muscle: typeof r?.muscle === 'string' ? r.muscle : '',
              targetSets: typeof r?.targetSets === 'string' ? r.targetSets : '3',
              targetReps: typeof r?.targetReps === 'string' ? r.targetReps : '10',
              targetWeightKg: typeof r?.targetWeightKg === 'string' ? r.targetWeightKg : '',
              targetRpe: typeof r?.targetRpe === 'string' ? r.targetRpe : '',
              restSeconds: typeof r?.restSeconds === 'string' ? r.restSeconds : '',
              tempo: typeof r?.tempo === 'string' ? r.tempo : '',
              notes: typeof r?.notes === 'string' ? r.notes : '',
              supersetGroup: typeof r?.supersetGroup === 'string' ? r.supersetGroup : '',
            })).filter((r) => r.exerciseId)
          : [],
      })),
    };
  } catch {
    return null;
  }
}

export function ProgramEditor({ program, clientName }: { program: ProgramDetail | null; clientName?: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const initial = useMemo(() => fromProgram(program), [program]);
  const [st, setSt] = useState<State>(initial);
  const [dirty, setDirty] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [hydratedDraft, setHydratedDraft] = useState(false);
  const [pickFor, setPickFor] = useState<number | null>(null);

  // Reset to server state after a save or when another program loads; for a new
  // program, restore any locally saved draft so accidental navigation or refresh
  // never loses work.
  useEffect(() => {
    if (!program) {
      const draft = readNewProgramDraft();
      if (draft && hasDraftContent(draft)) {
        setSt(draft);
        setDirty(true);
        setDraftRestored(true);
      } else {
        setSt(initial);
        setDirty(false);
        setDraftRestored(false);
      }
      setHydratedDraft(true);
      return;
    }
    setSt(initial);
    setDirty(false);
    setDraftRestored(false);
    setHydratedDraft(false);
  }, [initial, program]);

  useEffect(() => {
    if (program || !hydratedDraft) return;
    try {
      if (hasDraftContent(st)) {
        window.localStorage.setItem(NEW_PROGRAM_DRAFT_KEY, JSON.stringify(st));
      } else {
        window.localStorage.removeItem(NEW_PROGRAM_DRAFT_KEY);
      }
    } catch {
      // Ignore storage quota or private browsing errors.
    }
  }, [program, hydratedDraft, st]);

  const edit = (fn: (s: State) => State) => { setSt(fn); setDirty(true); };
  const setDay = (i: number, fn: (d: DayState) => DayState) => edit((s) => ({ ...s, days: s.days.map((d, x) => (x === i ? fn(d) : d)) }));

  useEffect(() => {
    if (!dirty || !program) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty, program]);

  const problems = useMemo(() => {
    const p: string[] = [];
    if (!st.name.trim()) p.push('Give the program a name.');
    if (st.days.length === 0) p.push('Add at least one day.');
    st.days.forEach((d, i) => {
      if (!d.name.trim()) p.push(`Day ${i + 1} needs a name.`);
      if (!d.isRestDay) d.rows.forEach((r) => { if (!r.targetReps.trim() || !(Number(r.targetSets) >= 1)) p.push(`${r.name} on day ${i + 1} needs sets and reps.`); });
    });
    return p;
  }, [st]);

  const payloadDays = () => st.days.map((d, i) => ({
    dayNumber: i + 1, name: d.name.trim(), isRestDay: d.isRestDay, ...(d.notes.trim() ? { notes: d.notes.trim() } : {}),
    exercises: d.isRestDay ? [] : d.rows.map((r) => ({
      exerciseId: r.exerciseId, targetSets: Number(r.targetSets), targetReps: r.targetReps.trim(),
      ...(num(r.targetWeightKg) !== undefined ? { targetWeightKg: num(r.targetWeightKg) } : {}),
      ...(num(r.targetRpe) !== undefined ? { targetRpe: num(r.targetRpe) } : {}),
      ...(num(r.restSeconds) !== undefined ? { restSeconds: num(r.restSeconds) } : {}),
      ...(r.tempo.trim() ? { tempo: r.tempo.trim() } : {}), ...(r.notes.trim() ? { notes: r.notes.trim() } : {}), ...(r.supersetGroup.trim() ? { supersetGroup: r.supersetGroup.trim() } : {}),
    })),
  }));

  const save = useMutation({
    mutationFn: async () => {
      const meta = { name: st.name.trim(), description: st.description.trim() || undefined, goal: st.goal.trim() || undefined, durationWeeks: num(st.durationWeeks) };
      if (!program) return post<ProgramDetail>('admin/programs', { ...meta, days: payloadDays() });
      const metaChanged = meta.name !== program.name || (meta.description ?? '') !== (program.description ?? '') || (meta.goal ?? '') !== (program.goal ?? '') || (meta.durationWeeks ?? null) !== (program.durationWeeks ?? null);
      if (metaChanged) await patch(`admin/programs/${program.id}`, { name: meta.name, description: st.description.trim(), goal: st.goal.trim(), ...(meta.durationWeeks !== undefined ? { durationWeeks: meta.durationWeeks } : {}) });
      return put<ProgramDetail>(`admin/programs/${program.id}/days`, { days: payloadDays() });
    },
    onSuccess: (p) => {
      setDirty(false);
      setDraftRestored(false);
      if (!program && typeof window !== 'undefined') {
        try { window.localStorage.removeItem(NEW_PROGRAM_DRAFT_KEY); } catch {}
      }
      for (const k of ['programs', 'program', 'usage', 'client-program']) qc.invalidateQueries({ queryKey: [k] });
      if (!program) { toast.ok('Program created'); router.replace(`/programs/${p.id}`); }
      else toast.ok(program.kind === 'TEMPLATE' ? `Saved as version ${p.version}. Clients keep their current copy until you push.` : 'Plan saved');
    },
    onError: toast.error,
  });

  const isTemplate = !program || program.kind === 'TEMPLATE';

  return (
    <div className="pb-24">
      <div className="mb-8 grid gap-4 md:grid-cols-[1fr_1fr_8rem]">
        <Field label="Program name"><input className="input" value={st.name} onChange={(e) => edit((s) => ({ ...s, name: e.target.value }))} placeholder="Push, pull, legs" maxLength={120} /></Field>
        <Field label="Goal" hint="Optional"><input className="input" value={st.goal} onChange={(e) => edit((s) => ({ ...s, goal: e.target.value }))} maxLength={120} /></Field>
        <Field label="Weeks" hint="Optional"><input className="input" inputMode="numeric" value={st.durationWeeks} onChange={(e) => edit((s) => ({ ...s, durationWeeks: e.target.value.replace(/\D/g, '') }))} /></Field>
        <Field label="Description" className="md:col-span-3"><textarea className="input !min-h-[3.4rem]" value={st.description} onChange={(e) => edit((s) => ({ ...s, description: e.target.value }))} maxLength={2000} /></Field>
      </div>

      <div className="space-y-5">
        {st.days.map((d, i) => (
          <section key={d.key} className="panel overflow-hidden" aria-label={`Day ${i + 1}`}>
            <div className="flex flex-wrap items-center gap-3 border-b border-rule bg-[#fafaf8] px-4 py-3">
              <span className="text-lg font-bold" style={{ fontStretch: '78%' }}>Day {i + 1}</span>
              <input className="input !min-h-[2rem] max-w-[17rem] flex-1 !py-1" aria-label={`Name of day ${i + 1}`} value={d.name} onChange={(e) => setDay(i, (x) => ({ ...x, name: e.target.value }))} placeholder="Upper body" />
              <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={d.isRestDay} onChange={(e) => setDay(i, (x) => ({ ...x, isRestDay: e.target.checked }))} /> Rest day</label>
              <span className="ml-auto flex gap-1">
                <button className="btn btn-quiet btn-sm" disabled={i === 0} onClick={() => edit((s) => ({ ...s, days: move(s.days, i, -1) }))} aria-label={`Move day ${i + 1} up`}>Up</button>
                <button className="btn btn-quiet btn-sm" disabled={i === st.days.length - 1} onClick={() => edit((s) => ({ ...s, days: move(s.days, i, 1) }))} aria-label={`Move day ${i + 1} down`}>Down</button>
                <button className="btn btn-quiet btn-sm !text-red" disabled={st.days.length === 1} onClick={() => edit((s) => ({ ...s, days: s.days.filter((_, x) => x !== i) }))}>Remove day</button>
              </span>
            </div>
            {d.isRestDay ? <p className="muted px-4 py-5 text-sm">A rest day. Clients see it in their schedule with nothing to log.</p> : (
              <>
                {d.rows.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="ledger min-w-[44rem]">
                      <thead><tr><th>Exercise</th><th className="w-16">Sets</th><th className="w-24">Reps</th><th className="w-20">Kg</th><th className="w-16">RPE</th><th className="w-20">Rest (s)</th><th className="w-20">Tempo</th><th className="w-16">Group</th><th /></tr></thead>
                      <tbody>
                        {d.rows.map((r, ri) => {
                          const setRow = (k: keyof Row) => (e: { target: { value: string } }) => setDay(i, (x) => ({ ...x, rows: x.rows.map((y, z) => (z === ri ? { ...y, [k]: e.target.value } : y)) }));
                          const cell = 'input !min-h-[2rem] !px-2 !py-1';
                          return (
                            <tr key={r.key}>
                              <td><span className="font-semibold">{r.name}</span><input className={`${cell} mt-1 text-[0.82rem]`} placeholder="Note for the client" aria-label={`Note for ${r.name}`} value={r.notes} onChange={setRow('notes')} /></td>
                              <td><input className={cell} inputMode="numeric" aria-label={`Sets for ${r.name}`} value={r.targetSets} onChange={setRow('targetSets')} /></td>
                              <td><input className={cell} aria-label={`Reps for ${r.name}`} value={r.targetReps} onChange={setRow('targetReps')} placeholder="8-12" /></td>
                              <td><input className={cell} inputMode="decimal" aria-label={`Weight for ${r.name}`} value={r.targetWeightKg} onChange={setRow('targetWeightKg')} /></td>
                              <td><input className={cell} inputMode="decimal" aria-label={`RPE for ${r.name}`} value={r.targetRpe} onChange={setRow('targetRpe')} /></td>
                              <td><input className={cell} inputMode="numeric" aria-label={`Rest for ${r.name}`} value={r.restSeconds} onChange={setRow('restSeconds')} /></td>
                              <td><input className={cell} aria-label={`Tempo for ${r.name}`} value={r.tempo} onChange={setRow('tempo')} placeholder="3-1-1" /></td>
                              <td><input className={cell} aria-label={`Superset group for ${r.name}`} value={r.supersetGroup} onChange={setRow('supersetGroup')} placeholder="A" maxLength={10} /></td>
                              <td className="whitespace-nowrap text-right">
                                <button className="btn btn-text" disabled={ri === 0} onClick={() => setDay(i, (x) => ({ ...x, rows: move(x.rows, ri, -1) }))} aria-label={`Move ${r.name} up`}>Up</button>
                                <button className="btn btn-text" disabled={ri === d.rows.length - 1} onClick={() => setDay(i, (x) => ({ ...x, rows: move(x.rows, ri, 1) }))} aria-label={`Move ${r.name} down`}>Down</button>
                                <button className="btn btn-text !text-red" onClick={() => setDay(i, (x) => ({ ...x, rows: x.rows.filter((_, z) => z !== ri) }))} aria-label={`Remove ${r.name}`}>Remove</button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="muted px-4 pt-4 text-sm">No exercises on this day yet.</p>}
                <div className="px-4 py-3"><button className="btn btn-quiet btn-sm" onClick={() => setPickFor(i)}>Add an exercise</button></div>
              </>
            )}
          </section>
        ))}
        <button className="btn btn-quiet" onClick={() => edit((s) => ({ ...s, days: [...s.days, { key: key(), name: `Day ${s.days.length + 1}`, isRestDay: false, notes: '', rows: [] }] }))}>Add a day</button>
      </div>

      <div className="fixed inset-x-0 bottom-[calc(3.4rem+var(--safe-area-bottom))] z-30 border-t border-rule bg-paper/95 px-4 py-2.5 backdrop-blur lg:bottom-0 lg:left-[15.75rem] lg:px-5 lg:py-3">
        <div className="mx-auto flex max-w-[72rem] flex-wrap items-center justify-between gap-3 lg:px-7">
          <p className="text-sm">
            {problems.length ? (
              <span className="inline-flex flex-wrap items-center gap-2">
                <span className="text-red">{problems[0]}{problems.length > 1 ? ` and ${problems.length - 1} more` : ''}</span>
                {!program && (dirty || draftRestored) ? <Chip tone="yellow">Draft saved locally</Chip> : null}
              </span>
            ) : dirty ? (
              <span className="inline-flex flex-wrap items-center gap-2">
                <Chip tone="yellow">{!program ? 'Draft saved locally' : 'Unsaved changes'}</Chip>
                <span className="muted">{!program ? 'This creates a new template in your library.' : isTemplate ? 'Saving creates a new version. Clients keep their current copy until you push it.' : `Only ${clientName ?? 'this client'} is affected.`}</span>
              </span>
            ) : <span className="faint">All changes saved</span>}
          </p>
          <div className="flex gap-2">
            {!program && (dirty || draftRestored) ? (
              <button
                className="btn btn-quiet"
                onClick={() => {
                  try { window.localStorage.removeItem(NEW_PROGRAM_DRAFT_KEY); } catch {}
                  setSt(fromProgram(null));
                  setDirty(false);
                  setDraftRestored(false);
                }}
              >
                Discard draft
              </button>
            ) : null}
            {dirty && program ? <button className="btn btn-quiet" onClick={() => { setSt(initial); setDirty(false); }}>Discard changes</button> : null}
            <button className="btn btn-primary" disabled={problems.length > 0 || (!!program && !dirty) || save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : program ? 'Save changes' : 'Create program'}</button>
          </div>
        </div>
      </div>
      <Picker open={pickFor !== null} onClose={() => setPickFor(null)} onPick={(e) => pickFor !== null && setDay(pickFor, (d) => ({ ...d, rows: [...d.rows, emptyRow(e)] }))} />
    </div>
  );
}
