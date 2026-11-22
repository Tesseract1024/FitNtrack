'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AssignedClients, FormEditor } from '@/components/form-editor';
import { ErrorNote, LoadingRows, PageHeader, Tabs } from '@/components/ui';
import { get } from '@/lib/api';
import type { CheckinTemplate } from '@/lib/types';

export default function FormPage() {
  const { id } = useParams<{ id: string }>();
  const [tab, setTab] = useState<'questions' | 'clients'>('questions');
  const q = useQuery({ queryKey: ['checkin-template', id], queryFn: () => get<CheckinTemplate>(`admin/checkins/templates/${id}`), retry: false });
  return (
    <>
      <Link href="/checkins?tab=forms" className="btn btn-text -ml-2 mb-3">All forms</Link>
      {q.isError ? <ErrorNote error={q.error} retry={() => q.refetch()} /> : !q.data ? <LoadingRows /> : (
        <>
          <PageHeader title={q.data.name} />
          <Tabs value={tab} onChange={setTab} items={[{ id: 'questions', label: 'Questions' }, { id: 'clients', label: 'Who gets it' }]} />
          {tab === 'questions' ? <FormEditor template={q.data} /> : <AssignedClients template={q.data} />}
        </>
      )}
    </>
  );
}
