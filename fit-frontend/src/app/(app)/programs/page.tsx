'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Chip, Empty, ErrorNote, LoadingRows, PageHeader, Pager } from '@/components/ui';
import { apiPage } from '@/lib/api';
import { fmtDay } from '@/lib/format';
import type { ProgramSummary } from '@/lib/types';

export default function ProgramsPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [archived, setArchived] = useState(false);
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1); }, 250); return () => clearTimeout(t); }, [search]);
  const q = useQuery({ queryKey: ['programs', debounced, archived, page], queryFn: () => apiPage<ProgramSummary>('admin/programs', { search: debounced, includeArchived: archived || undefined, page, pageSize: 20 }), placeholderData: (p) => p });

  return (
    <>
      <PageHeader title="Programs" note="Reusable templates. Assigning one gives the client their own copy, so editing a template never changes a program someone is already training." actions={<Link href="/programs/new" className="btn btn-primary">New program</Link>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="input max-w-xs" type="search" placeholder="Search programs" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search programs" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setPage(1); }} /> Show archived</label>
      </div>
      {q.isError ? <ErrorNote error={q.error} retry={() => q.refetch()} /> : (
        <div className="panel overflow-x-auto">
          {q.isLoading ? <LoadingRows /> : q.data && q.data.items.length === 0 ? (
            <Empty title={debounced ? 'No programs match' : 'No programs yet'} action={!debounced ? <Link href="/programs/new" className="btn btn-primary">Build your first program</Link> : undefined}>
              {debounced ? 'Try a different search.' : 'Add exercises first, then build a program from them.'}
            </Empty>
          ) : (
            <table className="ledger">
              <thead><tr><th>Program</th><th className="num">Days</th><th className="num">Version</th><th className="num">Assigned to</th><th>Updated</th></tr></thead>
              <tbody>{q.data?.items.map((p) => (
                <tr key={p.id} className="row-link" onClick={() => router.push(`/programs/${p.id}`)}>
                  <td><Link href={`/programs/${p.id}`} className="font-semibold" onClick={(e) => e.stopPropagation()}>{p.name}</Link>{p.archivedAt ? <span className="ml-2"><Chip>Archived</Chip></span> : null}{p.goal ? <span className="faint block text-[0.82rem]">{p.goal}</span> : null}</td>
                  <td className="num">{p._count.days}</td><td className="num">{p.version}</td><td className="num">{p._count.snapshots}</td><td className="muted whitespace-nowrap">{fmtDay(p.updatedAt)}</td>
                </tr>))}</tbody>
            </table>
          )}
          {q.data ? <Pager page={q.data.meta.page} totalPages={q.data.meta.totalPages} onPage={setPage} /> : null}
        </div>
      )}
    </>
  );
}
