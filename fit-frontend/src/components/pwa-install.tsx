'use client';

import clsx from 'clsx';
import { useState } from 'react';
import { BrandMark } from '@/components/brand-mark';
import { usePwa } from '@/components/pwa-runtime';
import { Sheet } from '@/components/ui';
import type { InAppBrowserKind } from '@/lib/pwa';

function inAppBrowserName(kind: InAppBrowserKind): string {
  switch (kind) {
    case 'whatsapp':
      return 'WhatsApp';
    case 'instagram':
      return 'Instagram';
    case 'facebook':
      return 'Facebook / Messenger';
    default:
      return 'this in-app browser';
  }
}

function StepIllustration({ step }: { step: 1 | 2 | 3 | 4 }) {
  const iconCls = 'h-10 w-10 flex-none rounded-xl border border-rule bg-paper flex items-center justify-center text-ink';
  if (step === 1) {
    // Safari Share box-with-up-arrow icon
    return (
      <span className={iconCls} aria-hidden>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12" />
          <path d="M8 7l4-4 4 4" />
          <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
        </svg>
      </span>
    );
  }
  if (step === 2) {
    // Add to Home Screen rounded square with +
    return (
      <span className={iconCls} aria-hidden>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <path d="M12 8v8" />
          <path d="M8 12h8" />
        </svg>
      </span>
    );
  }
  if (step === 3) {
    // Open as Web App switch pill
    return (
      <span className={iconCls} aria-hidden>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="7" width="20" height="10" rx="5" />
          <circle cx="16.5" cy="12" r="2.5" fill="#0f766e" stroke="#0f766e" />
        </svg>
      </span>
    );
  }
  // Tap Add / Home Screen icon
  return (
    <span className={clsx(iconCls, 'bg-blue-tint text-blue border-[#ffd4c4]')} aria-hidden>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    </span>
  );
}

export function PwaInstallGuideSheet() {
  const pwa = usePwa();
  const [copied, setCopied] = useState(false);
  const showIosSteps = pwa.isApple || (!pwa.canNativeInstall && typeof navigator !== 'undefined');

  const copySignInUrl = async () => {
    const url = typeof window !== 'undefined' ? `${window.location.origin}/login` : '';
    if (!url) return;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Sheet
      open={pwa.guideOpen}
      onClose={pwa.closeGuide}
      title="Install Fit N Track"
      footer={
        <>
          {pwa.canNativeInstall ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                void pwa.triggerNativeInstall();
              }}
            >
              Install App
            </button>
          ) : null}
          <button type="button" className="btn btn-quiet" onClick={pwa.closeGuide}>
            Done
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3.5 rounded-xl border border-rule bg-paper p-3.5">
          <BrandMark className="h-11 w-11 rounded-xl" />
          <div>
            <p className="font-bold text-ink">Fit N Track</p>
            <p className="text-xs text-ink-2">Full-screen workouts, daily habits, monthly check-ins &amp; progress</p>
          </div>
        </div>

        {/* In-app browser warning for WhatsApp, Instagram, Facebook, etc. */}
        {pwa.inAppBrowser ? (
          <div className="rounded-xl border border-[#fde68a] bg-yellow-tint p-4 text-sm text-ink">
            <p className="font-bold text-yellow">Open in Safari first</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-2">
              You opened this link inside <strong>{inAppBrowserName(pwa.inAppBrowser)}</strong>. In-app browsers on iPhone cannot add apps to your Home Screen.
            </p>
            <ul className="mt-2.5 list-disc space-y-1 pl-4 text-xs font-medium text-ink">
              <li>Tap the <strong>Safari / Compass</strong> icon or <strong>⋯</strong> menu in the corner and choose <strong>Open in Safari</strong>.</li>
              <li>Or copy your login link below and paste it directly into Safari.</li>
            </ul>
            <button type="button" onClick={copySignInUrl} className="btn btn-quiet btn-sm mt-3">
              {copied ? 'Link copied ✓' : 'Copy login link for Safari'}
            </button>
          </div>
        ) : pwa.iosAltBrowser ? (
          <div className="rounded-xl border border-[#fde68a] bg-yellow-tint p-4 text-sm text-ink">
            <p className="font-bold text-yellow">For best iPhone installation, use Safari</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-2">
              On iOS, Safari provides the full <strong>Add to Home Screen</strong> standalone web app option. Copy your link and open it in Safari if you don&apos;t see &ldquo;Add to Home Screen&rdquo; in this browser&apos;s Share sheet.
            </p>
            <button type="button" onClick={copySignInUrl} className="btn btn-quiet btn-sm mt-3">
              {copied ? 'Link copied ✓' : 'Copy login link for Safari'}
            </button>
          </div>
        ) : null}

        {pwa.canNativeInstall ? (
          <div className="rounded-xl border border-rule bg-paper p-4">
            <p className="text-sm font-bold text-ink">Ready for one-tap install</p>
            <p className="mt-1 text-xs text-ink-2">
              Your browser supports direct app installation. Tap <strong>Install App</strong> below to add Fit N Track to your device.
            </p>
          </div>
        ) : null}

        {showIosSteps ? (
          <div>
            <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-ink-3">
              iPhone Safari Installation Steps
            </p>
            <ol className="space-y-3">
              {[
                {
                  step: 1 as const,
                  title: 'Tap the Share icon in Safari.',
                  desc: 'Look for the square with an upward arrow at the bottom toolbar (or top right on iPad).',
                },
                {
                  step: 2 as const,
                  title: 'Scroll down and select Add to Home Screen.',
                  desc: 'Scroll through the Safari Share menu until you see the + Add to Home Screen row.',
                },
                {
                  step: 3 as const,
                  title: 'Enable Open as Web App if available.',
                  desc: 'Keep the name "Fit N Track" and toggle "Open as Web App" on so it opens without Safari bars.',
                },
                {
                  step: 4 as const,
                  title: 'Tap Add.',
                  desc: 'Tap Add in the top-right corner. Open Fit N Track anytime from the new icon on your Home Screen.',
                },
              ].map((item) => (
                <li key={item.step} className="flex items-start gap-3.5 rounded-xl border border-rule bg-surface p-3.5">
                  <StepIllustration step={item.step} />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink">
                      <span className="mr-1.5 font-mono text-xs text-blue">{item.step}.</span>
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-2">{item.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

export function ClientPwaBanner({
  authenticated,
  userId,
  isWorkoutActive,
}: {
  authenticated: boolean;
  userId?: string;
  isWorkoutActive: boolean;
}) {
  const pwa = usePwa();

  if (!authenticated || !pwa.ready || pwa.standalone || pwa.isDismissed(userId) || isWorkoutActive) {
    return null;
  }

  // Relevant to iOS / iPadOS (Safari, alt browser, or in-app browser) OR Android/Chromium browsers supporting native install.
  const relevant = pwa.isApple || pwa.canNativeInstall;
  if (!relevant) return null;

  return (
    <aside
      aria-label="Install Fit N Track"
      className="mb-5 rounded-[var(--radius-panel)] border border-[#ffd4c4] bg-blue-tint p-4 shadow-xs"
    >
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <BrandMark className="mt-0.5 h-10 w-10 flex-none rounded-xl" />
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-ink">Install Fit N Track</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-2">
              {pwa.inAppBrowser
                ? `Opened inside ${inAppBrowserName(pwa.inAppBrowser)}. Open in Safari first, then add Fit N Track to your iPhone Home Screen for quick access to your workouts and progress.`
                : pwa.isApple
                  ? 'Add Fit N Track to your iPhone Home Screen for quick access to your workouts and progress.'
                  : 'Install Fit N Track on your device for quick full-screen access to your workouts and progress.'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {pwa.canNativeInstall && !pwa.isApple ? (
            <button
              type="button"
              onClick={() => {
                void pwa.triggerNativeInstall();
              }}
              className="btn btn-primary btn-sm"
            >
              Install App
            </button>
          ) : (
            <button type="button" onClick={pwa.openGuide} className="btn btn-primary btn-sm">
              How to Install
            </button>
          )}
          <button type="button" onClick={() => pwa.dismissPrompt(userId)} className="btn btn-quiet btn-sm">
            Not now
          </button>
        </div>
      </div>
    </aside>
  );
}

export function PwaUpdateBanner({ isWorkoutActive }: { isWorkoutActive: boolean }) {
  const pwa = usePwa();
  if (!pwa.updateReady || isWorkoutActive) return null;

  return (
    <div
      role="status"
      className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-[#99f6e4] bg-green-tint px-4 py-3 text-sm"
    >
      <span className="font-semibold text-ink">A new version of Fit N Track is ready.</span>
      <button type="button" onClick={pwa.applyUpdate} className="btn btn-primary btn-sm">
        Refresh now
      </button>
    </div>
  );
}

export function InstallAppSettingsCard() {
  const pwa = usePwa();
  if (!pwa.ready) return null;

  return (
    <section className="panel p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">Home Screen App</h2>
          <p className="muted mt-1 text-sm">
            {pwa.standalone
              ? 'Fit N Track is installed and running in standalone app mode.'
              : 'Add Fit N Track to your iPhone or Android Home Screen for quick access without App Store downloads.'}
          </p>
        </div>

        {pwa.standalone ? (
          <span className="chip chip-green">Installed ✓</span>
        ) : pwa.canNativeInstall && !pwa.isApple ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                void pwa.triggerNativeInstall();
              }}
              className="btn btn-primary btn-sm"
            >
              Install App
            </button>
            <button type="button" onClick={pwa.openGuide} className="btn btn-quiet btn-sm">
              How to Install
            </button>
          </div>
        ) : (
          <button type="button" onClick={pwa.openGuide} className="btn btn-primary btn-sm">
            How to Install
          </button>
        )}
      </div>
    </section>
  );
}
