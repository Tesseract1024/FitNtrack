'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useToast } from './toast';
import { Field, Sheet } from './ui';
import { apiPage, post } from '@/lib/api';
import { WEEKDAYS, addDaysISO, todayISO } from '@/lib/format';
import type { Client, ProgramSummary } from '@/lib/types';

/**
 * Give a template to a client. The client receives a private copy, so later edits to the
 * template change nothing for them until you push them on purpose.
 * Pass `clientId` to pick a program, or `programId` to pick a client.
 */
export function AssignSheet({ open, onClose, clientId, programId, programName }: { open: boolean; onClose: () => void; clientId?: string; programId?: string; programName?: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [pickProgram, setPickProgram] = useState(programId ?? '');
  const [pickClient, setPickClient] = useState(clientId ?? '');
  const [start, setStart] = useState(todayISO());
  const [days, setDays] = useState<number[]>([1, 3, 5]);
  const [notes, setNotes] = useState('');

  useEffect(() => { if (open) { setPickProgram(programId ?? ''); setPickClient(clientId ?? ''); setStart(todayISO()); setNotes(''); } }, [open, programId, clientId]);

  const templates = useQuery({ queryKey: ['templates-all'], queryFn: () => apiPage<ProgramSummary>('admin/programs', { pageSize: 100 }), enabled: open && !programId });
  const clients = useQuery({ queryKey: ['clients-active'], queryFn: () => apiPage<Client>('admin/clients', { status: 'ACTIVE', pageSize: 100 }), enabled: open && !clientId });

  const assign = useMutation({
    mutationFn: () => post(`admin/programs/${pickProgram}/assign`, {
      clientId: pickClient, startDate: start, trainingWeekdays: [...days].sort(), ...(notes.trim() ? { notes: notes.trim() } : {}), replaceActive: true,
    }),
    onSuccess: () => {
      toast.ok('Program assigned');
      for (const k of ['client-overview', 'client-program', 'client-schedule', 'tracker', 'programs', 'program', 'usage', 'overview']) qc.invalidateQueries({ queryKey: [k] });
      onClose();
    },
    onError: toast.error,
  });

  const toggle = (n: number) => setDays((d) => (d.includes(n) ? d.filter((x) => x !== n) : [...d, n]));
  const ready = pickProgram && pickClient && start && days.length > 0;

  return (
    <Sheet open={open} onClose={onClose} title="Assign a program"
      footer={<><button className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!ready || assign.isPending} onClick={() => assign.mutate()}>{assign.isPending ? 'Assigning…' : 'Assign program'}</button></>}>
      <div className="space-y-4">
        {programId ? (
          <p className="text-sm">Program: <span className="font-semibold">{programName}</span></p>
        ) : (
          <Field label="Program template">
            <select className="input" value={pickProgram} onChange={(e) => setPickProgram(e.target.value)}>
              <option value="">Choose a template</option>
              {templates.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name} ({p._count.days} days)</option>)}
            </select>
          </Field>
        )}
        {!clientId ? (
          <Field label="Client">
            <select className="input" value={pickClient} onChange={(e) => setPickClient(e.target.value)}>
              <option value="">Choose a client</option>
              {clients.data?.items.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
            </select>
          </Field>
        ) : null}
        <Field label="Start date"><input className="input max-w-[12rem]" type="date" value={start} min={addDaysISO(todayISO(), -30)} onChange={(e) => setStart(e.target.value)} /></Field>
        <div>
          <span className="label mb-1 block">Training days</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Training days">
            {WEEKDAYS.map((w, i) => (
              <button key={w} type="button" aria-pressed={days.includes(i + 1)} onClick={() => toggle(i + 1)} className={`btn btn-sm min-w-[3rem] ${days.includes(i + 1) ? 'btn-primary' : 'btn-quiet'}`}>{w}</button>
            ))}
          </div>
          <p className="faint mt-1.5 text-[0.8rem]">Program days run in order across these weekdays. A 3-day program on Mon, Wed, Fri repeats every week.</p>
        </div>
        <Field label="Note for the client" hint="Optional"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <p className="muted rounded-[var(--radius-control)] bg-blue-tint px-3 py-2 text-[0.85rem]">Their current program, if any, is marked completed.</p>
      </div>
    </Sheet>
  );
}
