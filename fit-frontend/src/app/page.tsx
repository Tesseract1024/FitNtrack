import Link from 'next/link';
import { BrandMark } from '@/components/brand-mark';
import { HomeNav } from '@/components/home-nav';
import { HeroWorkspaceBento, PortalMatrix } from '@/components/home-showcase';
import { readValidRefreshClaims } from '@/lib/jwt-claims';
import { readTokens } from '@/lib/server-session';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const { refresh } = await readTokens();
  const session = readValidRefreshClaims(refresh);
  const isSignedIn = Boolean(session);
  const role = session?.role ?? null;
  const homeDest = !isSignedIn ? '/login' : role === 'CLIENT' ? '/me' : '/today';
  const homeLabel = !isSignedIn ? 'Sign In' : role === 'CLIENT' ? 'Client Hub' : 'Coach Console';

  const indexRows = role === 'CLIENT'
    ? [
        { num: '01', name: 'Today Hub', desc: 'Scheduled session, training streak, water tracker, and daily habits.', href: '/me' },
        { num: '02', name: 'Workouts & Player', desc: 'Log sets, weights, RPE, watch YouTube demos, and open PDF guides.', href: '/me/workouts' },
        { num: '03', name: 'Check-ins & Feedback', desc: 'Complete monthly forms and read coach replies.', href: '/me/checkins' },
        { num: '04', name: 'Progress & Photos', desc: 'Body weight trends, measurements, and private progress photos.', href: '/me/progress' },
        { num: '05', name: 'Messages', desc: 'Direct 1-on-1 private conversation thread with your coach.', href: '/me/messages' },
        { num: '06', name: 'Profile & Account', desc: 'Update details, switch login ID, or manage your password.', href: '/me/profile' },
      ]
    : [
        { num: '01', name: 'Today & Roster', desc: 'Training status, monthly check-in cadence, quiet alerts, and feed.', href: isSignedIn ? '/today' : '/login' },
        { num: '02', name: 'Clients & Notes', desc: 'Instant client onboarding with WhatsApp share and private coach notes.', href: isSignedIn ? '/clients' : '/login' },
        { num: '03', name: 'Programs & Diff', desc: 'Snapshot templates per client, inspect structural diffs, push safely.', href: isSignedIn ? '/programs' : '/login' },
        { num: '04', name: 'Exercises & Guides', desc: 'Auto-parsed YouTube demos plus 15 MB PDF / Excel attachments.', href: isSignedIn ? '/exercises' : '/login' },
        { num: '05', name: 'Check-ins & Chat', desc: 'Monthly 6-type check-in forms, review queue, and 1-on-1 chat.', href: isSignedIn ? '/checkins' : '/login' },
        { num: '06', name: 'Tracker Matrix', desc: '7/30/90-day adherence ledger, muscle volume sets, and Epley 1RM PRs.', href: isSignedIn ? '/tracker' : '/login' },
      ];

  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="studio-hero-bg pb-16 sm:pb-24">
        <HomeNav isSignedIn={isSignedIn} role={role} homeDest={homeDest} homeLabel={homeLabel} />

        {/* Editorial Centered Hero */}
        <section id="studio" className="mx-auto max-w-6xl px-5 pt-14 sm:px-8 sm:pt-20">
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-rule-strong bg-white/85 px-3.5 py-1 text-xs font-bold text-ink-2 shadow-xs backdrop-blur-sm">
              <span className="h-2 w-2 rounded-full bg-green" />
              <span>Personal Coaching Workspace · Web &amp; Mobile</span>
            </div>

            <h1 className="font-display mt-5 text-[2.45rem] text-ink sm:text-[3.5rem] lg:text-[4.15rem]">
              Coaching precision built for{' '}
              <span className="text-blue">measurable consistency.</span>
            </h1>

            <p className="mx-auto mt-5 max-w-[54ch] text-base leading-relaxed text-ink-2 sm:text-lg">
              Manage personalized workout splits, monthly check-ins, daily habit logs, and direct coaching feedback—synced seamlessly across web and mobile.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={homeDest}
                className="inline-flex h-12 items-center gap-2 rounded-full bg-ink px-7 text-sm font-bold text-white shadow-md hover:bg-blue"
              >
                <span>{isSignedIn ? `Go to ${homeLabel}` : 'Sign In (Coach or Client)'}</span>
                <span aria-hidden>→</span>
              </Link>
              <a
                href="#portals"
                className="inline-flex h-12 items-center rounded-full border border-rule-strong bg-white px-6 text-sm font-bold text-ink hover:bg-surface-2"
              >
                Explore Portals ↓
              </a>
            </div>
          </div>

          <HeroWorkspaceBento isSignedIn={isSignedIn} role={role} homeDest={homeDest} />
        </section>
      </div>

      {/* Section 2: Carbon Bento Capabilities */}
      <section id="bento" className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="rounded-3xl bg-ink p-6 text-white shadow-[0_24px_70px_-24px_rgba(17,18,20,0.5)] sm:p-10">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-widest text-[#ff8d6b]">Complete Coaching Suite</p>
              <h2 className="mt-2 text-2xl font-bold text-white sm:text-3xl">
                Every training and habit workflow in one workspace
              </h2>
            </div>
            <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-neutral-300">
              Coach Portal · Client Hub · Mobile App
            </span>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <article className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 lg:col-span-2">
              <span className="inline-block rounded-full bg-blue/20 px-2.5 py-0.5 text-[0.7rem] font-bold uppercase tracking-wider text-[#ff9d7e]">
                Programs &amp; Media
              </span>
              <h3 className="mt-3 text-xl font-bold text-white">Isolated client training plans with template updates</h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-300">
                Assigning a program gives each client their own editable training plan. Coaches can attach YouTube form videos and 15 MB PDF or spreadsheet guides while keeping custom client adjustments protected.
              </p>
            </article>

            <article className="rounded-2xl border border-white/10 bg-white/[0.04] p-6">
              <span className="inline-block rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[0.7rem] font-bold uppercase tracking-wider text-emerald-300">
                Check-ins
              </span>
              <h3 className="mt-3 text-xl font-bold text-white">Monthly check-in cadence</h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-300">
                Custom 6-question check-in forms run on a monthly schedule, while weight, steps, sleep, and hydration are tracked daily.
              </p>
            </article>

            <article className="rounded-2xl border border-white/10 bg-white/[0.04] p-6">
              <span className="inline-block rounded-full bg-white/10 px-2.5 py-0.5 text-[0.7rem] font-bold uppercase tracking-wider text-neutral-200">
                Privacy
              </span>
              <h3 className="mt-3 text-xl font-bold text-white">Private client spaces</h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-300">
                Every client sees only their own workouts, check-ins, body measurements, messages, and private progress photos.
              </p>
            </article>

            <article className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 lg:col-span-2">
              <span className="inline-block rounded-full bg-blue/20 px-2.5 py-0.5 text-[0.7rem] font-bold uppercase tracking-wider text-[#ff9d7e]">
                Tracker &amp; Analytics
              </span>
              <h3 className="mt-3 text-xl font-bold text-white">7, 30, and 90-day adherence matrix with automatic PR detection</h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-300">
                Inspect every calendar day across completed workouts, skipped days, tonnage load, muscle set totals, and Epley e1RM progression alongside body measurements and private photos.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Section 3: Interactive Coach & Client Portals */}
      <section id="portals" className="mx-auto max-w-6xl px-5 pb-16 sm:px-8 sm:pb-20">
        <PortalMatrix isSignedIn={isSignedIn} role={role} />
      </section>

      {/* Section 4: System Module Directory */}
      <section id="modules" className="border-t border-rule bg-surface py-14 sm:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-widest text-blue-deep">Explore Portals</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                Everything included across Coach &amp; Client views
              </h2>
            </div>
            <Link href={homeDest} className="btn btn-quiet btn-sm">
              {isSignedIn ? `Open ${homeLabel} →` : 'Sign In to Open →'}
            </Link>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {indexRows.map((row) => (
              <Link
                key={row.num}
                href={row.href}
                className="panel group flex flex-col justify-between p-5 hover:border-blue"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-ink-3">{row.num}</span>
                    <span className="text-xs font-bold text-ink-3 group-hover:text-blue">Open →</span>
                  </div>
                  <h3 className="mt-2.5 text-base font-bold text-ink group-hover:text-blue">{row.name}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-2">{row.desc}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Minimal Studio Footer */}
      <footer className="border-t border-rule bg-paper py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 text-sm text-ink-2 sm:px-8">
          <div className="flex items-center gap-3">
            <BrandMark className="h-7 w-7" />
            <span className="font-bold text-ink">Fit N Track</span>
            <span className="hidden text-xs text-ink-3 sm:inline">· Strength &amp; Habit Coaching Platform</span>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-semibold">
            {role === 'CLIENT' ? (
              <>
                <Link href="/me" className="hover:text-ink">Hub</Link>
                <Link href="/me/workouts" className="hover:text-ink">Workouts</Link>
                <Link href="/me/checkins" className="hover:text-ink">Check-ins</Link>
                <Link href="/me/progress" className="hover:text-ink">Progress</Link>
              </>
            ) : (
              <>
                <Link href={homeDest} className="hover:text-ink">{isSignedIn ? 'Today' : 'Sign In'}</Link>
                <Link href={isSignedIn ? '/clients' : '/login'} className="hover:text-ink">Clients</Link>
                <Link href={isSignedIn ? '/programs' : '/login'} className="hover:text-ink">Programs</Link>
                <Link href={isSignedIn ? '/checkins' : '/login'} className="hover:text-ink">Check-ins</Link>
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
