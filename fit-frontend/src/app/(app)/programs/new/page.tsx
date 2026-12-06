'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { ProgramEditor } from '@/components/program-editor';

export default function NewProgramPage() {
  const router = useRouter();
  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => router.push('/programs')}
          className="btn btn-quiet btn-sm"
        >
          ← Back
        </button>
        <Link href="/programs" className="btn btn-text">All programs</Link>
      </div>
      <PageHeader title="New program" note="Build it once as a template, then assign it to as many clients as you like." />
      <ProgramEditor program={null} />
    </>
  );
}
