"use client";
import { useState } from 'react';

const PLATES = [
  { w: 25, h: 120, c: '#e5171c' },
  { w: 20, h: 108, c: '#c41016' },
  { w: 15, h: 92, c: '#c4c7cf' },
  { w: 10, h: 76, c: '#8d919b' },
  { w: 5, h: 60, c: '#5b5f6a' },
  { w: 2.5, h: 46, c: '#3b3e48' },
];

function platesFor(total: number) {
  let side = Math.max(0, (total - 20) / 2);
  const out: { w: number; h: number; c: string }[] = [];
  for (const p of PLATES) {
    while (side >= p.w - 1e-6 && out.length < 9) { out.push(p); side -= p.w; }
  }
  return out;
}

export function OneRmCalc() {
  const [weight, setWeight] = useState(80);
  const [reps, setReps] = useState(5);
  const e1rm = reps === 1 ? weight : Math.round(weight * (1 + reps / 30) * 2) / 2;
  const plates = platesFor(Math.round(e1rm / 2.5) * 2.5);

  return (
    <div className="grid items-center gap-10 lg:grid-cols-2">
      <div>
        <p className="text-xs font-extrabold uppercase tracking-widest text-[#ff6b6b]">Try it</p>
        <h2 className="font-display mt-2 text-3xl font-black uppercase leading-[1.05] !text-white sm:text-5xl">
          What&apos;s your <span className="text-[#e5171c]">max?</span>
        </h2>
        <div className="mt-8 space-y-6">
          {[
            ['Weight lifted', `${weight} kg`, 20, 200, 2.5, weight, setWeight],
            ['Reps', `${reps}`, 1, 12, 1, reps, setReps],
          ].map(([label, val, min, max, step, v, set]) => (
            <label key={label as string} className="block">
              <span className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-neutral-400">
                {label as string}<span className="text-base font-black text-white">{val as string}</span>
              </span>
              <input
                type="range" min={min as number} max={max as number} step={step as number} value={v as number}
                onChange={(e) => (set as (n: number) => void)(Number(e.target.value))}
                className="mt-3 h-1.5 w-full cursor-pointer accent-[#e5171c]"
              />
            </label>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#171920] p-6 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-wider text-neutral-400">Estimated 1RM</p>
        <p className="font-display mt-1 text-6xl font-black text-white sm:text-7xl">
          {e1rm}<span className="ml-1 text-2xl text-[#e5171c]">kg</span>
        </p>
        <svg viewBox="0 0 360 130" className="mt-6 w-full" aria-label="Barbell loaded with plates">
          <rect x="0" y="62" width="360" height="6" rx="3" fill="#8d919b" />
          <rect x="150" y="56" width="10" height="18" fill="#c4c7cf" />
          {plates.map((p, i) => (
            <rect key={`l${i}`} x={150 - 12 * (i + 1)} y={65 - p.h / 2} width="10" height={p.h} rx="2" fill={p.c} />
          ))}
          {plates.map((p, i) => (
            <rect key={`r${i}`} x={200 + 12 * i} y={65 - p.h / 2} width="10" height={p.h} rx="2" fill={p.c} />
          ))}
          <rect x="190" y="56" width="10" height="18" fill="#c4c7cf" />
        </svg>
        <p className="mt-3 text-xs text-neutral-500">Epley formula · tracked automatically in Fit N Track</p>
      </div>
    </div>
  );
}
