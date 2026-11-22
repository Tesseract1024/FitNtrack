'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { useToast } from '@/components/toast';
import { Empty, ErrorNote, Field, LoadingRows } from '@/components/ui';
import { del, get, patch, post } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import type { Client, CoachNote } from '@/lib/types';

export function NotesTab({ clientId }: { clientId: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [body, setBody] = useState('');
  const key = ['notes', clientId];
  const notes = useQuery({ queryKey: key, queryFn: () => get<CoachNote[]>(`admin/clients/${clientId}/notes`) });
  const done = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['client-overview', clientId] }); };

  const add = useMutation({ mutationFn: () => post(`admin/clients/${clientId}/notes`, { body: body.trim() }), onSuccess: () => { setBody(''); done(); toast.ok('Note saved'); }, onError: toast.error });
  const pin = useMutation({ mutationFn: (n: CoachNote) => patch(`admin/clients/${clientId}/notes/${n.id}`, { isPinned: !n.isPinned }), onSuccess: done, onError: toast.error });
  const remove = useMutation({ mutationFn: (n: CoachNote) => del(`admin/clients/${clientId}/notes/${n.id}`), onSuccess: () => { done(); toast.ok('Note deleted'); }, onError: toast.error });

  return (
    <div className="max-w-2xl">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (body.trim()) add.mutate(); }} className="mb-8 space-y-3">
        <Field label="New note" hint="Only you can see coach notes. The client never does."><textarea className="input" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} placeholder="Injury history, preferences, things to bring up next call" /></Field>
        <button className="btn btn-primary" disabled={!body.trim() || add.isPending}>Save note</button>
      </form>
      {notes.isLoading ? <LoadingRows rows={3} /> : notes.isError ? <ErrorNote error={notes.error} retry={() => notes.refetch()} /> : notes.data && notes.data.length === 0 ? <Empty title="No notes yet" /> : (
        <ul className="space-y-3">
          {notes.data?.map((n) => (
            <li key={n.id} className="panel p-4">
              <p className="whitespace-pre-wrap">{n.body}</p>
              <div className="mt-3 flex items-center justify-between text-sm">
                <span className="faint">{n.isPinned ? 'Pinned, ' : ''}{relativeTime(n.updatedAt)}</span>
                <span className="flex gap-1"><button className="btn btn-text" onClick={() => pin.mutate(n)}>{n.isPinned ? 'Unpin' : 'Pin'}</button><button className="btn btn-text !text-red" onClick={() => { if (confirm('Delete this note?')) remove.mutate(n); }}>Delete</button></span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ProfileTab({ client, onSaved }: { client: Client; onSaved: () => void }) {
  const toast = useToast();
  const p = client.profile;
  const init = () => ({
    fullName: client.fullName, phone: client.phone ?? '', timezone: client.timezone,
    goal: p?.goal ?? '', experienceLevel: p?.experienceLevel ?? '', heightCm: p?.heightCm?.toString() ?? '', startingWeightKg: p?.startingWeightKg?.toString() ?? '',
    goalWeightKg: p?.goalWeightKg?.toString() ?? '', injuriesNotes: p?.injuriesNotes ?? '', emergencyContact: p?.emergencyContact ?? '',
  });
  const [f, setF] = useState(init);
  useEffect(() => setF(init()), [client.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof ReturnType<typeof init>) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: () => {
      const num = (s: string) => (s.trim() === '' ? undefined : Number(s));
      const str = (s: string) => (s.trim() === '' ? undefined : s.trim());
      const profile = { goal: str(f.goal), experienceLevel: str(f.experienceLevel), heightCm: num(f.heightCm), startingWeightKg: num(f.startingWeightKg), goalWeightKg: num(f.goalWeightKg), injuriesNotes: str(f.injuriesNotes), emergencyContact: str(f.emergencyContact) };
      return patch(`admin/clients/${client.id}`, { fullName: f.fullName.trim(), ...(str(f.phone) ? { phone: str(f.phone) } : {}), timezone: f.timezone, profile: JSON.parse(JSON.stringify(profile)) });
    },
    onSuccess: () => { toast.ok('Profile saved'); onSaved(); },
    onError: toast.error,
  });

  return (
    <form className="max-w-2xl space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name"><input className="input" value={f.fullName} onChange={set('fullName')} required /></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')} inputMode="tel" /></Field>
        <Field label="Time zone" hint="Decides what counts as today for this client"><input className="input" value={f.timezone} onChange={set('timezone')} /></Field>
        <Field label="Experience">
          <select className="input" value={f.experienceLevel} onChange={set('experienceLevel')}><option value="">Not set</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select>
        </Field>
        <Field label="Height (cm)"><input className="input" inputMode="decimal" value={f.heightCm} onChange={set('heightCm')} /></Field>
        <Field label="Starting weight (kg)"><input className="input" inputMode="decimal" value={f.startingWeightKg} onChange={set('startingWeightKg')} /></Field>
        <Field label="Goal weight (kg)"><input className="input" inputMode="decimal" value={f.goalWeightKg} onChange={set('goalWeightKg')} /></Field>
        <Field label="Emergency contact"><input className="input" value={f.emergencyContact} onChange={set('emergencyContact')} /></Field>
      </div>
      <Field label="Goal"><input className="input" value={f.goal} onChange={set('goal')} /></Field>
      <Field label="Injuries and limits"><textarea className="input" value={f.injuriesNotes} onChange={set('injuriesNotes')} /></Field>
      <button className="btn btn-primary" disabled={save.isPending || !f.fullName.trim()}>{save.isPending ? 'Saving…' : 'Save profile'}</button>
    </form>
  );
}
