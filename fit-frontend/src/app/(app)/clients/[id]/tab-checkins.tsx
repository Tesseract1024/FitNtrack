'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SubmissionSheet } from '@/components/submission-sheet';
import { Chip, Empty, ErrorNote, LoadingRows, Pager } from '@/components/ui';
import { apiPage } from '@/lib/api';
import { fmtDayYear } from '@/lib/format';
import type { Submission } from '@/lib/types';

export function CheckinsTab({ clientId, readOnly = false }: { clientId: string; readOnly?: boolean }) {
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['submissions', 'client', clientId, page], queryFn: () => apiPage<Submission>('admin/checkins/submissions', { clientId, page, pageSize: 15 }), placeholderData: (p) => p });
  return (
    <div className="panel overflow-x-auto">
      {q.isLoading ? <LoadingRows /> : q.isError ? <div className="p-3"><ErrorNote error={q.error} retry={() => q.refetch()} /></div> : q.data && q.data.items.length === 0 ? (
        <Empty title="No check-ins yet">Once the client submits a check-in from the app, it appears here for you to review.</Empty>
      ) : (
        <table className="ledger">
          <thead><tr><th>For</th><th>Form</th><th>Status</th></tr></thead>
          <tbody>{q.data?.items.map((s) => (
            <tr key={s.id} className="row-link" onClick={() => setOpen(s.id)}>
              <td className="whitespace-nowrap font-semibold">{fmtDayYear(s.forDate)}</td><td>{s.template.name}</td>
              <td>{s.reviewedAt ? <Chip tone="green">Reviewed</Chip> : <Chip tone="yellow">Needs review</Chip>}</td>
            </tr>))}</tbody>
        </table>
      )}
      {q.data ? <Pager page={q.data.meta.page} totalPages={q.data.meta.totalPages} onPage={setPage} /> : null}
      <SubmissionSheet id={open} onClose={() => setOpen(null)} readOnly={readOnly} />
    </div>
  );
}
