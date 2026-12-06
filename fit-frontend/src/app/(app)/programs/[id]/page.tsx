'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { AssignSheet } from '@/components/assign-sheet';
import { DiffView } from '@/components/diff-view';
import { ProgramEditor } from '@/components/program-editor';
import { useToast } from '@/components/toast';
import { Chip, ConfirmSheet, Empty, ErrorNote, LoadingRows, PageHeader, Sheet, Skeleton, Tabs } from '@/components/ui';
import { del, get, post } from '@/lib/api';
import { fmtDayYear, relativeTime } from '@/lib/format';
import type { ProgramDetail, ProgramDiff, PushResult, UsageRow } from '@/lib/types';

function Usage({ program }: { program: ProgramDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<UsageRow | null>(null);
  const [result, setResult] = useState<PushResult | null>(null);
  const [confirm, setConfirm] = useState(false);

  const usage = useQuery({ queryKey: ['usage', program.id], queryFn: () => get<UsageRow[]>(`admin/programs/${program.id}/usage`) });
  const diff = useQuery({ queryKey: ['push-preview', program.id, preview?.plan.id], queryFn: () => get<ProgramDiff>(`admin/programs/${program.id}/push-preview/${preview!.plan.id}`), enabled: !!preview });

  const push = useMutation({
    mutationFn: (v: { ids: string[]; force: boolean }) => post<PushResult>(`admin/programs/${program.id}/push`, { clientIds: v.ids, acknowledgeOverwrite: v.force }),
    onSuccess: (r) => { setResult(r); setSel(new Set()); setConfirm(false); setPreview(null); for (const k of ['usage', 'client-program', 'client-schedule', 'client-overview', 'tracker']) qc.invalidateQueries({ queryKey: [k] }); },
    onError: toast.error,
  });

  const rows = usage.data ?? [];
  const pending = rows.filter((r) => r.contentDiffers);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const state = (r: UsageRow) => !r.contentDiffers ? <Chip tone="green">Matches template</Chip> : r.plan.locallyEditedAt ? <Chip tone="red">Edited for this client</Chip> : <Chip tone="yellow">Behind template</Chip>;

  return (
    <>
      <p className="muted mb-4 max-w-[62ch] text-sm">Each client trains on their own copy. When you change this template, nobody is updated until you push the change to them here. You see exactly what would change first.</p>
      <div className="panel overflow-x-auto">
        {usage.isLoading ? <LoadingRows rows={3} /> : usage.isError ? <div className="p-3"><ErrorNote error={usage.error} /></div> : rows.length === 0 ? (
          <Empty title="Nobody is on this template yet">Assign it to a client and they show up here.</Empty>
        ) : (
          <table className="ledger">
            <thead><tr><th className="w-8" /><th>Client</th><th>Their copy</th><th>Status</th><th>What would change</th><th /></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.assignmentId}>
                <td>{r.contentDiffers ? <input type="checkbox" aria-label={`Select ${r.client.fullName}`} checked={sel.has(r.client.id)} onChange={() => toggle(r.client.id)} /> : null}</td>
                <td><Link href={`/clients/${r.client.id}`} className="font-semibold hover:underline">{r.client.fullName}</Link><span className="faint block text-[0.82rem]">Started {fmtDayYear(r.startDate)}</span></td>
                <td className="muted whitespace-nowrap">Version {r.sourceVersion ?? '?'} of {program.version}{r.plan.locallyEditedAt ? <span className="faint block text-[0.82rem]">Edited {relativeTime(r.plan.locallyEditedAt)}</span> : null}</td>
                <td>{state(r)}</td>
                <td className="muted max-w-[22rem] text-sm">{r.contentDiffers ? r.pendingChanges : ''}</td>
                <td className="num">{r.contentDiffers ? <button className="btn btn-text" onClick={() => setPreview(r)}>Preview</button> : null}</td>
              </tr>))}</tbody>
          </table>
        )}
      </div>
      {pending.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button className="btn btn-primary" disabled={sel.size === 0} onClick={() => setConfirm(true)}>Push to {sel.size || ''} {sel.size === 1 ? 'client' : 'clients'}</button>
          <button className="btn btn-text" onClick={() => setSel(new Set(pending.map((r) => r.client.id)))}>Select everyone who is behind</button>
        </div>
      ) : null}

      <Sheet open={!!preview} onClose={() => setPreview(null)} wide title={preview ? `Changes for ${preview.client.fullName}` : ''}
        footer={preview ? <><button className="btn btn-quiet" onClick={() => setPreview(null)}>Close</button>
          <button className="btn btn-primary" disabled={push.isPending} onClick={() => push.mutate({ ids: [preview.client.id], force: false })}>Push to {preview.client.fullName.split(' ')[0]}</button></> : undefined}>
        {preview?.plan.locallyEditedAt ? <p className="mb-4 rounded-[var(--radius-control)] bg-yellow-tint px-3 py-2 text-sm">You edited this plan for {preview.client.fullName.split(' ')[0]} after assigning it. A normal push skips it. Use the overwrite option after the push if you want to replace their edits.</p> : null}
        {diff.isLoading ? <LoadingRows rows={4} /> : diff.isError ? <ErrorNote error={diff.error} /> : diff.data ? <DiffView diff={diff.data} /> : null}
      </Sheet>

      <ConfirmSheet open={confirm} onClose={() => setConfirm(false)} title={`Push to ${sel.size} ${sel.size === 1 ? 'client' : 'clients'}?`} confirmLabel="Push changes" busy={push.isPending} onConfirm={() => push.mutate({ ids: [...sel], force: false })}
        body="Their plans are replaced with the current template. Anyone whose plan you edited by hand is skipped, and you can decide about them next." />

      <Sheet open={!!result} onClose={() => setResult(null)} title="Push finished" footer={<button className="btn btn-primary" onClick={() => setResult(null)}>Done</button>}>
        {result ? (
          <div className="space-y-5 text-sm">
            {result.updated.length ? <div><p className="mb-1 font-semibold">Updated ({result.updated.length})</p><ul className="muted space-y-0.5">{result.updated.map((r) => <li key={r.planId}>{r.fullName}</li>)}</ul></div> : null}
            {result.unchanged.length ? <div><p className="mb-1 font-semibold">Already up to date ({result.unchanged.length})</p><ul className="muted space-y-0.5">{result.unchanged.map((r) => <li key={r.planId}>{r.fullName}</li>)}</ul></div> : null}
            {result.blocked.length ? (
              <div className="rounded-[var(--radius-control)] bg-yellow-tint p-3.5">
                <p className="mb-1 font-semibold">Skipped because you edited their plan ({result.blocked.length})</p>
                <ul className="mb-3 space-y-0.5">{result.blocked.map((r) => <li key={r.planId}>{r.fullName}</li>)}</ul>
                <button className="btn btn-danger btn-sm" disabled={push.isPending} onClick={() => push.mutate({ ids: result.blocked.map((b) => b.clientId), force: true })}>Overwrite their edits</button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Sheet>
    </>
  );
}

export default function ProgramPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<'plan' | 'clients'>('plan');
  const [assign, setAssign] = useState(false);
  const [archive, setArchive] = useState(false);

  const q = useQuery({ queryKey: ['program', id], queryFn: () => get<ProgramDetail>(`admin/programs/${id}`), retry: false });
  const p = q.data;
  const done = () => { for (const k of ['programs', 'program']) qc.invalidateQueries({ queryKey: [k] }); };

  const duplicate = useMutation({ mutationFn: () => post<ProgramDetail>(`admin/programs/${id}/save-as-template`, {}), onSuccess: (n) => { toast.ok('Saved to your library as a template'); done(); router.push(`/programs/${n.id}`); }, onError: toast.error });
  const archiveIt = useMutation({ mutationFn: () => del(`admin/programs/${id}`), onSuccess: () => { toast.ok('Program deleted'); done(); router.replace('/programs'); }, onError: toast.error });
  const restore = useMutation({ mutationFn: () => post(`admin/programs/${id}/restore`), onSuccess: () => { toast.ok('Program restored'); done(); }, onError: toast.error });

  if (q.isError) return <><Link href="/programs" className="btn btn-text -ml-2 mb-3">All programs</Link><ErrorNote error={q.error} retry={() => q.refetch()} /></>;
  const isTemplate = p?.kind === 'TEMPLATE';

  return (
    <>
      <Link href={p?.client ? `/clients/${p.client.id}?tab=training` : '/programs'} className="btn btn-text -ml-2 mb-3">{p?.client ? `Back to ${p.client.fullName}` : 'All programs'}</Link>
      {!p ? <div className="mb-8 space-y-3"><Skeleton className="h-9 w-72" /><Skeleton className="h-4 w-96" /></div> : (
        <PageHeader
          title={p.name}
          note={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {isTemplate ? <Chip tone="blue">Template, version {p.version}</Chip> : <Chip tone="yellow">Plan for {p.client?.fullName}</Chip>}
            {p.archivedAt ? <Chip>Archived</Chip> : null}
            {p.sourceTemplate ? <span>Copied from <Link className="text-blue hover:underline" href={`/programs/${p.sourceTemplate.id}`}>{p.sourceTemplate.name}</Link>, version {p.sourceVersion}</span> : null}
            {p.locallyEditedAt ? <span className="faint">Edited for this client {relativeTime(p.locallyEditedAt)}</span> : null}
          </span>}
          actions={<>
            {isTemplate && !p.archivedAt ? <button className="btn btn-primary" onClick={() => setAssign(true)}>Assign to a client</button> : null}
            {!isTemplate ? <button className="btn btn-quiet" disabled={duplicate.isPending} onClick={() => duplicate.mutate()}>Save as template</button> : <button className="btn btn-quiet" disabled={duplicate.isPending} onClick={() => duplicate.mutate()}>Duplicate</button>}
            {p.archivedAt ? <button className="btn btn-quiet" onClick={() => restore.mutate()}>Restore</button> : isTemplate ? <button className="btn btn-danger" onClick={() => setArchive(true)}>Delete</button> : null}
          </>}
        />
      )}
      {p && isTemplate ? <Tabs value={tab} onChange={setTab} items={[{ id: 'plan', label: 'Plan' }, { id: 'clients', label: 'Clients on this template', count: p._count.assignments }]} /> : null}
      {!p ? <LoadingRows /> : tab === 'plan' || !isTemplate ? <ProgramEditor program={p} clientName={p.client?.fullName} /> : <Usage program={p} />}

      {p ? <AssignSheet open={assign} onClose={() => setAssign(false)} programId={p.id} programName={p.name} /> : null}
      <ConfirmSheet open={archive} onClose={() => setArchive(false)} title="Delete this template?" confirmLabel="Delete program" danger busy={archiveIt.isPending} onConfirm={() => archiveIt.mutate()}
        body="It leaves your active library. Clients already training on it keep their own copies and are not affected. You can restore it later from Show archived." />
    </>
  );
}
