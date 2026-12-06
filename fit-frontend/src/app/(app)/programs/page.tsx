'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useToast } from '@/components/toast';
import { Chip, ConfirmSheet, Empty, ErrorNote, LoadingRows, PageHeader, Pager } from '@/components/ui';
import { apiPage, del, post } from '@/lib/api';
import { fmtDay } from '@/lib/format';
import type { ProgramSummary } from '@/lib/types';

export default function ProgramsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [archived, setArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<ProgramSummary | null>(null);
  const [hasDraft, setHasDraft] = useState(false);

  useEffect(() => {
    try {
      setHasDraft(Boolean(window.localStorage.getItem('fitntrack:program-draft:new')));
    } catch {
      setHasDraft(false);
    }
  }, []);

  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1); }, 250); return () => clearTimeout(t); }, [search]);
  const q = useQuery({ queryKey: ['programs', debounced, archived, page], queryFn: () => apiPage<ProgramSummary>('admin/programs', { search: debounced, includeArchived: archived || undefined, page, pageSize: 20 }), placeholderData: (p) => p });

  const remove = useMutation({
    mutationFn: (id: string) => del(`admin/programs/${id}`),
    onSuccess: () => {
      toast.ok('Program removed from library');
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ['programs'] });
    },
    onError: toast.error,
  });

  const restore = useMutation({
    mutationFn: (id: string) => post(`admin/programs/${id}/restore`),
    onSuccess: () => {
      toast.ok('Program restored');
      qc.invalidateQueries({ queryKey: ['programs'] });
    },
    onError: toast.error,
  });

  return (
    <>
      <PageHeader
        title="Programs"
        note="Reusable templates. Assigning one gives the client their own snapshot copy, so editing a template never breaks an active client."
        actions={<Link href="/programs/new" className="btn btn-primary">{hasDraft ? 'Resume draft' : '+ New program'}</Link>}
      />

      {hasDraft ? (
        <div className="panel mb-6 flex flex-wrap items-center justify-between gap-3 border-amber-300 bg-amber-50/70 px-4 py-3 text-sm">
          <span>You have an unfinished new program draft saved locally.</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={() => {
                try { window.localStorage.removeItem('fitntrack:program-draft:new'); } catch {}
                setHasDraft(false);
              }}
            >
              Discard draft
            </button>
            <Link href="/programs/new" className="btn btn-primary btn-sm">Resume draft</Link>
          </div>
        </div>
      ) : null}

      <div className="panel mb-6 flex flex-wrap items-center justify-between gap-3 p-3.5">
        <input className="input max-w-xs" type="search" placeholder="Search programs" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search programs" />
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-ink-2">
          <input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setPage(1); }} /> Show archived
        </label>
      </div>

      {q.isError ? <ErrorNote error={q.error} retry={() => q.refetch()} /> : q.isLoading ? (
        <div className="panel"><LoadingRows /></div>
      ) : q.data && q.data.items.length === 0 ? (
        <div className="panel">
          <Empty title={debounced ? 'No programs match' : 'No programs yet'} action={!debounced ? <Link href="/programs/new" className="btn btn-primary">Build your first program</Link> : undefined}>
            {debounced ? 'Try a different search.' : 'Add exercises first, then build a program from them.'}
          </Empty>
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {q.data?.items.map((p) => (
              <div
                key={p.id}
                className="panel flex flex-col justify-between p-5 transition-all hover:border-blue/60 hover:shadow-md"
              >
                <Link href={`/programs/${p.id}`} className="group block">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <h2 className="text-lg font-bold leading-snug text-ink group-hover:text-blue">{p.name}</h2>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Chip tone="blue">v{p.version}</Chip>
                      {p.archivedAt ? <Chip>Archived</Chip> : null}
                    </div>
                  </div>
                  <p className="line-clamp-2 text-sm text-ink-2">{p.goal || 'Training program template'}</p>
                  <div className="mt-4 flex items-center justify-between text-xs font-semibold text-ink-2">
                    <div className="flex items-center gap-4">
                      <span><strong className="text-ink">{p._count.days}</strong> {p._count.days === 1 ? 'day' : 'days'}</span>
                      <span><strong className="text-ink">{p._count.snapshots}</strong> {p._count.snapshots === 1 ? 'client' : 'clients'}</span>
                    </div>
                    <span className="faint">{fmtDay(p.updatedAt)}</span>
                  </div>
                </Link>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-rule pt-3.5">
                  <Link href={`/programs/${p.id}`} className="btn btn-quiet btn-sm">Edit</Link>
                  {p.archivedAt ? (
                    <button type="button" className="btn btn-text btn-sm" disabled={restore.isPending} onClick={() => restore.mutate(p.id)}>
                      Restore
                    </button>
                  ) : (
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteTarget(p)}>
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {q.data && q.data.meta.totalPages > 1 ? (
            <div className="panel mt-5">
              <Pager page={q.data.meta.page} totalPages={q.data.meta.totalPages} onPage={setPage} />
            </div>
          ) : null}
        </>
      )}

      <ConfirmSheet
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.name ?? 'program'}?`}
        confirmLabel="Delete program"
        danger
        busy={remove.isPending}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
        body="It will be removed from your active library. Clients already training on this template keep their own plan copies, and you can restore it anytime under Show archived."
      />
    </>
  );
}
