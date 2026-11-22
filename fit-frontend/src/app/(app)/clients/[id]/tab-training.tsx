'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { AssignSheet } from '@/components/assign-sheet';
import { Chip, Empty, ErrorNote, LoadingRows } from '@/components/ui';
import { get } from '@/lib/api';
import { addDaysISO, dur, fmtDay, fmtDayYear, todayISO, WEEKDAYS } from '@/lib/format';
import type { ClientOverview, ProgramDay, SessionRow } from '@/lib/types';

interface ProgramRes {
  id: string; startDate: string; endDate: string | null; trainingWeekdays: number[];
  program: { id: string; name: string; goal: string | null; kind: string; sourceVersion: number | null; locallyEditedAt: string | null; sourceTemplate: { id: string; name: string; version: number } | null; days: ProgramDay[] };
}

function SessionItem({ s }: { s: SessionRow }) {
  const [open, setOpen] = useState(false);
  const byEx = new Map<string, { name: string; sets: SessionRow['sets'] }>();
  s.sets.forEach((x) => { const e = byEx.get(x.exerciseId) ?? { name: x.exercise.name, sets: [] }; e.sets.push(x); byEx.set(x.exerciseId, e); });
  return (
    <li className="border-b border-rule last:border-0">
      <button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#f8f9f6]" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span><span className="font-semibold">{s.title}</span><span className="faint block text-[0.82rem]">{fmtDay(s.scheduledDate)}{s.durationSec ? `, ${dur(s.durationSec)}` : ''}, {s.sets.length} sets{s.rating ? `, felt ${s.rating} out of 5` : ''}</span></span>
        <Chip tone={s.status === 'COMPLETED' ? 'green' : s.status === 'SKIPPED' ? 'grey' : 'yellow'}>{s.status === 'COMPLETED' ? 'Done' : s.status === 'SKIPPED' ? 'Skipped' : 'In progress'}</Chip>
      </button>
      {open ? (
        <div className="space-y-3 bg-[#fafaf8] px-4 py-3 text-sm">
          {s.notes ? <p className="muted">Client note: {s.notes}</p> : null}
          {byEx.size === 0 ? <p className="muted">No sets were logged.</p> : [...byEx.values()].map((e) => (
            <div key={e.name}>
              <p className="font-semibold">{e.name}</p>
              <p className="muted">{e.sets.map((x) => `${x.weightKg ?? 0} kg × ${x.reps ?? 0}${x.isWarmup ? ' (warm-up)' : ''}`).join('   ')}</p>
            </div>
          ))}
        </div>
      ) : null}
    </li>
  );
}

export function TrainingTab({ clientId, o }: { clientId: string; o: ClientOverview }) {
  const [assigning, setAssigning] = useState(false);
  const prog = useQuery({ queryKey: ['client-program', clientId], queryFn: () => get<ProgramRes | null>(`admin/clients/${clientId}/program`) });
  const sessions = useQuery({ queryKey: ['client-sessions', clientId], queryFn: () => get<SessionRow[]>(`admin/clients/${clientId}/sessions`, { from: addDaysISO(todayISO(), -60), to: todayISO() }) });
  const p = prog.data;

  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="section-title">{p ? p.program.name : 'Program'}</h2>
          <button className="btn btn-quiet btn-sm" onClick={() => setAssigning(true)}>{p ? 'Change program' : 'Assign a program'}</button>
        </div>
        {prog.isLoading ? <LoadingRows /> : prog.isError ? <ErrorNote error={prog.error} retry={() => prog.refetch()} /> : !p ? (
          <div className="panel"><Empty title="No program assigned" action={<button className="btn btn-primary" onClick={() => setAssigning(true)}>Assign a program</button>}>Pick a template. The client gets their own copy to train on.</Empty></div>
        ) : (
          <>
            <p className="muted mb-4 text-sm">
              Starts {fmtDayYear(p.startDate)}, trains {p.trainingWeekdays.map((d) => WEEKDAYS[d - 1]).join(', ')}.{' '}
              {p.program.sourceTemplate ? <>Copied from <Link className="text-blue hover:underline" href={`/programs/${p.program.sourceTemplate.id}`}>{p.program.sourceTemplate.name}</Link>{p.program.locallyEditedAt ? ', then edited for this client' : ''}.</> : 'Built for this client.'}{' '}
              <Link className="text-blue hover:underline" href={`/programs/${p.program.id}`}>Edit this plan</Link>
            </p>
            <div className="space-y-4">
              {p.program.days.map((d) => (
                <div key={d.id} className="panel overflow-hidden">
                  <div className="flex items-baseline justify-between border-b border-rule px-4 py-2.5"><h3 className="font-semibold" style={{ fontStretch: '85%' }}>Day {d.dayNumber}: {d.name}</h3>{d.isRestDay ? <Chip>Rest</Chip> : <span className="faint text-sm">{d.exercises.length} {d.exercises.length === 1 ? "exercise" : "exercises"}</span>}</div>
                  {d.exercises.length ? (
                    <table className="ledger"><tbody>{d.exercises.map((e) => (
                      <tr key={e.id}><td className="w-[55%]">{e.exercise.name}</td><td className="muted whitespace-nowrap">{e.targetSets} × {e.targetReps}</td><td className="muted whitespace-nowrap">{e.targetWeightKg ? `${e.targetWeightKg} kg` : ''}</td></tr>
                    ))}</tbody></table>
                  ) : null}
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section>
        <h2 className="section-title mb-3">Logged sessions</h2>
        <div className="panel overflow-hidden">
          {sessions.isLoading ? <LoadingRows rows={4} /> : sessions.isError ? <div className="p-3"><ErrorNote error={sessions.error} /></div> : sessions.data && sessions.data.length === 0 ? (
            <Empty title="No sessions in the last 60 days">{o.program ? 'Sessions appear once the client starts a workout in the app.' : 'Assign a program so they have something to log.'}</Empty>
          ) : <ul>{sessions.data?.map((s) => <SessionItem key={s.id} s={s} />)}</ul>}
        </div>
      </section>

      <AssignSheet open={assigning} onClose={() => setAssigning(false)} clientId={clientId} />
    </div>
  );
}
