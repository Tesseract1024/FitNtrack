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
        <div className="panel mb-6 flex flex-wrap items-center justify-between gap-3 border-yellow/40 bg-yellow-tint px-4 py-3 text-sm">
          <span className="font-medium text-ink">You have an unfinished new program draft saved locally.</span>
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
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <input
            className="input w-full sm:w-72"
            type="search"
            placeholder="Search programs…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search programs"
          />
          {(search || archived) ? (
            <button
              type="button"
              className="btn btn-text btn-sm"
              onClick={() => { setSearch(''); setDebounced(''); setArchived(false); setPage(1); }}
            >
              Clear filters
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-4">
          {q.data ? (
            <span className="faint text-xs font-semibold">
              {q.data.meta.total} {q.data.meta.total === 1 ? 'program' : 'programs'}
            </span>
          ) : null}
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-ink-2">
            <input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setPage(1); }} /> Show archived
          </label>
        </div>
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
                  <p className="line-clamp-2 min-h-[2.5rem] text-sm text-ink-2">
                    {p.goal || 'Training program template'}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-[var(--radius-control)] border border-rule bg-surface-2/60 px-2.5 py-1 text-xs font-semibold text-ink-2">
                        <strong className="text-ink">{p._count.days}</strong> {p._count.days === 1 ? 'day' : 'days'}
                      </span>
                      <span
                        className={`rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-semibold ${
                          p._count.snapshots > 0
                            ? 'border-green/25 bg-green-tint text-green'
                            : 'border-rule bg-surface-2/60 text-ink-2'
                        }`}
                      >
                        <strong className={p._count.snapshots > 0 ? 'text-green' : 'text-ink'}>{p._count.snapshots}</strong>{' '}
                        {p._count.snapshots === 1 ? 'client' : 'clients'}
                      </span>
                    </div>
                    <span className="faint text-xs font-medium">Updated {fmtDay(p.updatedAt)}</span>
                  </div>
                </Link>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-rule pt-3.5">
                  <Link href={`/programs/${p.id}`} className="btn btn-quiet btn-sm">Open &amp; edit</Link>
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
