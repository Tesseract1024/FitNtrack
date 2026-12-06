'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { FrequencyChip } from '@/components/form-editor';
import { SubmissionSheet } from '@/components/submission-sheet';
import { useToast } from '@/components/toast';
import { Chip, Empty, ErrorNote, LoadingRows, PageHeader, Pager, Tabs } from '@/components/ui';
import { apiPage, get, patch } from '@/lib/api';
import { fmtDay, relativeTime } from '@/lib/format';
import type { CheckinTemplate, Submission } from '@/lib/types';

type TabId = 'review' | 'all' | 'forms';

function SubmissionList({ unreviewed }: { unreviewed: boolean }) {
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['submissions', unreviewed, page], queryFn: () => apiPage<Submission>('admin/checkins/submissions', { unreviewed: unreviewed || undefined, page, pageSize: 20 }), placeholderData: (p) => p });
  return (
    <div className="panel overflow-x-auto">
      {q.isLoading ? <LoadingRows /> : q.isError ? <div className="p-3"><ErrorNote error={q.error} retry={() => q.refetch()} /></div> : q.data && q.data.items.length === 0 ? (
        <Empty title={unreviewed ? 'Everything is reviewed' : 'No check-ins yet'}>{unreviewed ? 'New check-ins from your clients show up here.' : 'Clients submit check-ins from the app.'}</Empty>
      ) : (
        <table className="ledger">
          <thead><tr><th>Client</th><th>Form</th><th>For</th><th>Submitted</th><th>Status</th></tr></thead>
          <tbody>{q.data?.items.map((s) => (
            <tr key={s.id} className="row-link" onClick={() => setOpen(s.id)}>
              <td className="font-semibold">{s.client.fullName}</td><td>{s.template.name}</td><td className="whitespace-nowrap">{fmtDay(s.forDate)}</td>
              <td className="muted whitespace-nowrap">{relativeTime(s.submittedAt)}</td>
              <td>{s.reviewedAt ? <Chip tone="green">Reviewed</Chip> : <Chip tone="yellow">Needs review</Chip>}</td>
            </tr>))}</tbody>
        </table>
      )}
      {q.data ? <Pager page={q.data.meta.page} totalPages={q.data.meta.totalPages} onPage={setPage} /> : null}
      <SubmissionSheet id={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function Forms() {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [showInactive, setShowInactive] = useState(false);
  const q = useQuery({
    queryKey: ['checkin-templates', showInactive],
    queryFn: () => get<CheckinTemplate[]>('admin/checkins/templates', showInactive ? { includeInactive: true } : undefined),
  });
  const reactivate = useMutation({
    mutationFn: (id: string) => patch(`admin/checkins/templates/${id}`, { isActive: true }),
    onSuccess: () => {
      toast.ok('Form reactivated');
      qc.invalidateQueries({ queryKey: ['checkin-templates'] });
    },
    onError: toast.error,
  });

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-ink-2">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Show inactive forms
        </label>
      </div>
      <div className="panel overflow-x-auto">
        {q.isLoading ? <LoadingRows rows={3} /> : q.isError ? <div className="p-3"><ErrorNote error={q.error} retry={() => q.refetch()} /></div> : q.data && q.data.length === 0 ? (
          <Empty title="No forms yet" action={<Link href="/checkins/forms/new" className="btn btn-primary">Create a form</Link>}>A form is the set of questions clients answer each week or month.</Empty>
        ) : (
          <table className="ledger">
            <thead><tr><th>Form</th><th>How often</th><th className="num">Questions</th><th>Given to</th><th className="num">Submitted</th><th /></tr></thead>
            <tbody>{q.data?.map((t) => (
              <tr key={t.id} className="row-link" onClick={() => router.push(`/checkins/forms/${t.id}`)}>
                <td>
                  <div className="flex items-center gap-2">
                    <Link href={`/checkins/forms/${t.id}`} className="font-semibold" onClick={(e) => e.stopPropagation()}>{t.name}</Link>
                    {!t.isActive ? <Chip>Inactive</Chip> : null}
                  </div>
                </td>
                <td><FrequencyChip t={t} /></td><td className="num">{t.questions.length}</td>
                <td>{t.isDefault ? 'Every client' : `${t._count.assignments} ${t._count.assignments === 1 ? 'client' : 'clients'}`}</td><td className="num">{t._count.submissions}</td>
                <td className="num" onClick={(e) => e.stopPropagation()}>
                  {!t.isActive ? (
                    <button type="button" className="btn btn-quiet btn-sm" disabled={reactivate.isPending} onClick={() => reactivate.mutate(t.id)}>
                      Reactivate
                    </button>
                  ) : null}
                </td>
              </tr>))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const tab = (sp.get('tab') as TabId) || 'review';
  const count = useQuery({ queryKey: ['overview'], queryFn: () => get<{ reviewQueue: number }>('admin/dashboard/overview'), staleTime: 30_000 });
  return (
    <>
      <PageHeader title="Check-ins" note="Review what your clients send in, reply, and decide which questions they answer."
        actions={tab === 'forms' ? <Link href="/checkins/forms/new" className="btn btn-primary">New form</Link> : undefined} />
      <Tabs<TabId> value={tab} onChange={(t) => router.replace(`/checkins?tab=${t}`, { scroll: false })} items={[{ id: 'review', label: 'To review', count: count.data?.reviewQueue }, { id: 'all', label: 'All check-ins' }, { id: 'forms', label: 'Forms' }]} />
      {tab === 'forms' ? <Forms /> : <SubmissionList key={tab} unreviewed={tab === 'review'} />}
    </>
  );
}

export default function CheckinsPage() { return <Suspense><Inner /></Suspense>; }
