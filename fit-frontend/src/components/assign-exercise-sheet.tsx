'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useToast } from './toast';
import { Avatar, ErrorNote, Field, LoadingRows, Sheet } from './ui';
import { apiPage, get, put } from '@/lib/api';
import { WEEKDAYS } from '@/lib/format';
import type { Client, DayExercise, Exercise, ProgramDay } from '@/lib/types';

interface ClientPlan {
  id: string;
  trainingWeekdays: number[];
  program: { id: string; name: string; days: ProgramDay[] };
}

const n = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === '') return undefined;
  const x = Number(v);
  return Number.isFinite(x) ? x : undefined;
};

/** The plan's days in the shape PUT /admin/programs/:id/days expects. */
function toPayload(days: ProgramDay[]) {
  return days.map((d) => ({
    dayNumber: d.dayNumber,
    name: d.name,
    ...(d.notes ? { notes: d.notes } : {}),
    isRestDay: d.isRestDay,
    exercises: d.exercises.map((e: DayExercise) => ({
      exerciseId: e.exerciseId,
      targetSets: Number(e.targetSets),
      targetReps: String(e.targetReps),
      ...(e.supersetGroup ? { supersetGroup: e.supersetGroup } : {}),
      ...(n(e.targetWeightKg) !== undefined ? { targetWeightKg: n(e.targetWeightKg) } : {}),
      ...(n(e.targetRpe) !== undefined ? { targetRpe: n(e.targetRpe) } : {}),
      ...(n(e.restSeconds) !== undefined ? { restSeconds: n(e.restSeconds) } : {}),
      ...(e.tempo ? { tempo: e.tempo } : {}),
      ...(e.notes ? { notes: e.notes } : {}),
    })),
  }));
}

/**
 * Adds one library exercise to a day of a client's current plan. Only that
 * client's copy changes; templates and other clients are untouched.
 */
export function AssignExerciseSheet({ exercise, onClose }: { exercise: Exercise | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const open = !!exercise;
  const [search, setSearch] = useState('');
  const [clientId, setClientId] = useState('');
  const [dayNumber, setDayNumber] = useState<number | null>(null);
  const [sets, setSets] = useState('3');
  const [reps, setReps] = useState('10');
  const [rest, setRest] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    setSearch(''); setClientId(''); setDayNumber(null); setSets('3'); setReps('10'); setRest(''); setNotes('');
  }, [open, exercise?.id]);

  const clients = useQuery({ queryKey: ['clients-active'], queryFn: () => apiPage<Client>('admin/clients', { status: 'ACTIVE', pageSize: 100 }), enabled: open });
  const plan = useQuery({
    queryKey: ['client-program', clientId],
    queryFn: () => get<ClientPlan | null>(`admin/clients/${clientId}/program`),
    enabled: open && !!clientId,
  });

  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (clients.data?.items ?? []).filter((c) => !s || c.fullName.toLowerCase().includes(s) || (c.username ?? '').toLowerCase().includes(s));
  }, [clients.data, search]);
  const client = clients.data?.items.find((c) => c.id === clientId);
  const days = plan.data?.program.days ?? [];
  const day = days.find((d) => d.dayNumber === dayNumber);
  const already = !!day && !!exercise && day.exercises.some((e) => e.exerciseId === exercise.id);

  useEffect(() => {
    // Pick the first training day by default once the plan loads.
    if (plan.data && dayNumber === null) setDayNumber(plan.data.program.days.find((d) => !d.isRestDay)?.dayNumber ?? plan.data.program.days[0]?.dayNumber ?? null);
  }, [plan.data, dayNumber]);

  const save = useMutation({
    mutationFn: async () => {
      const p = plan.data!;
      const payload = toPayload(p.program.days).map((d) =>
        d.dayNumber !== dayNumber
          ? d
          : {
              ...d,
              isRestDay: false,
              exercises: [
                ...d.exercises,
                {
                  exerciseId: exercise!.id,
                  targetSets: Number(sets),
                  targetReps: reps.trim(),
                  ...(n(rest) !== undefined ? { restSeconds: n(rest) } : {}),
                  ...(notes.trim() ? { notes: notes.trim() } : {}),
                },
              ],
            },
      );
      return put(`admin/programs/${p.program.id}/days`, { days: payload });
    },
    onSuccess: () => {
      toast.ok(`${exercise!.name} added to ${client?.fullName.split(' ')[0] ?? 'the client'}'s ${day?.name ?? 'plan'}`);
      for (const k of ['client-program', 'client-overview', 'usage', 'program']) qc.invalidateQueries({ queryKey: [k] });
      onClose();
    },
    onError: toast.error,
  });

  const setsOk = Number(sets) >= 1 && Number(sets) <= 50 && Number.isInteger(Number(sets));
  const ready = !!plan.data && dayNumber !== null && setsOk && reps.trim().length > 0 && (rest === '' || (n(rest) ?? -1) >= 0);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      wide
      title={exercise ? `Add ${exercise.name} to a client` : 'Add to a client'}
      footer={<>
        <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!ready || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? 'Adding…' : 'Add to plan'}
        </button>
      </>}
    >
      <div className="grid gap-6 md:grid-cols-[17rem_1fr]">
        <div>
          <p className="label mb-1">1. Client</p>
          <input className="input mb-2" type="search" placeholder="Search clients" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search clients" />
          <div className="max-h-[22rem] overflow-y-auto rounded-[var(--radius-control)] border border-rule">
            {clients.isLoading ? <LoadingRows rows={4} /> : clients.isError ? <div className="p-3"><ErrorNote error={clients.error} /></div> : list.length === 0 ? (
              <p className="faint p-4 text-center text-sm">No active clients match.</p>
            ) : list.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => { setClientId(c.id); setDayNumber(null); }}
                aria-pressed={c.id === clientId}
                className={`flex w-full items-center gap-3 border-b border-rule px-3 py-2.5 text-left last:border-0 ${c.id === clientId ? 'bg-blue-tint' : 'hover:bg-paper'}`}
              >
                <Avatar name={c.fullName} size={30} />
                <span className="min-w-0 truncate font-semibold">{c.fullName}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="label mb-1">2. Day and targets</p>
          {!clientId ? (
            <p className="faint rounded-[var(--radius-control)] border border-dashed border-rule-strong p-6 text-center text-sm">Choose a client to see their plan.</p>
          ) : plan.isLoading ? <LoadingRows rows={3} /> : plan.isError ? <ErrorNote error={plan.error} retry={() => plan.refetch()} /> : !plan.data ? (
            <div className="rounded-[var(--radius-control)] border border-dashed border-rule-strong p-5 text-sm">
              <p className="font-semibold">{client?.fullName} has no program yet.</p>
              <p className="muted mt-1">Assign a program first, then add extra exercises to any of its days.</p>
              <Link href={`/clients/${clientId}?tab=training`} className="btn btn-quiet btn-sm mt-3" onClick={onClose}>Go to their training</Link>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="muted text-sm">
                Plan: <span className="font-semibold text-ink">{plan.data.program.name}</span>, trains {plan.data.trainingWeekdays.map((d) => WEEKDAYS[d - 1]).join(', ')}.
                Only {client?.fullName.split(' ')[0]}&apos;s copy changes.
              </p>
              <div role="radiogroup" aria-label="Day" className="grid gap-2 sm:grid-cols-2">
                {days.map((d) => (
                  <button
                    key={d.dayNumber}
                    type="button"
                    role="radio"
                    aria-checked={d.dayNumber === dayNumber}
                    onClick={() => setDayNumber(d.dayNumber)}
                    className={`rounded-[var(--radius-control)] border px-3 py-2 text-left ${d.dayNumber === dayNumber ? 'border-blue bg-blue-tint' : 'border-rule hover:border-ink-3'}`}
                  >
                    <span className="block font-semibold">Day {d.dayNumber}: {d.name}</span>
                    <span className="faint text-[0.8rem]">{d.isRestDay ? 'Rest day (becomes a training day)' : `${d.exercises.length} ${d.exercises.length === 1 ? 'exercise' : 'exercises'}`}</span>
                  </button>
                ))}
              </div>
              {already ? <p className="rounded-[var(--radius-control)] bg-yellow-tint px-3 py-2 text-sm">This day already has {exercise?.name}. Adding it again creates a second entry.</p> : null}
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Sets"><input className="input" inputMode="numeric" value={sets} onChange={(e) => setSets(e.target.value)} aria-invalid={!setsOk} /></Field>
                <Field label="Reps" hint="8-12, 30 sec, AMRAP"><input className="input" value={reps} onChange={(e) => setReps(e.target.value)} maxLength={30} /></Field>
                <Field label="Rest (seconds)"><input className="input" inputMode="numeric" value={rest} onChange={(e) => setRest(e.target.value)} placeholder="Optional" /></Field>
              </div>
              <Field label="Note for the client" hint="Optional, for example: 10 each side"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} /></Field>
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
