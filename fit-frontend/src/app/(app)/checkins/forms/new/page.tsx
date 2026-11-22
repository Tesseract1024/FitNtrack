'use client';

import Link from 'next/link';
import { FormEditor } from '@/components/form-editor';
import { PageHeader } from '@/components/ui';

export default function NewFormPage() {
  return (
    <>
      <Link href="/checkins?tab=forms" className="btn btn-text -ml-2 mb-3">All forms</Link>
      <PageHeader title="New check-in form" />
      <FormEditor template={null} />
    </>
  );
}
