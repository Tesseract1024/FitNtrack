import Link from 'next/link';
import { BrandMark } from '@/components/brand-mark';
import { OneRmCalc } from '@/components/one-rm-calc';
import { Reveal } from '@/components/reveal';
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
            className="h-full w-full object-cover object-[30%_top] opacity-100 sm:object-[18%_center] lg:object-left"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent from-30% via-[#121317]/85 via-52% to-[#121317] sm:hidden" />
          <div className="absolute inset-0 hidden bg-gradient-to-r from-transparent via-[#121317]/70 to-[#121317]/90 sm:block lg:via-[#121317]/60" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#121317] via-transparent to-[#121317]/65 max-sm:to-transparent" />
        </div>



        <HomeNav isSignedIn={isSignedIn} role={role} homeDest={homeDest} homeLabel={homeLabel} />

        <section id="studio" className="relative z-10 flex w-full flex-1 items-end px-5 pt-[21rem] pb-8 sm:px-8 sm:pt-10 sm:pb-10 lg:px-14 lg:pt-14 lg:pb-16">
          <div className="mx-auto grid w-full max-w-[90rem] grid-cols-12 items-end gap-3 sm:gap-6 lg:gap-10">
            {/* Left: Floating Performance Telemetry Cards over Athlete Photo */}
            <div className="order-2 col-span-12 grid min-w-0 grid-cols-2 gap-3 sm:order-none sm:col-span-6 sm:gap-3 lg:col-span-5 lg:max-w-[520px] lg:gap-4">
              {/* Card 1: Varied Training */}
              <div className="group relative min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#171920] p-4 shadow-none  transition-all duration-300  hover:border-[#e5171c]/50 sm:p-5">
                <div className="relative flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[0.62rem] font-extrabold uppercase tracking-[0.14em] text-neutral-400">Varied Training</p>
                    <p className="font-display mt-1 text-2xl font-black text-white sm:text-3xl">+25<span className="text-[#e5171c]">%</span></p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#e5171c]/15 px-2 py-1 text-[0.62rem] font-bold text-[#ff6b6b]">Example</span>
                </div>
                <svg viewBox="0 0 220 80" className="relative mt-3 h-16 w-full overflow-visible sm:h-20" fill="none" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="fnt-area" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#e5171c" stopOpacity=".45" />
                      <stop offset="1" stopColor="#e5171c" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {[20, 40, 60].map((y) => (
                    <line key={y} x1="0" x2="220" y1={y} y2={y} stroke="rgba(255,255,255,0.07)" strokeDasharray="3 5" />
                  ))}
                  <path d="M4 52 C34 40, 62 56, 94 46 C122 38, 148 50, 178 42 C196 38, 208 40, 216 36" stroke="#9ca3af" strokeOpacity=".8" strokeWidth="2.2" strokeLinecap="round" />
                  <path d="M4 66 C34 44, 62 50, 94 38 C122 28, 148 30, 178 18 C196 12, 208 12, 216 6 L216 80 L4 80 Z" fill="url(#fnt-area)" />
                  <path d="M4 66 C34 44, 62 50, 94 38 C122 28, 148 30, 178 18 C196 12, 208 12, 216 6" stroke="#e5171c" strokeWidth="3" strokeLinecap="round" />
                  <circle cx="216" cy="6" r="4.5" fill="#fff" stroke="#e5171c" strokeWidth="2.5" />
                </svg>
                <div className="relative mt-3 flex items-center justify-between gap-2 text-[0.62rem] font-bold uppercase tracking-wider text-neutral-400">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#e5171c]" />Progress</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#9ca3af]" />Old Habits</span>
                </div>
              </div>

              {/* Card 2: Training Intensity */}
              <div className="group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-[#171920] p-4 shadow-none  transition-all duration-300  hover:border-[#9ca3af]/60 sm:p-5">
                <p className="relative text-[0.62rem] font-extrabold uppercase tracking-[0.14em] text-neutral-400">Training Intensity</p>
                <div className="relative my-3 flex items-center justify-center">
                  <div className="relative flex h-24 w-24 items-center justify-center sm:h-28 sm:w-28">
                    <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" fill="none">
                      <defs>
                        <linearGradient id="fnt-ring" x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0" stopColor="#e5171c" />
                          <stop offset="1" stopColor="#ff6b6b" />
                        </linearGradient>
                      </defs>
                      <circle cx="50" cy="50" r="40" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
                      <circle cx="50" cy="50" r="40" stroke="#e5171c" strokeWidth="8" strokeLinecap="round" strokeDasharray="251.3" strokeDashoffset="20.1" />
                    </svg>
                    <span className="font-display absolute text-3xl font-black text-white">92<span className="text-xs font-bold text-neutral-400">%</span></span>
                  </div>
                </div>
                <div className="relative flex items-center justify-between gap-2 text-[0.62rem] font-bold uppercase tracking-wider text-neutral-400">
                  <span>Progress</span>
                  <span className="rounded-full bg-[#e5171c]/15 px-2 py-1 text-[#ff6b6b]">Example</span>
                </div>
              </div>
            </div>

            {/* Right: Bold Condensed Headline + Concise Subtext + Sharp CTA */}
            <div className="order-1 col-span-12 min-w-0 sm:order-none sm:col-span-6 lg:col-span-7 lg:ml-auto lg:max-w-xl lg:pb-6">
              <h1 className="font-display mt-1.5 text-[2.35rem] font-black uppercase leading-[0.95] tracking-tight text-white sm:mt-3 sm:text-[2.35rem] md:text-[2.9rem] lg:text-[3.75rem] xl:text-[4rem]">
                Personal Training Built For{' '}
                <span className="text-[#e5171c]">Real Results.</span>
              </h1>

              <p className="mt-3 max-w-[46ch] text-[0.95rem] leading-relaxed text-neutral-300 sm:mt-4 sm:text-sm lg:text-base">
                Workout splits, check-ins and coach feedback — one app, web and mobile.
              </p>

              <div className="mt-3.5 flex flex-wrap items-center gap-2 sm:mt-6 sm:gap-3 lg:mt-7 lg:gap-4">
                <a
                  href="#portals"
                  className="inline-flex h-12 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#e5171c] px-4 text-xs   sm:flex-none font-extrabold uppercase tracking-wider text-white transition-all hover:bg-[#c41016] sm:h-10 sm:px-5 sm:text-[0.7rem] lg:h-11 lg:px-7 lg:text-xs lg:tracking-widest"
                >
                  <span>Explore Portals</span>
                  <span aria-hidden>↓</span>
                </a>
                <a
                  href="#tools"
                  className="inline-flex h-12 flex-1 items-center justify-center rounded-md border border-white/25 bg-white/[0.06] px-4 text-xs  sm:flex-none font-extrabold uppercase tracking-wider text-neutral-200 transition-colors hover:bg-white/10 hover:text-white sm:h-10 sm:px-5 sm:text-[0.7rem] lg:h-11 lg:px-6 lg:text-xs lg:tracking-widest"
                >
                  Interactive Tools
                </a>
              </div>

              <dl className="mt-6 grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 bg-white/[0.04] py-3  sm:mt-8 sm:py-4 [&>div]:px-3 sm:[&>div]:px-5">
                {[['6', 'Check-in Types'], ['7/30/90', 'Day Tracking'], ['1', 'Account, Web + App']].map(([n, l]) => (
                  <div key={l}>
                    <dt className="font-display text-xl font-black text-white sm:text-2xl lg:text-3xl">{n}</dt>
                    <dd className="mt-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-neutral-400 sm:text-[0.65rem]">{l}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>
      </div>


      {/* Focus areas */}
      <div className="border-y border-white/10 bg-[#0d0e12]">
        <ul className="mx-auto grid max-w-6xl grid-cols-2 divide-white/10 px-5 sm:grid-cols-3 sm:px-8 lg:grid-cols-6 lg:divide-x">
          {[['strength', 'Strength'], ['hypertrophy', 'Hypertrophy'], ['fatloss', 'Fat Loss'], ['mobility', 'Mobility'], ['habits', 'Habits'], ['checkin', 'Check-ins']].map(([icon, label]) => (
            <li key={label} className="flex items-center justify-center gap-3 py-5 lg:py-6">
              <img src={`/images/icons/${icon}.svg`} alt="" className="h-6 w-6 opacity-90" />
              <span className="text-sm font-semibold text-neutral-200">{label}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Programs */}
      <section id="programs" className="relative overflow-hidden bg-[#0d0e12] py-16 text-white sm:py-24">
        <div className="relative mx-auto max-w-6xl px-5 sm:px-8">
          <p className="text-xs font-extrabold uppercase tracking-widest text-[#ff6b6b]">Training Programs</p>
          <h2 className="font-display !text-white mt-2 max-w-2xl text-3xl font-black uppercase leading-[1.02] sm:text-5xl">
            Pick a goal. <span className="text-[#e5171c]">We build the plan.</span>
          </h2>
          <Reveal className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['strength', 'Strength', 'Progressive overload with tracked e1RM and auto PRs.'],
              ['hypertrophy', 'Muscle Building', 'Volume-managed splits tuned to your recovery.'],
              ['fatloss', 'Fat Loss', 'Training, steps and nutrition habits in one loop.'],
              ['mobility', 'Mobility & Longevity', 'Move well, stay pain-free, train for decades.'],
              ['habits', 'Daily Habits', 'Sleep, water and steps logged and reviewed.'],
              ['checkin', 'Monthly Check-ins', 'Photos, measures and direct coach feedback.'],
            ].map(([icon, title, desc], i) => (
              <div key={title} className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#171920] p-6 transition-all  hover:border-[#e5171c]/60">
                <span className="absolute right-4 top-3 font-display text-5xl font-black text-white/[0.04]">0{i + 1}</span>
                <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-[#e5171c]/30 bg-[#e5171c]/10">
                  <img src={`/images/icons/${icon}.svg`} alt="" className="h-8 w-8" />
                </div>
                <h3 className="mt-5 text-lg font-extrabold !text-white">{title}</h3>
                <div className="mt-5 h-0.5 w-8 bg-[#e5171c] transition-all group-hover:w-16" />
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      {/* 1RM Calculator */}
      <section id="calculator" className="bg-[#121317] py-16 text-white sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <OneRmCalc />
        </div>
      </section>

      {/* Section 1.2: Interactive Studio Tools (Card-Free Open Layout) */}
      <section id="tools" className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
        <HeroWorkspaceBento isSignedIn={isSignedIn} role={role} homeDest={homeDest} />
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
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-rule bg-paper/70 p-6 transition-colors hover:border-ink/25 hover:bg-surface">
              <p className="font-display text-4xl font-black text-ink sm:text-5xl">6</p>
              <p className="mt-2 text-xs font-extrabold uppercase tracking-wider text-ink-3">Check-in Question Types</p>
            </div>
            <div className="rounded-2xl border border-rule bg-paper/70 p-6 transition-colors hover:border-ink/25 hover:bg-surface">
              <p className="font-display text-4xl font-black text-ink sm:text-5xl">1RM</p>
              <p className="mt-2 text-xs font-extrabold uppercase tracking-wider text-ink-3">Automatic Epley PRs</p>
            </div>
            <div className="rounded-2xl border border-rule bg-paper/70 p-6 transition-colors hover:border-ink/25 hover:bg-surface">
              <p className="font-display text-4xl font-black text-ink sm:text-5xl">90d</p>
              <p className="mt-2 text-xs font-extrabold uppercase tracking-wider text-ink-3">Adherence &amp; Volume Matrix</p>
            </div>
            <div className="rounded-2xl border border-rule bg-paper/70 p-6 transition-colors hover:border-ink/25 hover:bg-surface">
              <p className="font-display text-4xl font-black text-ink sm:text-5xl">1 API</p>
              <p className="mt-2 text-xs font-extrabold uppercase tracking-wider text-ink-3">Web &amp; Mobile Sync</p>
            </div>
          </div>

        </div>
      </section>

      {/* Studio Footer */}
      <footer className="bg-[#0b0c0f] text-white">
        {/* CTA band */}
        <div className="border-b border-white/10">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-12 sm:px-8 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#ff4d4d]">Get started</p>
              <h2 className="font-display mt-2 text-3xl font-black uppercase leading-tight !text-white sm:text-4xl">
                Train smarter. Track everything.
              </h2>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Link href={homeDest} className="inline-flex h-12 items-center rounded-lg bg-[#e5171c] px-7 text-sm font-semibold text-white transition-colors hover:bg-[#c41016]">
                {isSignedIn ? `Open ${homeLabel}` : 'Sign In'} →
              </Link>
              <a href="#programs" className="inline-flex h-12 items-center rounded-lg border border-white/20 px-7 text-sm font-semibold text-white transition-colors hover:border-white/50">
                View Programs
              </a>
            </div>
          </div>
        </div>

        {/* Main grid */}
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-14 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Link href="/" className="inline-flex items-center gap-3">
              <BrandMark dark className="h-11 w-11" />
              <span className="text-2xl font-bold tracking-tight text-white">Fit<span className="text-[#ff4d4d]">N</span>track</span>
            </Link>
            <p className="mt-5 max-w-xs text-sm leading-relaxed text-neutral-400">
              The coaching platform for personal trainers and their clients — programs, check-ins and progress in one place.
            </p>
            <p className="mt-8 text-xs font-bold uppercase tracking-[0.2em] text-neutral-500">Platforms</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                ['Web', 'M3 5h18v12H3zM8 21h8M12 17v4'],
                                ['Mobile App', 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2'],
              ].map(([label, d]) => (
                <span key={label} className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-semibold text-neutral-200">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
                  {label}
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-10 sm:grid-cols-3 lg:col-span-8">
            {[
              ['Explore', [['Home', '#studio'], ['Programs', '#programs'], ['1RM Calculator', '#calculator'], ['Product Tour', '#tools'], ['Portals', '#portals']]],
              ['For Coaches', [['Today & Roster', '#portals'], ['Program Builder', '#portals'], ['Monthly Check-ins', '#portals'], ['Progress Tracker', '#portals'], ['Coaching Chat', '#portals']]],
              ['For Clients', [['Daily Workouts', '#portals'], ['Habit Logging', '#portals'], ['Progress Photos', '#portals'], ['Personal Records', '#portals'], ['Coach Feedback', '#portals']]],
            ].map(([title, items]) => (
              <div key={title as string}>
                <h3 className="text-xs font-bold uppercase tracking-[0.2em] !text-neutral-500">{title as string}</h3>
                <ul className="mt-5 space-y-3.5">
                  {(items as string[][]).map(([l, h]) => (
                    <li key={l}>
                      <a href={h} className="text-sm text-neutral-300 transition-colors hover:text-white">{l}</a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-6 text-xs text-neutral-500 sm:px-8 md:flex-row md:items-center md:justify-between">
            <p>© {new Date().getFullYear()} FitNtrack. All rights reserved.</p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              {[
                ['Encrypted sessions', 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4'],
                ['Private client data', 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'],
                ['Coach-issued accounts', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0'],
              ].map(([l, d]) => (
                <span key={l} className="inline-flex items-center gap-1.5">
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
                  {l}
                </span>
              ))}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
