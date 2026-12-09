'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useToast } from './toast';
import { Field, Sheet } from './ui';
import { apiPage, post } from '@/lib/api';
import { WEEKDAYS, addDaysISO, fmtDay, todayISO } from '@/lib/format';
import type { Client, ProgramSummary } from '@/lib/types';

const ALL_CLIENTS_VALUE = '__ALL__';
type DurationMode = 'ongoing' | 'WEEKLY' | 'MONTHLY' | 'custom';

function previewEndDate(start: string, mode: DurationMode, count: number, customEnd: string): string | null {
  if (!start) return null;
  if (mode === 'ongoing') return null;
  if (mode === 'custom') return customEnd || null;
  const safeCount = Math.max(1, Math.min(52, count || 1));
  if (mode === 'WEEKLY') {
    return addDaysISO(start, safeCount * 7 - 1);
  }
  const [y, m, d] = start.split('-').map(Number);
  const targetIdx = (m - 1) + safeCount;
  const targetYear = y + Math.floor(targetIdx / 12);
  const normMonth = targetIdx % 12;
  const daysInMonth = new Date(Date.UTC(targetYear, normMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, daysInMonth);
  const endPlusOne = `${targetYear}-${String(normMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  return addDaysISO(endPlusOne, -1);
}

/**
 * Give a template to a client (or all active clients). Each client receives a
 * private copy, so later edits to the template change nothing for them until
 * you push them on purpose.
 * Pass `clientId` to pick a program, or `programId` to pick a client.
 */
export function AssignSheet({ open, onClose, clientId, programId, programName }: { open: boolean; onClose: () => void; clientId?: string; programId?: string; programName?: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [pickProgram, setPickProgram] = useState(programId ?? '');
  const [pickClient, setPickClient] = useState(clientId ?? '');
  const [start, setStart] = useState(todayISO());
  const [durationMode, setDurationMode] = useState<DurationMode>('MONTHLY');
  const [durationCount, setDurationCount] = useState<number>(1);
  const [customEnd, setCustomEnd] = useState('');
  const [flexible, setFlexible] = useState(false);
  const [days, setDays] = useState<number[]>([1, 3, 5]);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open) {
      setPickProgram(programId ?? '');
      setPickClient(clientId ?? '');
      setStart(todayISO());
      setDurationMode('MONTHLY');
      setDurationCount(1);
      setCustomEnd('');
      setFlexible(false);
      setDays([1, 3, 5]);
      setNotes('');
    }
  }, [open, programId, clientId]);

  const templates = useQuery({ queryKey: ['templates-all'], queryFn: () => apiPage<ProgramSummary>('admin/programs', { pageSize: 100 }), enabled: open && !programId });
  const clients = useQuery({ queryKey: ['clients-active'], queryFn: () => apiPage<Client>('admin/clients', { status: 'ACTIVE', pageSize: 100 }), enabled: open && !clientId });

  const isAssignAll = !clientId && pickClient === ALL_CLIENTS_VALUE;
  const resolvedEnd = useMemo(() => previewEndDate(start, durationMode, durationCount, customEnd), [start, durationMode, durationCount, customEnd]);

  const assign = useMutation({
    mutationFn: () =>
      post(`admin/programs/${pickProgram}/assign`, {
        ...(isAssignAll ? { assignToAll: true } : { clientId: clientId || pickClient }),
        startDate: start,
        ...(durationMode === 'WEEKLY' || durationMode === 'MONTHLY'
          ? { durationUnit: durationMode, durationCount: Math.max(1, Math.min(52, durationCount || 1)) }
          : durationMode === 'custom' && customEnd
            ? { endDate: customEnd }
            : {}),
        trainingWeekdays: flexible ? [] : [...days].sort((a, b) => a - b),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        replaceActive: true,
      }),
    onSuccess: (res) => {
      const count = (res as { assignedCount?: number } | null)?.assignedCount;
      toast.ok(isAssignAll && count ? `Program assigned to ${count} active client${count === 1 ? '' : 's'}` : 'Program assigned');
      for (const k of ['client-overview', 'client-program', 'client-schedule', 'tracker', 'programs', 'program', 'usage', 'overview']) qc.invalidateQueries({ queryKey: [k] });
      onClose();
    },
    onError: toast.error,
  });

  const toggle = (n: number) => {
    setFlexible(false);
    setDays((d) => (d.includes(n) ? d.filter((x) => x !== n) : [...d, n]));
  };
  const validDuration =
    durationMode === 'ongoing' ||
    ((durationMode === 'WEEKLY' || durationMode === 'MONTHLY') && durationCount >= 1 && durationCount <= 52) ||
    (durationMode === 'custom' && Boolean(customEnd) && customEnd >= start);
  const ready = Boolean(pickProgram && (clientId || pickClient) && start && validDuration && (flexible || days.length > 0));

  return (
    <Sheet open={open} onClose={onClose} title="Assign a program"
      footer={<><button className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!ready || assign.isPending} onClick={() => assign.mutate()}>{assign.isPending ? 'Assigning…' : isAssignAll ? 'Assign to all clients' : 'Assign program'}</button></>}>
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
              <option value={ALL_CLIENTS_VALUE}>Everyone — All active clients ({clients.data?.items.length ?? 0})</option>
              {clients.data?.items.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
            </select>
          </Field>
        ) : null}

        <Field label="Start date">
          <input className="input max-w-[13rem]" type="date" value={start} min={addDaysISO(todayISO(), -30)} onChange={(e) => setStart(e.target.value)} />
        </Field>

        <div className="space-y-2.5 rounded-[var(--radius-control)] border border-rule bg-paper/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="label">Plan duration</span>
            {resolvedEnd ? (
              <span className="text-xs font-semibold text-ink-2">Ends {fmtDay(resolvedEnd)}</span>
            ) : (
              <span className="faint text-xs">No end date (ongoing)</span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="Duration type">
            {([
              ['MONTHLY', 'Monthly'],
              ['WEEKLY', 'Weekly'],
              ['custom', 'Custom date'],
              ['ongoing', 'Ongoing'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={durationMode === id}
                onClick={() => {
                  setDurationMode(id);
                  if (id === 'WEEKLY' && durationCount > 12) setDurationCount(4);
                  if (id === 'MONTHLY' && durationCount > 12) setDurationCount(1);
                }}
                className={`btn btn-sm ${durationMode === id ? 'btn-primary' : 'btn-quiet'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {durationMode === 'WEEKLY' ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {[1, 2, 4, 8, 12].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setDurationCount(n)}
                  className={`btn btn-sm ${durationCount === n ? 'bg-ink text-white' : 'btn-quiet'}`}
                >
                  {n} {n === 1 ? 'wk' : 'wks'}
                </button>
              ))}
              <label className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                <span>Custom:</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={52}
                  value={durationCount}
                  onChange={(e) => setDurationCount(Math.max(1, Math.min(52, Number(e.target.value) || 1)))}
                  className="input !min-h-8 w-16 py-1 text-center text-xs"
                  aria-label="Custom number of weeks"
                />
                <span>wks</span>
              </label>
            </div>
          ) : null}

          {durationMode === 'MONTHLY' ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {[1, 2, 3, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setDurationCount(n)}
                  className={`btn btn-sm ${durationCount === n ? 'bg-ink text-white' : 'btn-quiet'}`}
                >
                  {n} {n === 1 ? 'mo' : 'mos'}
                </button>
              ))}
              <label className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                <span>Custom:</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={24}
                  value={durationCount}
                  onChange={(e) => setDurationCount(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
                  className="input !min-h-8 w-16 py-1 text-center text-xs"
                  aria-label="Custom number of months"
                />
                <span>mos</span>
              </label>
            </div>
          ) : null}

          {durationMode === 'custom' ? (
            <div className="pt-1">
              <input
                className="input max-w-[13rem]"
                type="date"
                value={customEnd}
                min={start}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="Custom end date"
              />
            </div>
          ) : null}
        </div>

        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <span className="label">Training days</span>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-2">
              <input
                type="checkbox"
                checked={flexible}
                onChange={(e) => setFlexible(e.target.checked)}
              />
              <span>Flexible (any day — no fixed weekdays)</span>
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Training days">
            {WEEKDAYS.map((w, i) => (
              <button
                key={w}
                type="button"
                aria-pressed={!flexible && days.includes(i + 1)}
                onClick={() => toggle(i + 1)}
                className={`btn btn-sm min-w-[3rem] ${!flexible && days.includes(i + 1) ? 'btn-primary' : 'btn-quiet'} ${flexible ? 'opacity-50' : ''}`}
              >
                {w}
              </button>
            ))}
          </div>
          <p className="faint mt-1.5 text-[0.8rem]">
            {flexible
              ? 'No fixed weekdays — the client can complete any workout day from this program on any day within the program period.'
              : 'Program days run in order across these weekdays. A 3-day program on Mon, Wed, Fri repeats every week.'}
          </p>
        </div>

        <Field label="Note for the client" hint="Optional"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <p className="muted rounded-[var(--radius-control)] bg-blue-tint px-3 py-2 text-[0.85rem]">
          {isAssignAll ? 'Each active client receives their own copy; their current program, if any, is marked completed.' : 'Their current program, if any, is marked completed.'}
        </p>
      </div>
    </Sheet>
  );
}
