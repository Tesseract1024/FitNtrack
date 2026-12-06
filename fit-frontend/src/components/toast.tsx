'use client';

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { errorText } from '@/lib/api';

interface Toast { id: number; kind: 'ok' | 'error'; text: string }
interface ToastApi { ok: (t: string) => void; error: (e: unknown) => void }

const Ctx = createContext<ToastApi | null>(null);

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useToast outside ToastProvider');
  return c;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const seq = useRef(0);

  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++seq.current;
    setItems((x) => [...x, { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);

  const api: ToastApi = {
    ok: (t) => push('ok', t),
    error: (e) => push('error', errorText(e)),
  };

  return (
    <Ctx.Provider value={api}>
      {children}
      <div aria-live="polite" className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 lg:bottom-4">
        {items.map((t) => (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className="flex items-start gap-3 rounded-[var(--radius-panel)] border border-rule bg-surface px-3.5 py-3 text-sm shadow-[0_8px_24px_rgba(23,35,59,0.14)]"
          >
            <span className={`plate mt-0.5 ${t.kind === 'error' ? 'plate-red' : 'plate-green'}`} />
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
