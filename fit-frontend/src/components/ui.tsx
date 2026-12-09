'use client';

import clsx from 'clsx';
import { useEffect, useRef, type ReactNode } from 'react';
import { initials } from '@/lib/format';

export function PageHeader({ title, note, actions }: { title: string; note?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 border-b border-rule pb-5">
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {note ? <p className="muted mt-1.5 max-w-[62ch] text-[0.95rem]">{note}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
    </header>
  );
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={clsx('block', className)}>
      <span className="label mb-1 block">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-[0.8rem] text-red">{error}</span> : hint ? <span className="faint mt-1 block text-[0.8rem]">{hint}</span> : null}
    </label>
  );
}

export type Tone = 'green' | 'yellow' | 'red' | 'blue' | 'none';
export const Plate = ({ tone, className }: { tone: Tone; className?: string }) => <span aria-hidden className={clsx('plate', `plate-${tone}`, className)} />;
export const Chip = ({ tone = 'grey', children }: { tone?: 'green' | 'yellow' | 'red' | 'blue' | 'grey'; children: ReactNode }) => (
  <span className={clsx('chip', `chip-${tone}`)}>{children}</span>
);

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      className="inline-flex flex-none items-center justify-center rounded-full bg-blue-tint font-bold text-blue-deep ring-1 ring-[#ffd4c4]"
    >
      {initials(name)}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={clsx('animate-pulse rounded bg-surface-2', className)} />;
}

export function LoadingRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-5" />
      ))}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-paper text-ink-3" aria-hidden>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <line x1="9" y1="12" x2="15" y2="12" />
        </svg>
      </div>
      <p className="text-base font-bold text-ink">{title}</p>
      {children ? <p className="muted mx-auto mt-1.5 max-w-[46ch] text-sm">{children}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorNote({ error, retry }: { error: unknown; retry?: () => void }) {
  const text = error instanceof Error ? error.message : 'Something went wrong.';
  return (
    <div role="alert" className="flex items-start gap-3 rounded-[var(--radius-panel)] border border-[#e8c3be] bg-red-tint px-4 py-3 text-sm">
      <Plate tone="red" className="mt-0.5" />
      <div className="flex-1">
        <p>{text}</p>
      </div>
      {retry ? (
        <button className="btn btn-text" onClick={retry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

/** Native <dialog>: focus trap, escape and backdrop come from the browser. */
export function Sheet({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Start on the first field, not on the Close button.
      const first = d.querySelector<HTMLElement>('input:not([readonly]), textarea, select');
      (first ?? d).focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={clsx('sheet', wide && 'wide')}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open ? (
        <div className="flex max-h-[calc(100dvh-1.5rem-var(--safe-area-top)-var(--safe-area-bottom))] flex-col">
          <div className="flex shrink-0 items-center justify-between gap-4 border-b border-rule px-5 py-3.5">
            <h2 className="section-title">{title}</h2>
            <button className="btn btn-text min-h-[44px] min-w-[44px]" onClick={onClose} aria-label="Close">
              Close
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
          {footer ? <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-rule bg-surface-2 px-5 py-3 pb-[max(0.75rem,var(--safe-area-bottom))]">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}

export function ConfirmSheet({
  open, onClose, title, body, confirmLabel, danger, busy, onConfirm,
}: { open: boolean; onClose: () => void; title: string; body: ReactNode; confirmLabel: string; danger?: boolean; busy?: boolean; onConfirm: () => void }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button className={clsx('btn', danger ? 'btn-danger' : 'btn-primary')} disabled={busy} onClick={onConfirm}>
            {busy ? 'Working…' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="muted">{body}</div>
    </Sheet>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div role="tablist" className="mb-6 inline-flex max-w-full gap-1 overflow-x-auto rounded-[var(--radius-control)] border border-rule bg-surface p-1 shadow-xs">
      {items.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={clsx(
            'whitespace-nowrap rounded-[6px] px-3.5 py-1.5 text-[0.88rem] font-semibold transition-colors',
            value === t.id ? 'bg-ink text-paper shadow-xs' : 'text-ink-2 hover:bg-paper hover:text-ink',
          )}
        >
          {t.label}
          {t.count ? (
            <span className={clsx('ml-1.5 rounded-full px-1.5 py-px text-xs font-bold', value === t.id ? 'bg-blue text-white' : 'bg-blue-tint text-blue-deep')}>
              {t.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function Pager({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (p: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t border-rule px-4 py-3 text-sm">
      <span className="muted">Page {page} of {totalPages}</span>
      <div className="flex gap-2">
        <button className="btn btn-quiet btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        <button className="btn btn-quiet btn-sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}

/** Small value-with-label pair used in client summaries. */
export function Figure({ label, value, unit, tone }: { label: string; value: ReactNode; unit?: string; tone?: Tone }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        {tone ? <Plate tone={tone} className="!h-3.5" /> : null}
        <span className="text-xs font-bold uppercase tracking-wider text-ink-3">{label}</span>
      </div>
      <p className="mt-1.5 text-[1.7rem] font-bold leading-none tracking-tight text-ink">
        {value}
        {unit ? <span className="faint ml-1 text-sm font-semibold">{unit}</span> : null}
      </p>
    </div>
  );
}
