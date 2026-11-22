'use client';

import Link from 'next/link';
import { PageHeader } from '@/components/ui';
import { ProgramEditor } from '@/components/program-editor';

export default function NewProgramPage() {
  return (
    <>
      <Link href="/programs" className="btn btn-text -ml-2 mb-3">All programs</Link>
      <PageHeader title="New program" note="Build it once as a template, then assign it to as many clients as you like." />
      <ProgramEditor program={null} />
    </>
  );
}
