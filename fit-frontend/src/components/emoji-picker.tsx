'use client';

import { useEffect, useRef, useState } from 'react';

/** A small, fixed set that fits a coaching chat. The keyboard's own emoji panel works too. */
const GROUPS: { label: string; emojis: string[] }[] = [
  { label: 'Smileys', emojis: ['😀', '😄', '😁', '😊', '🙂', '😉', '😍', '🥳', '😎', '🤩', '😅', '😂', '🤔', '😮', '😴', '😓', '😢', '😤', '🙏', '🤗'] },
  { label: 'Training', emojis: ['💪', '🏋️', '🏃', '🚴', '🧘', '🤸', '🥇', '🏆', '🔥', '⚡', '💯', '✅', '🎯', '📈', '⏱️', '🩹'] },
  { label: 'Hands', emojis: ['👍', '👏', '🙌', '👌', '✌️', '🤝', '👋', '🤞', '👊', '✋'] },
  { label: 'Other', emojis: ['❤️', '💙', '💚', '⭐', '🌟', '🎉', '💧', '🎵', '💤', '😌', '☀️', '🌙'] },
];

export function EmojiPicker({ onPick, disabled }: { onPick: (emoji: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        className="btn btn-quiet h-10 w-10 !px-0 text-xl"
        aria-label="Add an emoji"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        🙂
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="Emojis"
          className="panel absolute bottom-12 left-0 z-20 w-[18.5rem] max-w-[calc(100vw-2rem)] p-3 shadow-[0_8px_30px_rgba(23,35,59,0.14)]"
        >
          {GROUPS.map((g) => (
            <div key={g.label} className="mb-2 last:mb-0">
              <p className="label mb-1">{g.label}</p>
              <div className="grid grid-cols-8 gap-0.5">
                {g.emojis.map((e) => (
                  <button
                    key={e}
                    type="button"
                    className="flex h-8 w-8 items-center justify-center rounded-md text-xl hover:bg-paper"
                    aria-label={`Insert ${e}`}
                    onClick={() => onPick(e)}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
