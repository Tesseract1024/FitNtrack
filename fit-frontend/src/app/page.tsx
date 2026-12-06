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

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Dark Athletic Hero */}
      <div className="relative flex min-h-[100dvh] flex-col justify-between overflow-hidden bg-[#121317] text-white">
        {/* Background Athlete Photography + Smooth Charcoal Fade */}
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <img
            src="/icons/hero-athlete.jpg"
            alt=""
            className="h-full w-full object-cover object-[28%_center] opacity-85 sm:object-left"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#121317]/30 via-[#121317]/75 to-[#121317] lg:from-transparent lg:via-[#121317]/60 lg:to-[#121317]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#121317] via-transparent to-[#121317]/65" />
        </div>

        <HomeNav isSignedIn={isSignedIn} role={role} homeDest={homeDest} homeLabel={homeLabel} />

        <section id="studio" className="relative z-10 flex w-full flex-1 items-end px-5 pt-10 pb-12 sm:px-10 sm:pt-14 sm:pb-16 lg:px-14">
          <div className="grid w-full items-end gap-10 lg:grid-cols-12">
            {/* Left: Floating Performance Telemetry Cards over Athlete Photo */}
            <div className="order-2 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:order-1 lg:col-span-5 lg:max-w-[520px]">
              {/* Card 1: Varied Training Dual-Wave Chart */}
              <div className="rounded-2xl border border-white/10 bg-[#181920]/85 p-5 shadow-[0_20px_50px_-15px_rgba(0,0,0,0.75)] backdrop-blur-xl">
                <div className="flex items-center justify-between">
                  <span className="text-[0.72rem] font-extrabold uppercase tracking-[0.12em] text-neutral-200">
                    Varied Training
                  </span>
                  <span className="rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[0.68rem] font-bold text-neutral-200">
                    +25%
                  </span>
                </div>

                <div className="mt-4">
                  <svg viewBox="0 0 220 76" className="h-20 w-full overflow-visible" fill="none">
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

                <div className="mt-2 flex items-center justify-between text-[0.65rem] font-bold uppercase tracking-wider text-neutral-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#ff5a26]" />
                    Progress
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#8b5cf6]" />
                    Old Habits
                  </span>
                </div>
              </div>

              {/* Card 2: Training Intensity Ring */}
              <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#181920]/85 p-5 shadow-[0_20px_50px_-15px_rgba(0,0,0,0.75)] backdrop-blur-xl">
                <span className="text-center text-[0.72rem] font-extrabold uppercase tracking-[0.12em] text-neutral-200">
                  Training Intensity
                </span>

                <div className="my-3 flex items-center justify-center">
                  <div className="relative flex h-24 w-24 items-center justify-center">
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
                    <span className="absolute text-2xl font-extrabold tracking-tight text-white">
                      92<span className="text-xs font-bold text-neutral-400">%</span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[0.65rem] font-bold uppercase tracking-wider text-neutral-400">
                  <span>Progress</span>
                  <span className="rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[0.68rem] font-bold text-neutral-200">
                    +20%
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Bold Condensed Headline + Concise Subtext + Sharp CTA */}
            <div className="order-1 lg:order-2 lg:col-span-7 lg:ml-auto lg:max-w-xl lg:pb-6">
              <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#ff6b3d]">
                Fit N Track · Personal Coaching
              </p>

              <h1 className="font-display mt-3 text-[2.5rem] font-black uppercase leading-[0.95] tracking-tight text-white sm:text-[3.35rem] lg:text-[3.85rem]">
                Personal Training Built For{' '}
                <span className="text-[#ff5a26]">Real Results.</span>
              </h1>

              <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-neutral-300 sm:text-base">
                Personalized workout splits, monthly check-ins, daily habit logs, and direct coach feedback—synced seamlessly across web and mobile.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <a
                  href="#portals"
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-blue px-7 text-xs font-extrabold uppercase tracking-widest text-white shadow-lg hover:bg-blue-deep"
                >
                  <span>Explore Portals</span>
                  <span aria-hidden>↓</span>
                </a>
                <a
                  href="#tools"
                  className="inline-flex h-11 items-center rounded-md border border-white/20 bg-white/5 px-6 text-xs font-extrabold uppercase tracking-widest text-neutral-200 hover:bg-white/10 hover:text-white"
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

      {/* Section 1.5: 3-Step Coaching Workflow (Editorial Grid, No Cards) */}
      <section id="workflow" className="border-t border-rule bg-surface py-14 sm:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mb-12 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-widest text-blue-deep">Coaching Flow</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                Built for how real coaching operates
              </h2>
            </div>
            <p className="max-w-sm text-sm text-ink-2">
              Onboard, execute, and review—without spreadsheets or scattered chats.
            </p>
          </div>

          <div className="grid gap-10 md:grid-cols-3">
            <div className="border-t-2 border-ink pt-5">
              <span className="font-display text-4xl font-black text-ink">01</span>
              <h3 className="mt-3 text-lg font-bold text-ink">Onboard &amp; assign split</h3>
              <p className="mt-1.5 text-sm text-ink-2">
                Issue private accounts in seconds, share via WhatsApp, and tailor master programs.
              </p>
            </div>

            <div className="border-t-2 border-blue pt-5">
              <span className="font-display text-4xl font-black text-blue">02</span>
              <h3 className="mt-3 text-lg font-bold text-ink">Train &amp; log daily</h3>
              <p className="mt-1.5 text-sm text-ink-2">
                Clients log sets, RPE, steps, sleep, and water alongside YouTube form demos.
              </p>
            </div>

            <div className="border-t-2 border-green pt-5">
              <span className="font-display text-4xl font-black text-green">03</span>
              <h3 className="mt-3 text-lg font-bold text-ink">Review &amp; progress</h3>
              <p className="mt-1.5 text-sm text-ink-2">
                Track monthly check-ins, spot quiet clients early, and push safe split updates.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Full-Bleed Dark Capabilities Band (No Nested Cards) */}
      <section id="bento" className="bg-[#121317] py-16 text-white sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mb-12 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-widest text-[#ff8d6b]">Complete Coaching Suite</p>
              <h2 className="mt-2 text-2xl font-bold text-white sm:text-3xl">
                Every workflow in one unified system
              </h2>
            </div>
            <span className="text-xs font-bold uppercase tracking-widest text-neutral-400">
              Coach · Client · Mobile
            </span>
          </div>

          <div className="grid gap-x-14 gap-y-10 md:grid-cols-2">
            <div className="border-b border-white/10 pb-8">
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-display text-3xl font-black text-[#ff6b3d]">15 MB</span>
                <span className="text-[0.7rem] font-bold uppercase tracking-widest text-neutral-400">Programs &amp; Media</span>
              </div>
              <h3 className="mt-3 text-lg font-bold text-white">Isolated client plans with guide attachments</h3>
              <p className="mt-1.5 text-sm text-neutral-300">
                Attach YouTube demos and PDF or Excel guides while keeping custom client edits safe.
              </p>
            </div>

            <div className="border-b border-white/10 pb-8">
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-display text-3xl font-black text-emerald-400">6 Types</span>
                <span className="text-[0.7rem] font-bold uppercase tracking-widest text-neutral-400">Check-ins</span>
              </div>
              <h3 className="mt-3 text-lg font-bold text-white">Monthly check-in cadence</h3>
              <p className="mt-1.5 text-sm text-neutral-300">
                Scheduled monthly forms paired with daily weight, steps, sleep, and hydration logs.
              </p>
            </div>

            <div className="border-b border-white/10 pb-8 md:border-b-0 md:pb-0">
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-display text-3xl font-black text-white">100%</span>
                <span className="text-[0.7rem] font-bold uppercase tracking-widest text-neutral-400">Privacy</span>
              </div>
              <h3 className="mt-3 text-lg font-bold text-white">Private client spaces</h3>
              <p className="mt-1.5 text-sm text-neutral-300">
                Clients see only their own workouts, measurements, messages, and progress photos.
              </p>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-display text-3xl font-black text-[#ff6b3d]">7 / 30 / 90</span>
                <span className="text-[0.7rem] font-bold uppercase tracking-widest text-neutral-400">Tracker &amp; PRs</span>
              </div>
              <h3 className="mt-3 text-lg font-bold text-white">Adherence matrix &amp; auto Epley PRs</h3>
              <p className="mt-1.5 text-sm text-neutral-300">
                Track completed sessions, tonnage, muscle sets, and e1RM progression at a glance.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Interactive Coach & Client Portals (Card-Free Index) */}
      <section id="portals" className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
        <PortalMatrix isSignedIn={isSignedIn} role={role} />
      </section>

      {/* Section 4: Platform Numbers Strip (Replaces Repetitive Card Grid) */}
      <section id="modules" className="border-t border-rule bg-surface py-14 sm:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 pb-10">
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

          <div className="grid grid-cols-2 gap-8 border-t border-rule pt-8 lg:grid-cols-4">
            <div>
              <p className="font-display text-4xl font-black text-ink sm:text-5xl">6</p>
              <p className="mt-2 text-xs font-bold uppercase tracking-wider text-ink-3">Check-in Question Types</p>
            </div>
            <div>
              <p className="font-display text-4xl font-black text-blue sm:text-5xl">1RM</p>
              <p className="mt-2 text-xs font-bold uppercase tracking-wider text-ink-3">Automatic Epley PRs</p>
            </div>
            <div>
              <p className="font-display text-4xl font-black text-ink sm:text-5xl">90d</p>
              <p className="mt-2 text-xs font-bold uppercase tracking-wider text-ink-3">Adherence &amp; Volume Matrix</p>
            </div>
            <div>
              <p className="font-display text-4xl font-black text-green sm:text-5xl">24/7</p>
              <p className="mt-2 text-xs font-bold uppercase tracking-wider text-ink-3">Web &amp; Mobile Sync</p>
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
