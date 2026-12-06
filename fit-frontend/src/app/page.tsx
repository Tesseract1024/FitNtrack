import Link from 'next/link';
import { BrandMark } from '@/components/brand-mark';
import { HomeNav } from '@/components/home-nav';
import { HeroWorkspaceBento, PortalMatrix, WorkflowExplorer } from '@/components/home-showcase';
import { readValidRefreshClaims } from '@/lib/jwt-claims';
import { readTokens } from '@/lib/server-session';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const { refresh } = await readTokens();
  const session = readValidRefreshClaims(refresh);
  const isSignedIn = Boolean(session);
  const role = session?.role ?? null;
  const homeDest = !isSignedIn ? '/login' : role === 'CLIENT' ? '/me' : '/today';
  const homeLabel = !isSignedIn ? 'Sign In' : role === 'CLIENT' ? 'Client Hub' : 'Coach Portal';

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Dark Athletic Hero */}
      <div className="relative flex min-h-[520px] flex-col justify-between overflow-hidden bg-[#121317] text-white sm:min-h-[600px] lg:min-h-[100dvh]">
        {/* Background Athlete Photography + Smooth Charcoal Fade */}
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <img
            src="/icons/hero-athlete.jpg"
            alt=""
            className="h-full w-full object-cover object-[22%_top] opacity-85 sm:object-[18%_center] lg:object-left"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#121317]/70 to-[#121317] lg:via-[#121317]/60" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#121317] via-transparent to-[#121317]/65" />
        </div>

        <HomeNav isSignedIn={isSignedIn} role={role} homeDest={homeDest} homeLabel={homeLabel} />

        <section id="studio" className="relative z-10 flex w-full flex-1 items-end px-3 pt-6 pb-6 sm:px-8 sm:pt-10 sm:pb-10 lg:px-14 lg:pt-14 lg:pb-16">
          <div className="mx-auto grid w-full max-w-[90rem] grid-cols-12 items-end gap-3 sm:gap-6 lg:gap-10">
            {/* Left: Floating Performance Telemetry Cards over Athlete Photo */}
            <div className="col-span-5 grid min-w-0 grid-cols-1 gap-2 sm:col-span-6 sm:grid-cols-2 sm:gap-3 lg:col-span-5 lg:max-w-[520px] lg:gap-4">
              {/* Card 1: Varied Training Dual-Wave Chart */}
              <div className="min-w-0 rounded-xl border border-white/10 bg-[#181920]/85 p-2.5 shadow-[0_20px_50px_-15px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:rounded-2xl sm:p-4 lg:p-5">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[0.54rem] font-extrabold uppercase tracking-[0.08em] text-neutral-200 sm:text-[0.65rem] lg:text-[0.72rem] lg:tracking-[0.12em]">
                    Varied Training
                  </span>
                  <span className="shrink-0 rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[0.52rem] font-bold text-neutral-200 sm:text-[0.62rem] lg:px-2 lg:text-[0.68rem]">
                    +25%
                  </span>
                </div>

                <div className="mt-2 sm:mt-3 lg:mt-4">
                  <svg viewBox="0 0 220 76" className="h-10 w-full overflow-visible sm:h-14 lg:h-20" fill="none">
                    <line x1="0" y1="38" x2="220" y2="38" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
                    <path
                      d="M4 54 C36 22, 62 18, 92 42 C118 62, 146 16, 176 34 C194 45, 206 44, 216 32"
                      stroke="#8b5cf6"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                    <path
                      d="M4 40 C34 14, 62 46, 94 36 C122 28, 148 12, 178 24 C196 31, 206 20, 216 14"
                      stroke="#ff5a26"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-1 text-[0.5rem] font-bold uppercase tracking-wider text-neutral-400 sm:mt-2 sm:text-[0.58rem] lg:text-[0.65rem]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ff5a26] lg:h-2 lg:w-2" />
                    Progress
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#8b5cf6] lg:h-2 lg:w-2" />
                    Old Habits
                  </span>
                </div>
              </div>

              {/* Card 2: Training Intensity Ring */}
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-white/10 bg-[#181920]/85 p-2.5 shadow-[0_20px_50px_-15px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:rounded-2xl sm:p-4 lg:p-5">
                <span className="text-center text-[0.54rem] font-extrabold uppercase tracking-[0.08em] text-neutral-200 sm:text-[0.65rem] lg:text-[0.72rem] lg:tracking-[0.12em]">
                  Training Intensity
                </span>

                <div className="my-1.5 flex items-center justify-center sm:my-2 lg:my-3">
                  <div className="relative flex h-12 w-12 items-center justify-center sm:h-16 sm:w-16 lg:h-24 lg:w-24">
                    <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                      <circle cx="50" cy="50" r="40" stroke="rgba(255,255,255,0.1)" strokeWidth="7" fill="none" />
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        stroke="#8b5cf6"
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray="251.3"
                        strokeDashoffset="20.1"
                        fill="none"
                      />
                    </svg>
                    <span className="absolute text-sm font-extrabold tracking-tight text-white sm:text-base lg:text-2xl">
                      92<span className="text-[0.52rem] font-bold text-neutral-400 sm:text-[0.65rem] lg:text-xs">%</span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1 text-[0.5rem] font-bold uppercase tracking-wider text-neutral-400 sm:text-[0.58rem] lg:text-[0.65rem]">
                  <span>Progress</span>
                  <span className="shrink-0 rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[0.52rem] font-bold text-neutral-200 sm:text-[0.62rem] lg:px-2 lg:text-[0.68rem]">
                    +20%
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Bold Condensed Headline + Concise Subtext + Sharp CTA */}
            <div className="col-span-7 min-w-0 sm:col-span-6 lg:col-span-7 lg:ml-auto lg:max-w-xl lg:pb-6">

              <h1 className="font-display mt-1.5 text-[1.25rem] font-black uppercase leading-[0.95] tracking-tight text-white sm:mt-3 sm:text-[2.35rem] md:text-[2.9rem] lg:text-[3.75rem] xl:text-[4rem]">
                Personal Training Built For{' '}
                <span className="text-[#ff5a26]">Real Results.</span>
              </h1>

              <p className="mt-2 max-w-[46ch] text-[0.68rem] leading-relaxed text-neutral-300 sm:mt-4 sm:text-sm lg:text-base">
                Personalized workout splits, monthly check-ins, daily habit logs, and direct coach feedback—synced seamlessly across web and mobile.
              </p>

              <div className="mt-3.5 flex flex-wrap items-center gap-2 sm:mt-6 sm:gap-3 lg:mt-7 lg:gap-4">
                <a
                  href="#portals"
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-blue px-3 text-[0.58rem] font-extrabold uppercase tracking-wider text-white shadow-lg transition-colors hover:bg-blue-deep sm:h-10 sm:px-5 sm:text-[0.7rem] lg:h-11 lg:px-7 lg:text-xs lg:tracking-widest"
                >
                  <span>Explore Portals</span>
                  <span aria-hidden>↓</span>
                </a>
                <a
                  href="#tools"
                  className="inline-flex h-8 items-center justify-center rounded-md border border-white/20 bg-white/5 px-3 text-[0.58rem] font-extrabold uppercase tracking-wider text-neutral-200 transition-colors hover:bg-white/10 hover:text-white sm:h-10 sm:px-5 sm:text-[0.7rem] lg:h-11 lg:px-6 lg:text-xs lg:tracking-widest"
                >
                  Interactive Tools
                </a>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Section 1.2: Interactive Studio Tools (Card-Free Open Layout) */}
      <section id="tools" className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
        <HeroWorkspaceBento isSignedIn={isSignedIn} role={role} homeDest={homeDest} />
      </section>

      {/* Section 1.5: Interactive 3-Step Coaching Workflow */}
      <section id="workflow" className="border-t border-rule bg-surface py-16 sm:py-22">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-widest text-blue-deep">Coaching Flow</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                Built for how real coaching operates
              </h2>
            </div>
            <p className="max-w-sm text-sm text-ink-2">
              Click any step below to preview how onboarding, live set logging, and coach reviews work.
            </p>
          </div>

          <WorkflowExplorer />
        </div>
      </section>

      {/* Section 2: Full-Bleed Dark Capabilities Bento Grid */}
      <section id="bento" className="bg-[#121317] py-16 text-white sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-widest text-[#ff8d6b]">Complete Coaching Suite</p>
              <h2 className="mt-2 text-2xl font-bold text-white sm:text-3xl">
                Every workflow in one unified system
              </h2>
            </div>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[0.7rem] font-bold uppercase tracking-widest text-neutral-300">
              Coach · Client · Mobile
            </span>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {/* Bento 1: Programs & Media */}
            <Link
              href={isSignedIn && role === 'ADMIN' ? '/programs' : '/login'}
              className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#181a20] p-6 transition-all hover:-translate-y-0.5 hover:border-[#ff5a26]/50 hover:bg-[#1c1f27]"
            >
              <div>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-display text-3xl font-black text-[#ff6b3d]">15 MB</span>
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-widest text-neutral-300">
                    Programs &amp; Media
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-bold text-white group-hover:text-[#ff8d6b]">
                  Isolated client plans with guide attachments
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-neutral-300">
                  Attach YouTube demos and PDF or Excel guides while keeping custom client edits safe.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
                <div className="flex flex-wrap gap-1.5 text-[0.68rem] font-semibold text-neutral-300">
                  <span className="rounded-md bg-white/5 px-2 py-1">squat-cues.pdf</span>
                  <span className="rounded-md bg-white/5 px-2 py-1">split-sheet.xlsx</span>
                  <span className="rounded-md bg-[#ff5a26]/15 px-2 py-1 text-[#ff8d6b]">YouTube HD</span>
                </div>
                <span className="text-xs font-bold text-neutral-400 transition-transform group-hover:translate-x-1 group-hover:text-white">→</span>
              </div>
            </Link>

            {/* Bento 2: Check-ins */}
            <Link
              href={isSignedIn && role === 'ADMIN' ? '/checkins' : '/login'}
              className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#181a20] p-6 transition-all hover:-translate-y-0.5 hover:border-emerald-400/50 hover:bg-[#1c1f27]"
            >
              <div>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-display text-3xl font-black text-emerald-400">6 Types</span>
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-widest text-neutral-300">
                    Check-ins
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-bold text-white group-hover:text-emerald-300">
                  Monthly check-in cadence
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-neutral-300">
                  Scheduled monthly forms paired with daily weight, steps, sleep, and hydration logs.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
                <div className="flex flex-wrap gap-1.5 text-[0.68rem] font-semibold text-neutral-300">
                  {['Number', 'Scale', 'Yes/No', 'Text', 'Choice', 'Photo'].map((t) => (
                    <span key={t} className="rounded-md bg-white/5 px-2 py-1">{t}</span>
                  ))}
                </div>
                <span className="text-xs font-bold text-neutral-400 transition-transform group-hover:translate-x-1 group-hover:text-white">→</span>
              </div>
            </Link>

            {/* Bento 3: Privacy */}
            <Link
              href={isSignedIn && role === 'ADMIN' ? '/clients' : '/login'}
              className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#181a20] p-6 transition-all hover:-translate-y-0.5 hover:border-white/30 hover:bg-[#1c1f27]"
            >
              <div>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-display text-3xl font-black text-white">100%</span>
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-widest text-neutral-300">
                    Privacy
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-bold text-white">Private client spaces</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-neutral-300">
                  Clients see only their own workouts, measurements, messages, and progress photos.
                </p>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-[0.7rem] font-semibold text-neutral-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Strict RBAC + Argon2id + Token Rotation
                </span>
                <span className="text-xs font-bold text-neutral-400 transition-transform group-hover:translate-x-1 group-hover:text-white">→</span>
              </div>
            </Link>

            {/* Bento 4: Tracker & PRs */}
            <Link
              href={isSignedIn && role === 'ADMIN' ? '/tracker' : '/login'}
              className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#181a20] p-6 transition-all hover:-translate-y-0.5 hover:border-[#ff5a26]/50 hover:bg-[#1c1f27]"
            >
              <div>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-display text-3xl font-black text-[#ff6b3d]">7 / 30 / 90</span>
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-widest text-neutral-300">
                    Tracker &amp; PRs
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-bold text-white group-hover:text-[#ff8d6b]">
                  Adherence matrix &amp; auto Epley PRs
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-neutral-300">
                  Track completed sessions, tonnage, muscle sets, and e1RM progression at a glance.
                </p>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4">
                <div className="flex items-end gap-1.5 h-5" aria-hidden>
                  {[40, 65, 50, 80, 70, 95, 85].map((h, i) => (
                    <span
                      key={i}
                      className="w-2.5 rounded-t bg-[#ff5a26]/60 group-hover:bg-[#ff5a26] transition-colors"
                      style={{ height: `${h}%` }}
                    />
                  ))}
                </div>
                <span className="text-xs font-bold text-neutral-400 transition-transform group-hover:translate-x-1 group-hover:text-white">→</span>
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* Section 3: Interactive Coach & Client Portals */}
      <section id="portals" className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
        <PortalMatrix isSignedIn={isSignedIn} role={role} />
      </section>

      {/* Section 4: Platform Numbers + CTA Strip */}
      <section id="modules" className="border-t border-rule bg-surface py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 pb-8">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-widest text-blue-deep">By The Numbers</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                Engineered for serious coaching
              </h2>
            </div>
            {isSignedIn ? (
              <Link href={homeDest} className="btn btn-quiet btn-sm">
                Open {homeLabel} →
              </Link>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-rule bg-paper/70 p-6 transition-colors hover:border-ink/25 hover:bg-surface">
              <p className="font-display text-4xl font-black text-ink sm:text-5xl">6</p>
              <p className="mt-2 text-xs font-extrabold uppercase tracking-wider text-ink-3">Check-in Question Types</p>
              <p className="mt-1 text-xs text-ink-2">Number, scale, boolean, text, choice &amp; photo</p>
            </div>
            <div className="rounded-2xl border border-rule bg-paper/70 p-6 transition-colors hover:border-blue/35 hover:bg-surface">
              <p className="font-display text-4xl font-black text-blue sm:text-5xl">1RM</p>
              <p className="mt-2 text-xs font-extrabold uppercase tracking-wider text-ink-3">Automatic Epley PRs</p>
              <p className="mt-1 text-xs text-ink-2">Computed live from every completed set</p>
            </div>
            <div className="rounded-2xl border border-rule bg-paper/70 p-6 transition-colors hover:border-ink/25 hover:bg-surface">
              <p className="font-display text-4xl font-black text-ink sm:text-5xl">90d</p>
              <p className="mt-2 text-xs font-extrabold uppercase tracking-wider text-ink-3">Adherence &amp; Volume Matrix</p>
              <p className="mt-1 text-xs text-ink-2">7, 30, and 90-day client tracker windows</p>
            </div>
            <div className="rounded-2xl border border-rule bg-paper/70 p-6 transition-colors hover:border-green/35 hover:bg-surface">
              <p className="font-display text-4xl font-black text-green sm:text-5xl">24/7</p>
              <p className="mt-2 text-xs font-extrabold uppercase tracking-wider text-ink-3">Web &amp; Mobile Sync</p>
              <p className="mt-1 text-xs text-ink-2">One REST API powering web and Flutter</p>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rule-strong bg-paper px-6 py-6 sm:px-8">
            <div>
              <h3 className="text-lg font-bold text-ink sm:text-xl">Ready to manage your roster without spreadsheets?</h3>
              <p className="mt-1 text-sm text-ink-2">Jump straight into your workspace or explore the interactive portals above.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href={homeDest} className="btn btn-primary">
                {isSignedIn ? `Open ${homeLabel} →` : 'Sign In to Workspace →'}
              </Link>
              <a href="#portals" className="btn btn-quiet">
                Explore Portals ↑
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Studio Footer */}
      <footer className="bg-ink text-white">
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-16">
          <div className="grid gap-10 border-b border-white/10 pb-12 md:grid-cols-12">
            <div className="md:col-span-4">
              <Link href="/" className="inline-flex items-center gap-2.5">
                <BrandMark dark className="h-8 w-8" />
                <span className="text-lg font-extrabold tracking-tight text-white">Fit N Track</span>
              </Link>
              <p className="mt-4 max-w-xs text-sm leading-relaxed text-neutral-300">
                Precision strength, habit, and check-in coaching platform built for coaches and their clients across web and mobile.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-semibold text-neutral-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <span>Private Coach &amp; Client Workspace</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-8">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-widest text-neutral-400">Platform</h3>
                <ul className="mt-4 space-y-2.5 text-sm text-neutral-300">
                  <li><a href="#studio" className="hover:text-white">Studio Overview</a></li>
                  <li><a href="#bento" className="hover:text-white">Capabilities</a></li>
                  <li><a href="#portals" className="hover:text-white">Coach &amp; Client Portals</a></li>
                  <li><a href="#modules" className="hover:text-white">Module Directory</a></li>
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-widest text-neutral-400">Coach Suite</h3>
                <ul className="mt-4 space-y-2.5 text-sm text-neutral-300">
                  <li><Link href={isSignedIn && role === 'ADMIN' ? '/today' : '/login'} className="hover:text-white">Today &amp; Roster</Link></li>
                  <li><Link href={isSignedIn && role === 'ADMIN' ? '/clients' : '/login'} className="hover:text-white">Clients &amp; Notes</Link></li>
                  <li><Link href={isSignedIn && role === 'ADMIN' ? '/programs' : '/login'} className="hover:text-white">Programs &amp; Diff</Link></li>
                  <li><Link href={isSignedIn && role === 'ADMIN' ? '/checkins' : '/login'} className="hover:text-white">Monthly Check-ins</Link></li>
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-widest text-neutral-400">Client Hub</h3>
                <ul className="mt-4 space-y-2.5 text-sm text-neutral-300">
                  <li><Link href={isSignedIn && role === 'CLIENT' ? '/me' : '/login'} className="hover:text-white">Today Hub</Link></li>
                  <li><Link href={isSignedIn && role === 'CLIENT' ? '/me/workouts' : '/login'} className="hover:text-white">Workouts &amp; Player</Link></li>
                  <li><Link href={isSignedIn && role === 'CLIENT' ? '/me/checkins' : '/login'} className="hover:text-white">Check-ins &amp; Feedback</Link></li>
                  <li><Link href={isSignedIn && role === 'CLIENT' ? '/me/progress' : '/login'} className="hover:text-white">Progress &amp; Photos</Link></li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 text-xs text-neutral-400">
            <p>© {new Date().getFullYear()} Fit N Track. Strength &amp; Habit Coaching Platform.</p>
            <div className="flex flex-wrap items-center gap-4">
              <span>Coach-Issued Accounts</span>
              <span aria-hidden>·</span>
              <span>Encrypted Sessions</span>
              <span aria-hidden>·</span>
              <span>Web &amp; Mobile</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
