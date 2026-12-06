'use client';

import Link from 'next/link';
import { BrandMark } from '@/components/brand-mark';

export default function OfflinePage() {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-paper px-6 py-12 text-ink">
      <div className="panel w-full max-w-md p-7 text-center">
        <div className="mx-auto mb-5 flex justify-center">
          <BrandMark className="h-12 w-12 rounded-2xl" />
        </div>
        <h1 className="page-title text-[1.6rem]">You&apos;re offline</h1>
        <p className="muted mt-2.5 text-sm leading-relaxed">
          Fit N Track needs an internet connection to load your workouts, monthly check-ins, and progress securely. Private client records are not cached offline.
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn btn-primary"
          >
            Try again
          </button>
          <Link href="/login" className="btn btn-quiet">
            Go to Sign In
          </Link>
        </div>
      </div>
    </main>
  );
}
