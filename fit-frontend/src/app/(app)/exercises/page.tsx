'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { AssignExerciseSheet } from '@/components/assign-exercise-sheet';
import { useToast } from '@/components/toast';
import { Chip, ConfirmSheet, Empty, ErrorNote, Field, LoadingRows, PageHeader, Pager, Sheet } from '@/components/ui';
import { InlineVideo, VideoDialog, VideoThumb } from '@/components/video';
import { apiPage, del, errorText, patch, post } from '@/lib/api';
import { checkFile, FILE_ACCEPT, fileSize, openExerciseFile, uploadExerciseFile, type AttachmentInput } from '@/lib/exercise-files';
import { titleCase } from '@/lib/format';
import { MUSCLE_GROUPS, type Exercise, type ExerciseFile } from '@/lib/types';
import { youtubeId } from '@/lib/youtube';

type Mode = 'detailed' | 'file';
const CUSTOM_MUSCLE_PREFIX = 'muscle:';
const blank = { name: '', muscleGroup: 'OTHER', customMuscleGroup: '', equipment: '', videoUrl: '', description: '', instructions: '', tags: '' };

function customMuscleFromTags(tags: string[]): string {
  const found = tags.find((t) => t.startsWith(CUSTOM_MUSCLE_PREFIX));
  return found ? found.slice(CUSTOM_MUSCLE_PREFIX.length) : '';
}

function displayMuscleGroup(e: Pick<Exercise, 'muscleGroup' | 'tags'>): string {
  if (e.muscleGroup === 'OTHER') {
    const custom = customMuscleFromTags(e.tags);
    if (custom) return custom;
  }
  return titleCase(e.muscleGroup);
}

function FileIcon({ kind }: { kind: 'pdf' | 'spreadsheet' }) {
  return (
    <span aria-hidden className={`inline-flex h-9 w-9 flex-none items-center justify-center rounded-[8px] text-[0.68rem] font-bold text-white ${kind === 'pdf' ? 'bg-red' : 'bg-green'}`}>
      {kind === 'pdf' ? 'PDF' : 'XLS'}
    </span>
  );
}

/**
 * The exercise's workout guide file. [value]: undefined keeps what is saved,
 * null removes it, an object is a freshly uploaded file.
 */
function AttachmentField({ exerciseId, saved, value, onChange, required, onBusy }: {
  exerciseId?: string;
  saved: ExerciseFile | null;
  value: AttachmentInput | null | undefined;
  onChange: (v: AttachmentInput | null | undefined) => void;
  required?: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const shown: { name: string; sizeBytes: number | null; kind: 'pdf' | 'spreadsheet'; isNew: boolean } | null =
    value ? { name: value.name, sizeBytes: value.sizeBytes, kind: value.mimeType === 'application/pdf' ? 'pdf' : 'spreadsheet', isNew: true }
      : value === undefined && saved ? { ...saved, isNew: false } : null;

  async function pick(file: File | undefined) {
    if (!file) return;
    const problem = checkFile(file);
    if (problem) { setError(problem); return; }
    setError(null);
    setProgress(0);
    onBusy(true);
    try {
      const att = await uploadExerciseFile(file, setProgress);
      onChange(att);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setProgress(null);
      onBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div>
      <p className="label mb-1">Workout guide file{required ? '' : ' (optional)'}</p>
      <input ref={input} type="file" accept={FILE_ACCEPT} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} tabIndex={-1} aria-hidden />
      {progress !== null ? (
        <div className="rounded-[var(--radius-control)] border border-rule p-4">
          <p className="text-sm font-semibold">Uploading… {progress}%</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-blue transition-[width]" style={{ width: `${progress}%` }} /></div>
        </div>
      ) : shown ? (
        <div className="flex items-center gap-3 rounded-[var(--radius-control)] border border-rule p-3">
          <FileIcon kind={shown.kind} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{shown.name}</p>
            <p className="faint text-[0.8rem]">{fileSize(shown.sizeBytes)}{shown.isNew ? ', uploaded. Save to keep it.' : ''}</p>
          </div>
          {!shown.isNew && exerciseId ? (
            <button type="button" className="btn btn-text btn-sm" onClick={() => openExerciseFile(exerciseId).catch((e) => toast.error(e))}>Open</button>
          ) : null}
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => input.current?.click()}>Replace</button>
          <button type="button" className="btn btn-text btn-sm text-red" onClick={() => onChange(saved ? null : undefined)}>Remove</button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0]); }}
          className={`flex w-full flex-col items-center justify-center rounded-[var(--radius-control)] border-2 border-dashed px-4 py-7 text-center ${dragging ? 'border-blue bg-blue-tint' : 'border-rule-strong hover:border-ink-3'}`}
        >
          <span className="font-semibold">Choose a PDF or Excel file</span>
          <span className="faint mt-1 text-[0.82rem]">or drag it here. PDF, .xlsx, .xls or .csv, up to 15 MB.</span>
        </button>
      )}
      {error ? <p role="alert" className="mt-1.5 text-[0.82rem] text-red">{error}</p> : null}
      {value === null && saved ? <p className="mt-1.5 text-[0.82rem] text-red">The file will be removed when you save.</p> : null}
    </div>
  );
}

function ExerciseSheet({ exercise, mode, open, onClose }: { exercise: Exercise | null; mode: Mode; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState(blank);
  const [attachment, setAttachment] = useState<AttachmentInput | null | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setF(
      exercise
        ? {
            name: exercise.name,
            muscleGroup: exercise.muscleGroup,
            customMuscleGroup: customMuscleFromTags(exercise.tags),
            equipment: exercise.equipment ?? '',
            videoUrl: exercise.videoUrl ?? '',
            description: exercise.description ?? '',
            instructions: exercise.instructions ?? '',
            tags: exercise.tags.filter((t) => !t.startsWith(CUSTOM_MUSCLE_PREFIX)).join(', '),
          }
        : blank,
    );
    setAttachment(undefined);
  }, [open, exercise]);

  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const vid = f.videoUrl.trim() ? youtubeId(f.videoUrl) : null;
  const badLink = f.videoUrl.trim() !== '' && !vid;
  const hasFile = attachment ? true : attachment === undefined && !!exercise?.attachment;
  const fileMissing = mode === 'file' && !hasFile;

  const save = useMutation({
    mutationFn: () => {
      const userTags = f.tags
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t && !t.startsWith(CUSTOM_MUSCLE_PREFIX));
      const customTag =
        f.muscleGroup === 'OTHER' && f.customMuscleGroup.trim()
          ? [`${CUSTOM_MUSCLE_PREFIX}${f.customMuscleGroup.trim().slice(0, 23)}`]
          : [];
      const mergedTags = [...customTag, ...userTags].slice(0, 10);
      const body = {
        name: f.name.trim(),
        muscleGroup: f.muscleGroup,
        equipment: f.equipment.trim() || undefined,
        description: f.description.trim() || undefined,
        ...(mode === 'detailed'
          ? { instructions: f.instructions.trim() || undefined, videoUrl: f.videoUrl.trim() || undefined, tags: mergedTags }
          : customTag.length > 0 || (exercise && exercise.tags.some((t) => t.startsWith(CUSTOM_MUSCLE_PREFIX)))
            ? { tags: mergedTags }
            : {}),
        ...(attachment !== undefined ? { attachment } : {}),
      };
      return exercise ? patch(`admin/exercises/${exercise.id}`, body) : post('admin/exercises', body);
    },
    onSuccess: () => { toast.ok(exercise ? 'Exercise saved' : 'Exercise added'); qc.invalidateQueries({ queryKey: ['exercises'] }); qc.invalidateQueries({ queryKey: ['exercise-picker'] }); onClose(); },
    onError: toast.error,
  });
  const remove = useMutation({
    mutationFn: () => del<{ deleted: boolean }>(`admin/exercises/${exercise!.id}`),
    onSuccess: (r) => { toast.ok(r?.deleted ? 'Exercise deleted' : 'Exercise archived. Programs that use it keep working.'); qc.invalidateQueries({ queryKey: ['exercises'] }); qc.invalidateQueries({ queryKey: ['exercise-picker'] }); setConfirmDelete(false); onClose(); },
    onError: toast.error,
  });

  const title = exercise ? 'Edit exercise' : mode === 'file' ? 'Add an exercise from a file' : 'Add a detailed exercise';

  return (
    <>
      <Sheet open={open} onClose={onClose} wide title={title}
        footer={<>
          {exercise ? <button className="btn btn-danger mr-auto" onClick={() => setConfirmDelete(true)}>Delete</button> : null}
          <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!f.name.trim() || badLink || fileMissing || uploading || save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : exercise ? 'Save changes' : 'Add exercise'}</button>
        </>}>
        {mode === 'file' ? (
          <div className="space-y-4">
            <AttachmentField exerciseId={exercise?.id} saved={exercise?.attachment ?? null} value={attachment} onChange={setAttachment} required onBusy={setUploading} />
            <Field label="Name" hint="What clients see in their plan, for example: Hip mobility routine"><input className="input" value={f.name} onChange={set('name')} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Main muscle group"><select className="input" value={f.muscleGroup} onChange={set('muscleGroup')}>{MUSCLE_GROUPS.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}</select></Field>
              <Field label="Equipment" hint="Optional"><input className="input" value={f.equipment} onChange={set('equipment')} /></Field>
            </div>
            {f.muscleGroup === 'OTHER' ? (
              <Field label="Custom muscle group" hint="Optional name shown for this exercise">
                <input className="input" maxLength={23} placeholder="e.g. Hip flexors, Traps, Neck" value={f.customMuscleGroup} onChange={set('customMuscleGroup')} />
              </Field>
            ) : null}
            <Field label="Note for clients" hint="Optional, shown above the file"><input className="input" value={f.description} onChange={set('description')} /></Field>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-[1fr_19rem]">
            <div className="space-y-4">
              <Field label="Name"><input className="input" autoFocus value={f.name} onChange={set('name')} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Main muscle group"><select className="input" value={f.muscleGroup} onChange={set('muscleGroup')}>{MUSCLE_GROUPS.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}</select></Field>
                <Field label="Equipment" hint="For example: barbell, dumbbells"><input className="input" value={f.equipment} onChange={set('equipment')} /></Field>
              </div>
              {f.muscleGroup === 'OTHER' ? (
                <Field label="Custom muscle group" hint="Write any muscle group name (up to 23 characters)">
                  <input className="input" maxLength={23} placeholder="e.g. Hip flexors, Traps, Neck" value={f.customMuscleGroup} onChange={set('customMuscleGroup')} />
                </Field>
              ) : null}
              <Field label="YouTube link" error={badLink ? 'That does not look like a YouTube link.' : undefined} hint="Paste any YouTube link: watch, youtu.be or Shorts."><input className="input" inputMode="url" value={f.videoUrl} onChange={set('videoUrl')} placeholder="https://youtu.be/…" aria-invalid={badLink} /></Field>
              <Field label="Coaching cues" hint="What the client should focus on"><textarea className="input" value={f.instructions} onChange={set('instructions')} /></Field>
              <Field label="Short description"><input className="input" value={f.description} onChange={set('description')} /></Field>
              <Field label="Tags" hint="Separate with commas"><input className="input" value={f.tags} onChange={set('tags')} /></Field>
            </div>
            <div className="space-y-5">
              <div>
                <p className="label mb-1">Video</p>
                {vid ? (
                  <>
                    <InlineVideo key={vid} videoId={vid} title={f.name || 'Exercise video'} />
                    <p className="faint mt-1.5 text-[0.8rem]">Click to play it here. Clients watch it inside the app.</p>
                  </>
                ) : (
                  <div className="faint flex aspect-video items-center justify-center rounded-[var(--radius-control)] border border-dashed border-rule-strong px-4 text-center text-sm">Paste a YouTube link to watch the video here.</div>
                )}
              </div>
              <AttachmentField exerciseId={exercise?.id} saved={exercise?.attachment ?? null} value={attachment} onChange={setAttachment} onBusy={setUploading} />
            </div>
          </div>
        )}
      </Sheet>
      <ConfirmSheet open={confirmDelete} onClose={() => setConfirmDelete(false)} title={`Delete ${exercise?.name}?`} danger confirmLabel="Delete exercise" busy={remove.isPending} onConfirm={() => remove.mutate()}
        body="If any program or logged workout uses this exercise, it is archived instead so nothing breaks. You can restore it later." />
    </>
  );
}

/** "Add an exercise": choose how to describe it. */
function ChooseKind({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (m: Mode) => void }) {
  const option = (m: Mode, title: string, text: string, mark: string) => (
    <button type="button" onClick={() => onPick(m)} className="flex w-full items-start gap-4 rounded-[var(--radius-panel)] border border-rule p-4 text-left hover:border-blue hover:bg-blue-tint/50">
      <span aria-hidden className={`flex h-11 w-11 flex-none items-center justify-center rounded-[10px] text-[0.75rem] font-bold text-white ${m === 'file' ? 'bg-red' : 'bg-blue'}`}>{mark}</span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="muted mt-0.5 block text-sm">{text}</span>
      </span>
    </button>
  );
  return (
    <Sheet open={open} onClose={onClose} title="Add an exercise">
      <div className="space-y-3">
        {option('detailed', 'Detailed exercise', 'Name, muscle group, coaching cues and a YouTube video clients can watch in the app. You can attach a file too.', 'VID')}
        {option('file', 'Upload a PDF or Excel file', 'For routines you already have as a document. Clients open the PDF in the app; spreadsheets download to their phone.', 'PDF')}
      </div>
    </Sheet>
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
  const [mode, setMode] = useState<Mode>('detailed');
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [video, setVideo] = useState<{ id: string; title: string } | null>(null);
  const [assigning, setAssigning] = useState<Exercise | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Exercise | null>(null);

  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1); }, 250); return () => clearTimeout(t); }, [search]);
  const q = useQuery({ queryKey: ['exercises', debounced, group, archived, page], queryFn: () => apiPage<Exercise>('admin/exercises', { search: debounced, muscleGroup: group, includeArchived: archived || undefined, page, pageSize: 20 }), placeholderData: (p) => p });
  const restore = useMutation({ mutationFn: (id: string) => post(`admin/exercises/${id}/restore`), onSuccess: () => { toast.ok('Exercise restored'); qc.invalidateQueries({ queryKey: ['exercises'] }); qc.invalidateQueries({ queryKey: ['exercise-picker'] }); }, onError: toast.error });
  const removeRow = useMutation({
    mutationFn: (id: string) => del<{ deleted: boolean }>(`admin/exercises/${id}`),
    onSuccess: (r) => {
      toast.ok(r?.deleted ? 'Exercise deleted' : 'Exercise archived. Programs that use it keep working.');
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ['exercises'] });
      qc.invalidateQueries({ queryKey: ['exercise-picker'] });
    },
    onError: toast.error,
  });

  const openNew = () => setChoosing(true);
  const startNew = (m: Mode) => { setChoosing(false); setEditing(null); setMode(m); setOpen(true); };
  const edit = (e: Exercise) => { setEditing(e); setMode(e.attachment && !e.youtubeVideoId && !e.instructions ? 'file' : 'detailed'); setOpen(true); };

  return (
    <>
      <PageHeader title="Exercises" note="Your library. Add a YouTube video or a PDF / Excel guide, then add exercises to programs or straight to a client's plan." actions={<button className="btn btn-primary" onClick={openNew}>+ Add an exercise</button>} />
      <div className="panel mb-5 flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <input
            className="input w-full sm:w-72"
            type="search"
            placeholder="Search exercises…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search exercises"
          />
          <select
            className="input w-full sm:w-52"
            value={group}
            onChange={(e) => { setGroup(e.target.value); setPage(1); }}
            aria-label="Muscle group"
          >
            <option value="">All muscle groups</option>
            {MUSCLE_GROUPS.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}
          </select>
          {(search || group || archived) ? (
            <button
              type="button"
              className="btn btn-text btn-sm"
              onClick={() => { setSearch(''); setDebounced(''); setGroup(''); setArchived(false); setPage(1); }}
            >
              Clear filters
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-4">
          {q.data ? (
            <span className="faint text-xs font-semibold">
              {q.data.meta.total} {q.data.meta.total === 1 ? 'exercise' : 'exercises'}
            </span>
          ) : null}
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-ink-2">
            <input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setPage(1); }} /> Show archived
          </label>
        </div>
      </div>
      {q.isError ? <ErrorNote error={q.error} retry={() => q.refetch()} /> : (
        <div className="panel overflow-x-auto">
          {q.isLoading ? <LoadingRows /> : q.data && q.data.items.length === 0 ? (
            <Empty title={debounced || group ? 'No exercises match' : 'Your library is empty'} action={!debounced && !group ? <button className="btn btn-primary" onClick={openNew}>Add the first exercise</button> : undefined}>{debounced || group ? 'Try a different search.' : 'Add the movements you program most. You pick from this list when building a program.'}</Empty>
          ) : (
            <table className="ledger">
              <thead><tr><th>Demo</th><th>Exercise</th><th>Muscle group</th><th>Equipment</th><th className="text-right">Actions</th></tr></thead>
              <tbody>{q.data?.items.map((e) => (
                <tr key={e.id} className="row-link" onClick={() => edit(e)}>
                  <td className="w-[6.5rem]">
                    {e.youtubeVideoId ? (
                      <VideoThumb videoId={e.youtubeVideoId} thumbnailUrl={e.thumbnailUrl} title={e.name} onPlay={() => setVideo({ id: e.youtubeVideoId!, title: e.name })} />
                    ) : e.attachment ? (
                      <button type="button" className="flex items-center" onClick={(ev) => { ev.stopPropagation(); openExerciseFile(e.id).catch((err) => toast.error(err)); }} aria-label={`Open ${e.attachment.name}`}>
                        <FileIcon kind={e.attachment.kind} />
                      </button>
                    ) : (
                      <span className="inline-flex h-10 w-16 items-center justify-center rounded-[8px] border border-rule bg-surface-2 text-xs font-semibold text-ink-3">
                        No media
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`font-semibold ${e.archivedAt ? 'faint' : 'text-ink'}`}>{e.name}</span>
                      {e.archivedAt ? <Chip>Archived</Chip> : null}
                      {e.attachment && e.youtubeVideoId ? (
                        <Chip tone="blue">+ {e.attachment.kind === 'pdf' ? 'PDF' : 'Sheet'}</Chip>
                      ) : null}
                    </div>
                    {e.description ? (
                      <p className="muted mt-0.5 line-clamp-1 max-w-md text-xs">{e.description}</p>
                    ) : null}
                  </td>
                  <td><Chip>{displayMuscleGroup(e)}</Chip></td>
                  <td className="muted text-sm">{e.equipment || <span className="faint">—</span>}</td>
                  <td className="num whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-2">
                      {e.archivedAt ? (
                        <button type="button" className="btn btn-text btn-sm" onClick={(ev) => { ev.stopPropagation(); restore.mutate(e.id); }}>Restore</button>
                      ) : (
                        <>
                          <button type="button" className="btn btn-quiet btn-sm" onClick={(ev) => { ev.stopPropagation(); setAssigning(e); }}>Add to client</button>
                          <button type="button" className="btn btn-quiet btn-sm" onClick={(ev) => { ev.stopPropagation(); edit(e); }}>Edit</button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={(ev) => { ev.stopPropagation(); setDeleteTarget(e); }}>Delete</button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>))}</tbody>
            </table>
          )}
          {q.data ? <Pager page={q.data.meta.page} totalPages={q.data.meta.totalPages} onPage={setPage} /> : null}
        </div>
      )}
      <ChooseKind open={choosing} onClose={() => setChoosing(false)} onPick={startNew} />
      <ExerciseSheet exercise={editing} mode={mode} open={open} onClose={() => setOpen(false)} />
      <VideoDialog video={video} onClose={() => setVideo(null)} />
      <AssignExerciseSheet exercise={assigning} onClose={() => setAssigning(null)} />
      <ConfirmSheet
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.name ?? 'exercise'}?`}
        danger
        confirmLabel="Delete exercise"
        busy={removeRow.isPending}
        onConfirm={() => deleteTarget && removeRow.mutate(deleteTarget.id)}
        body="If any program or logged workout uses this exercise, it is archived instead so nothing breaks. You can restore it later."
      />
    </>
  );
}
