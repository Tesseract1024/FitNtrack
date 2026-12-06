'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useToast } from './toast';
import { Chip, ConfirmSheet, Field } from './ui';
import { apiPage, del, get, patch, post } from '@/lib/api';
import { ordinal } from '@/lib/format';
import { QUESTION_TYPES, type CheckinTemplate, type Client, type QuestionType } from '@/lib/types';

interface Q { key: string; id?: string; label: string; type: QuestionType; optionsText: string; unit: string; helpText: string; isRequired: boolean; isMetric: boolean }
let n = 0;
const key = () => `q${++n}`;

const TYPE_LABEL: Record<QuestionType, string> = { NUMBER: 'Number', SCALE: 'Scale, 1 to 5', BOOLEAN: 'Yes or no', TEXT: 'Free text', SINGLE_CHOICE: 'One choice from a list', PHOTO: 'Photo' };
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
const newQ = (): Q => ({ key: key(), label: '', type: 'NUMBER', optionsText: '', unit: '', helpText: '', isRequired: true, isMetric: false });

export function FormEditor({ template }: { template: CheckinTemplate | null }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState<{ name: string; description: string; frequency: 'WEEKLY' | 'MONTHLY'; dueWeekday: number; dueDayOfMonth: number; isDefault: boolean }>({
    name: '',
    description: '',
    frequency: 'MONTHLY',
    dueWeekday: 7,
    dueDayOfMonth: 1,
    isDefault: false,
  });
  const [qs, setQs] = useState<Q[]>([newQ()]);
  const [off, setOff] = useState(false);

  const init = useMemo(() => template, [template]);
  useEffect(() => {
    if (!init) return;
    setF({
      name: init.name,
      description: init.description ?? '',
      frequency: init.frequency ?? 'MONTHLY',
      dueWeekday: init.dueWeekday ?? 7,
      dueDayOfMonth: init.dueDayOfMonth ?? 1,
      isDefault: init.isDefault,
    });
    setQs(init.questions.map((q) => ({ key: key(), id: q.id, label: q.label, type: q.type, optionsText: q.options.join('\n'), unit: q.unit ?? '', helpText: q.helpText ?? '', isRequired: q.isRequired, isMetric: q.isMetric })));
  }, [init]);

  const setQ = (i: number, p: Partial<Q>) => setQs((a) => a.map((q, x) => (x === i ? { ...q, ...p } : q)));
  const move = (i: number, d: -1 | 1) => setQs((a) => { const j = i + d; if (j < 0 || j >= a.length) return a; const c = [...a]; [c[i], c[j]] = [c[j], c[i]]; return c; });

  const problems: string[] = [];
  if (!f.name.trim()) problems.push('Give the form a name.');
  qs.forEach((q, i) => {
    if (!q.label.trim()) problems.push(`Question ${i + 1} needs wording.`);
    if (q.type === 'SINGLE_CHOICE' && q.optionsText.split('\n').filter((o) => o.trim()).length < 2) problems.push(`Question ${i + 1} needs at least two choices.`);
  });

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: f.name.trim(),
        description: f.description.trim() || undefined,
        frequency: f.frequency,
        dueWeekday: f.frequency === 'WEEKLY' ? f.dueWeekday : null,
        dueDayOfMonth: f.frequency === 'MONTHLY' ? f.dueDayOfMonth : null,
        isDefault: f.isDefault,
        questions: qs.map((q) => ({
          ...(q.id ? { id: q.id } : {}), label: q.label.trim(), type: q.type,
          ...(q.type === 'SINGLE_CHOICE' ? { options: q.optionsText.split('\n').map((o) => o.trim()).filter(Boolean) } : {}),
          ...(q.unit.trim() && q.type === 'NUMBER' ? { unit: q.unit.trim() } : {}), ...(q.helpText.trim() ? { helpText: q.helpText.trim() } : {}),
          isRequired: q.isRequired, isMetric: (q.type === 'NUMBER' || q.type === 'SCALE') && q.isMetric,
        })),
      };
      return template ? patch<CheckinTemplate>(`admin/checkins/templates/${template.id}`, body) : post<CheckinTemplate>('admin/checkins/templates', body);
    },
    onSuccess: (t) => { toast.ok(template ? 'Form saved' : 'Form created'); qc.invalidateQueries({ queryKey: ['checkin-templates'] }); qc.invalidateQueries({ queryKey: ['checkin-template'] }); if (!template) router.replace(`/checkins/forms/${t.id}`); },
    onError: toast.error,
  });
  const turnOff = useMutation({ mutationFn: () => del(`admin/checkins/templates/${template!.id}`), onSuccess: () => { toast.ok('Form turned off'); qc.invalidateQueries({ queryKey: ['checkin-templates'] }); router.replace('/checkins?tab=forms'); }, onError: toast.error });

  return (
    <div className="max-w-3xl pb-8">
      <div className="mb-8 grid gap-4 sm:grid-cols-2">
        <Field label="Form name" className="sm:col-span-2"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={f.frequency === 'WEEKLY' ? 'Weekly check-in' : 'Monthly review'} maxLength={120} /></Field>
        <Field label="Check-in frequency">
          <select
            className="input"
            aria-label="Check-in frequency"
            value={f.frequency}
            onChange={(e) => setF({ ...f, frequency: e.target.value as 'WEEKLY' | 'MONTHLY' })}
          >
            <option value="WEEKLY">Weekly check-in</option>
            <option value="MONTHLY">Monthly check-in</option>
          </select>
        </Field>
        {f.frequency === 'WEEKLY' ? (
          <Field label="Weekly due day">
            <select className="input" aria-label="Due day of week" value={f.dueWeekday} onChange={(e) => setF({ ...f, dueWeekday: Number(e.target.value) })}>
              {WEEKDAYS.map((day, idx) => <option key={day} value={idx + 1}>Due every {day}</option>)}
            </select>
          </Field>
        ) : (
          <Field label="Monthly due day">
            <select className="input" aria-label="Due day of month" value={f.dueDayOfMonth} onChange={(e) => setF({ ...f, dueDayOfMonth: Number(e.target.value) })}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>Due {ordinal(d)} of month</option>)}
            </select>
          </Field>
        )}
        <Field label="Description" hint="Shown to the client above the questions" className="sm:col-span-2"><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <label className="flex items-start gap-2.5 sm:col-span-2"><input type="checkbox" className="mt-1" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} />
          <span><span className="font-semibold">Give this form to every client</span><span className="muted block text-sm">Leave it off to assign it only to the clients you pick.</span></span></label>
      </div>

      <h2 className="section-title mb-3">Questions</h2>
      <ol className="space-y-3">
        {qs.map((q, i) => (
          <li key={q.key} className="panel p-4">
            <div className="grid gap-3 md:grid-cols-[1fr_14rem]">
              <Field label={`Question ${i + 1}`}><input className="input" value={q.label} onChange={(e) => setQ(i, { label: e.target.value })} placeholder="How many hours did you sleep?" maxLength={200} /></Field>
              <Field label="Answer type"><select className="input" value={q.type} onChange={(e) => setQ(i, { type: e.target.value as QuestionType })}>{QUESTION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></Field>
              {q.type === 'SINGLE_CHOICE' ? <Field label="Choices" hint="One per line" className="md:col-span-2"><textarea className="input !min-h-[5rem]" value={q.optionsText} onChange={(e) => setQ(i, { optionsText: e.target.value })} /></Field> : null}
              {q.type === 'NUMBER' ? <Field label="Unit" hint="Optional, such as kg or hours"><input className="input max-w-[10rem]" value={q.unit} onChange={(e) => setQ(i, { unit: e.target.value })} maxLength={20} /></Field> : null}
              <Field label="Help text" hint="Optional" className={q.type === 'NUMBER' ? '' : 'md:col-span-2'}><input className="input" value={q.helpText} onChange={(e) => setQ(i, { helpText: e.target.value })} maxLength={500} /></Field>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3">
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={q.isRequired} onChange={(e) => setQ(i, { isRequired: e.target.checked })} /> Required</label>
                {q.type === 'NUMBER' || q.type === 'SCALE' ? <label className="flex items-center gap-1.5"><input type="checkbox" checked={q.isMetric} onChange={(e) => setQ(i, { isMetric: e.target.checked })} /> Chart this over time</label> : null}
              </div>
              <div className="flex gap-1">
                <button className="btn btn-text" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move question ${i + 1} up`}>Up</button>
                <button className="btn btn-text" disabled={i === qs.length - 1} onClick={() => move(i, 1)} aria-label={`Move question ${i + 1} down`}>Down</button>
                <button className="btn btn-text !text-red" disabled={qs.length === 1} onClick={() => setQs((a) => a.filter((_, x) => x !== i))}>Remove</button>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <button className="btn btn-quiet mt-3" disabled={qs.length >= 40} onClick={() => setQs((a) => [...a, newQ()])}>Add a question</button>
      {template ? <p className="faint mt-3 text-[0.82rem]">Removed questions stay in past check-ins, so old answers keep their wording.</p> : null}

      <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-rule pt-5">
        <button className="btn btn-primary" disabled={problems.length > 0 || save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : template ? 'Save form' : 'Create form'}</button>
        {template ? <button className="btn btn-danger" onClick={() => setOff(true)}>Turn off this form</button> : null}
        {problems.length ? <span className="text-sm text-red">{problems[0]}</span> : null}
      </div>
      <ConfirmSheet open={off} onClose={() => setOff(false)} title="Turn off this form?" danger confirmLabel="Turn off" busy={turnOff.isPending} onConfirm={() => turnOff.mutate()} body="Clients stop seeing it and no new check-ins can be submitted. Past check-ins stay in their history." />
    </div>
  );
}

export function AssignedClients({ template }: { template: CheckinTemplate }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [pick, setPick] = useState('');
  const key = ['template-assignments', template.id];
  const list = useQuery({ queryKey: key, queryFn: () => get<{ client: { id: string; fullName: string; email: string } }[]>(`admin/checkins/templates/${template.id}/assignments`), enabled: !template.isDefault });
  const clients = useQuery({ queryKey: ['clients-active'], queryFn: () => apiPage<Client>('admin/clients', { status: 'ACTIVE', pageSize: 100 }), enabled: !template.isDefault });
  const add = useMutation({ mutationFn: () => post(`admin/checkins/templates/${template.id}/assignments`, { clientIds: [pick] }), onSuccess: () => { setPick(''); qc.invalidateQueries({ queryKey: key }); toast.ok('Client added'); }, onError: toast.error });
  const remove = useMutation({ mutationFn: (id: string) => del(`admin/checkins/templates/${template.id}/assignments/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: key }), onError: toast.error });

  if (template.isDefault) return <p className="muted max-w-[60ch]">This form is given to every client, so there is nobody to pick. Turn off “Give this form to every client” above if you want to choose.</p>;
  const assigned = new Set((list.data ?? []).map((a) => a.client.id));
  const options = (clients.data?.items ?? []).filter((c) => !assigned.has(c.id));
  return (
    <div className="max-w-xl">
      <div className="mb-4 flex gap-2">
        <select className="input" aria-label="Client to add" value={pick} onChange={(e) => setPick(e.target.value)}><option value="">Choose a client</option>{options.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}</select>
        <button className="btn btn-primary" disabled={!pick || add.isPending} onClick={() => add.mutate()}>Add</button>
      </div>
      {list.data && list.data.length === 0 ? <p className="muted">No one has this form yet.</p> : (
        <ul className="divide-y divide-rule border-y border-rule">{list.data?.map((a) => (
          <li key={a.client.id} className="flex items-center justify-between py-2.5"><span><span className="font-semibold">{a.client.fullName}</span> <span className="faint text-sm">{a.client.email}</span></span><button className="btn btn-text !text-red" onClick={() => remove.mutate(a.client.id)}>Remove</button></li>
        ))}</ul>
      )}
    </div>
  );
}

export const FrequencyChip = ({ t }: { t: CheckinTemplate }) => {
  if (t.frequency === 'WEEKLY') {
    const dayName = t.dueWeekday && t.dueWeekday >= 1 && t.dueWeekday <= 7 ? WEEKDAYS[t.dueWeekday - 1] : null;
    return <Chip tone="green">{dayName ? `Weekly, due ${dayName}` : 'Weekly'}</Chip>;
  }
  return (
    <Chip tone="blue">
      {t.dueDayOfMonth ? `Monthly, due ${ordinal(t.dueDayOfMonth)}` : 'Monthly'}
    </Chip>
  );
};
