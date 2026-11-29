'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  detectInAppBrowser,
  isAppleTouchDevice,
  isInstallDismissed,
  isIosNonSafariBrowser,
  isIosSafari,
  isStandaloneMode,
  markInstallDismissed,
  type BeforeInstallPromptEvent,
  type InAppBrowserKind,
} from '@/lib/pwa';

interface PwaContextValue {
  ready: boolean;
  standalone: boolean;
  isApple: boolean;
  iosSafari: boolean;
  iosAltBrowser: boolean;
  inAppBrowser: InAppBrowserKind;
  canNativeInstall: boolean;
  updateReady: boolean;
  guideOpen: boolean;
  isDismissed: (userId?: string) => boolean;
  openGuide: () => void;
  closeGuide: () => void;
  dismissPrompt: (userId?: string) => void;
  triggerNativeInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  applyUpdate: () => void;
}

const PwaContext = createContext<PwaContextValue | null>(null);

export function PwaProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [isApple, setIsApple] = useState(false);
  const [iosSafari, setIosSafari] = useState(false);
  const [iosAltBrowser, setIosAltBrowser] = useState(false);
  const [inAppBrowser, setInAppBrowser] = useState<InAppBrowserKind>(null);
  const [dismissVersion, setDismissVersion] = useState(0);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    setStandalone(isStandaloneMode());
    setIsApple(isAppleTouchDevice());
    setIosSafari(isIosSafari());
    setIosAltBrowser(isIosNonSafariBrowser());
    setInAppBrowser(detectInAppBrowser());
    setReady(true);

    const mm = window.matchMedia('(display-mode: standalone)');
    const onModeChange = () => setStandalone(isStandaloneMode());
    mm.addEventListener?.('change', onModeChange);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setStandalone(true);
      setGuideOpen(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    let reloading = false;
    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };

    if ('serviceWorker' in navigator && process.env.NODE_ENV !== 'test') {
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => {
          if (reg.waiting) setWaitingWorker(reg.waiting);
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                setWaitingWorker(reg.waiting ?? installing);
              }
            });
          });
        })
        .catch(() => undefined);
    }

    return () => {
      mm.removeEventListener?.('change', onModeChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      }
    };
  }, []);

  const isDismissed = useCallback(
    (userId?: string) => {
      void dismissVersion;
      return ready ? isInstallDismissed(userId) : false;
    },
    [ready, dismissVersion],
  );

  const dismissPrompt = useCallback((userId?: string) => {
    markInstallDismissed(userId);
    setDismissVersion((v) => v + 1);
  }, []);

  const triggerNativeInstall = useCallback(async () => {
    if (!deferredPrompt) return 'unavailable' as const;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
      setStandalone(true);
    }
    return outcome;
  }, [deferredPrompt]);

  const applyUpdate = useCallback(() => {
    if (!waitingWorker) return;
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  }, [waitingWorker]);

  return (
    <PwaContext.Provider
      value={{
        ready,
        standalone,
        isApple,
        iosSafari,
        iosAltBrowser,
        inAppBrowser,
        canNativeInstall: deferredPrompt !== null,
        updateReady: waitingWorker !== null,
        guideOpen,
        isDismissed,
        openGuide: () => setGuideOpen(true),
        closeGuide: () => setGuideOpen(false),
        dismissPrompt,
        triggerNativeInstall,
        applyUpdate,
      }}
    >
      {children}
    </PwaContext.Provider>
  );
}

export function usePwa(): PwaContextValue {
  const ctx = useContext(PwaContext);
  if (!ctx) throw new Error('usePwa must be used inside PwaProvider');
  return ctx;
}
