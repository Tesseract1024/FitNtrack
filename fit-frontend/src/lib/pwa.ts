export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export type InAppBrowserKind = 'whatsapp' | 'instagram' | 'facebook' | 'other-in-app' | null;

const DISMISS_PREFIX = 'fnt_pwa_install_dismissed_at';
const DISMISS_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const SHELL_CACHE_PREFIX = 'fnt-shell-';

function dismissStorageKey(userId?: string): string {
  return userId ? `${DISMISS_PREFIX}:${userId}` : DISMISS_PREFIX;
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches
  );
}

/** Uses pointer/touch/platform capability cues alongside device markers for iOS / iPadOS. */
export function isAppleTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator;
  const platform = (nav.platform ?? '').toLowerCase();
  const ua = nav.userAgent ?? '';
  const hasTouch = nav.maxTouchPoints > 1;
  const isIPadDesktopMode = platform === 'macintel' && hasTouch;
  const hasIOSPushOrStandaloneCap = 'standalone' in nav && hasTouch;
  return /iphone|ipad|ipod/i.test(platform) || /iphone|ipad|ipod/i.test(ua) || isIPadDesktopMode || hasIOSPushOrStandaloneCap;
}

export function detectInAppBrowser(): InAppBrowserKind {
  if (typeof window === 'undefined') return null;
  const ua = window.navigator.userAgent ?? '';
  if (/whatsapp/i.test(ua)) return 'whatsapp';
  if (/instagram/i.test(ua)) return 'instagram';
  if (/fban|fbav|fbios|messenger/i.test(ua)) return 'facebook';
  if (/line\/|musical_ly|bytedance|tiktok|snapchat|linkedinapp/i.test(ua)) return 'other-in-app';
  // iOS WebKit webview without Safari token (excluding third-party standalone browsers CriOS/FxiOS/EdgiOS/OPiOS)
  if (isAppleTouchDevice() && /applewebkit/i.test(ua) && !/safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua)) {
    return 'other-in-app';
  }
  return null;
}

export function isIosNonSafariBrowser(): boolean {
  if (typeof window === 'undefined' || !isAppleTouchDevice()) return false;
  const ua = window.navigator.userAgent ?? '';
  return /crios|fxios|edgios|opios/i.test(ua);
}

export function isIosSafari(): boolean {
  if (typeof window === 'undefined' || !isAppleTouchDevice()) return false;
  if (detectInAppBrowser() !== null || isIosNonSafariBrowser()) return false;
  const ua = window.navigator.userAgent ?? '';
  return /safari/i.test(ua);
}

export function isInstallDismissed(userId?: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(dismissStorageKey(userId));
    if (!raw) return false;
    const at = Number(raw);
    if (!Number.isFinite(at)) return false;
    return Date.now() - at < DISMISS_MS;
  } catch {
    return false;
  }
}

export function markInstallDismissed(userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(dismissStorageKey(userId), String(Date.now()));
  } catch {
    // Ignore private mode storage failures
  }
}

function sendSwClearWithAck(worker: ServiceWorker, timeoutMs = 800): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, timeoutMs);
    if (typeof MessageChannel === 'undefined') {
      worker.postMessage({ type: 'CLEAR_CACHES' });
      return;
    }
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      window.clearTimeout(timer);
      channel.port1.close();
      resolve();
    };
    worker.postMessage({ type: 'CLEAR_CACHES' }, [channel.port2]);
  });
}

export async function clearAppCaches(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const worker = navigator.serviceWorker.controller ?? reg?.active ?? reg?.waiting;
      if (worker) {
        await sendSwClearWithAck(worker);
      }
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      // Always keep the strictly public offline shell cache; purge runtime caches.
      await Promise.all(keys.filter((k) => !k.startsWith(SHELL_CACHE_PREFIX)).map((k) => caches.delete(k)));
    }
  } catch {
    // Best-effort cleanup
  }
}
