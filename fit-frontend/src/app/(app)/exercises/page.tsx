'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useToast } from '@/components/toast';
import { Chip, ConfirmSheet, Empty, ErrorNote, Field, LoadingRows, PageHeader, Pager, Sheet } from '@/components/ui';
import { apiPage, del, patch, post } from '@/lib/api';
import { titleCase } from '@/lib/format';
import { MUSCLE_GROUPS, type Exercise } from '@/lib/types';
import { youtubeId, ytThumb } from '@/lib/youtube';

const blank = { name: '', muscleGroup: 'OTHER', equipment: '', videoUrl: '', description: '', instructions: '', tags: '' };

function ExerciseSheet({ exercise, open, onClose }: { exercise: Exercise | null; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState(blank);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setF(exercise ? { name: exercise.name, muscleGroup: exercise.muscleGroup, equipment: exercise.equipment ?? '', videoUrl: exercise.videoUrl ?? '', description: exercise.description ?? '', instructions: exercise.instructions ?? '', tags: exercise.tags.join(', ') } : blank);
  }, [open, exercise]);

  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const vid = f.videoUrl.trim() ? youtubeId(f.videoUrl) : null;
  const badLink = f.videoUrl.trim() !== '' && !vid;

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: f.name.trim(), muscleGroup: f.muscleGroup,
        equipment: f.equipment.trim() || undefined, description: f.description.trim() || undefined, instructions: f.instructions.trim() || undefined,
        videoUrl: f.videoUrl.trim() || undefined,
        tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 10),
      };
      return exercise ? patch(`admin/exercises/${exercise.id}`, body) : post('admin/exercises', body);
    },
    onSuccess: () => { toast.ok(exercise ? 'Exercise saved' : 'Exercise added'); qc.invalidateQueries({ queryKey: ['exercises'] }); qc.invalidateQueries({ queryKey: ['exercise-picker'] }); onClose(); },
    onError: toast.error,
  });
  const remove = useMutation({
    mutationFn: () => del<{ deleted: boolean }>(`admin/exercises/${exercise!.id}`),
    onSuccess: (r) => { toast.ok(r?.deleted ? 'Exercise deleted' : 'Exercise archived. Programs that use it keep working.'); qc.invalidateQueries({ queryKey: ['exercises'] }); setConfirmDelete(false); onClose(); },
    onError: toast.error,
  });

  return (
    <>
      <Sheet open={open} onClose={onClose} wide title={exercise ? 'Edit exercise' : 'Add an exercise'}
        footer={<>
          {exercise ? <button className="btn btn-danger mr-auto" onClick={() => setConfirmDelete(true)}>Delete</button> : null}
          <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!f.name.trim() || badLink || save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : exercise ? 'Save changes' : 'Add exercise'}</button>
        </>}>
        <div className="grid gap-5 md:grid-cols-[1fr_17rem]">
          <div className="space-y-4">
            <Field label="Name"><input className="input" autoFocus value={f.name} onChange={set('name')} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Main muscle group"><select className="input" value={f.muscleGroup} onChange={set('muscleGroup')}>{MUSCLE_GROUPS.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}</select></Field>
              <Field label="Equipment" hint="For example: barbell, dumbbells"><input className="input" value={f.equipment} onChange={set('equipment')} /></Field>
            </div>
            <Field label="YouTube link" error={badLink ? 'That does not look like a YouTube link.' : undefined} hint="Paste any YouTube link: watch, youtu.be or Shorts."><input className="input" inputMode="url" value={f.videoUrl} onChange={set('videoUrl')} placeholder="https://youtu.be/…" aria-invalid={badLink} /></Field>
            <Field label="Coaching cues" hint="What the client should focus on"><textarea className="input" value={f.instructions} onChange={set('instructions')} /></Field>
            <Field label="Short description"><input className="input" value={f.description} onChange={set('description')} /></Field>
            <Field label="Tags" hint="Separate with commas"><input className="input" value={f.tags} onChange={set('tags')} /></Field>
          </div>
          <div>
            <p className="label mb-1">Video preview</p>
            {vid ? (
              <div className="overflow-hidden rounded-[var(--radius-control)] border border-rule">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ytThumb(vid)} alt="Video thumbnail" className="aspect-video w-full object-cover" />
              </div>
            ) : (
              <div className="faint flex aspect-video items-center justify-center rounded-[var(--radius-control)] border border-dashed border-rule-strong px-4 text-center text-sm">The video thumbnail shows here once you paste a link.</div>
            )}
          </div>
        </div>
      </Sheet>
      <ConfirmSheet open={confirmDelete} onClose={() => setConfirmDelete(false)} title={`Delete ${exercise?.name}?`} danger confirmLabel="Delete exercise" busy={remove.isPending} onConfirm={() => remove.mutate()}
        body="If any program or logged workout uses this exercise, it is archived instead so nothing breaks. You can restore it later." />
    </>
  );
}

export default function ExercisesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [group, setGroup] = useState('');
  const [archived, setArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1); }, 250); return () => clearTimeout(t); }, [search]);
  const q = useQuery({ queryKey: ['exercises', debounced, group, archived, page], queryFn: () => apiPage<Exercise>('admin/exercises', { search: debounced, muscleGroup: group, includeArchived: archived || undefined, page, pageSize: 20 }), placeholderData: (p) => p });
  const restore = useMutation({ mutationFn: (id: string) => post(`admin/exercises/${id}/restore`), onSuccess: () => { toast.ok('Exercise restored'); qc.invalidateQueries({ queryKey: ['exercises'] }); }, onError: toast.error });

  const openNew = () => { setEditing(null); setOpen(true); };
  return (
    <>
      <PageHeader title="Exercises" note="Your library. Paste a YouTube link and clients see the demo right inside their workout." actions={<button className="btn btn-primary" onClick={openNew}>Add an exercise</button>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="input max-w-xs" type="search" placeholder="Search exercises" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search exercises" />
        <select className="input max-w-[12rem]" value={group} onChange={(e) => { setGroup(e.target.value); setPage(1); }} aria-label="Muscle group"><option value="">All muscle groups</option>{MUSCLE_GROUPS.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}</select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setPage(1); }} /> Show archived</label>
      </div>
      {q.isError ? <ErrorNote error={q.error} retry={() => q.refetch()} /> : (
        <div className="panel overflow-x-auto">
          {q.isLoading ? <LoadingRows /> : q.data && q.data.items.length === 0 ? (
            <Empty title={debounced || group ? 'No exercises match' : 'Your library is empty'} action={!debounced && !group ? <button className="btn btn-primary" onClick={openNew}>Add the first exercise</button> : undefined}>{debounced || group ? 'Try a different search.' : 'Add the movements you program most. You pick from this list when building a program.'}</Empty>
          ) : (
            <table className="ledger">
              <thead><tr><th>Exercise</th><th>Muscle group</th><th>Equipment</th><th>Video</th><th /></tr></thead>
              <tbody>{q.data?.items.map((e) => (
                <tr key={e.id} className="row-link" onClick={() => { setEditing(e); setOpen(true); }}>
                  <td><span className={`font-semibold ${e.archivedAt ? 'faint' : ''}`}>{e.name}</span>{e.archivedAt ? <span className="ml-2"><Chip>Archived</Chip></span> : null}</td>
                  <td>{titleCase(e.muscleGroup)}</td><td className="muted">{e.equipment ?? ''}</td>
                  <td>{e.thumbnailUrl ? <img src={e.thumbnailUrl} alt="" className="h-9 w-16 rounded-[4px] object-cover" /> : <span className="faint text-sm">None</span>}</td>
                  <td className="num">{e.archivedAt ? <button className="btn btn-text" onClick={(ev) => { ev.stopPropagation(); restore.mutate(e.id); }}>Restore</button> : null}</td>
                </tr>))}</tbody>
            </table>
          )}
          {q.data ? <Pager page={q.data.meta.page} totalPages={q.data.meta.totalPages} onPage={setPage} /> : null}
        </div>
      )}
      <ExerciseSheet exercise={editing} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
