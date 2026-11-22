'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { fmtDay } from '@/lib/format';

export interface Point { date: string; value: number }

/**
 * A plain line chart for one series. No library: the shapes are few and the
 * labels are drawn as real text so they stay readable and selectable.
 */
export function LineChart({ points, unit, goal, height = 200, emptyText = 'No readings yet' }: { points: Point[]; unit?: string; goal?: number | null; height?: number; emptyText?: string }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [points.length === 0]); // eslint-disable-line react-hooks/exhaustive-deps
  if (points.length === 0) {
    return <div className="faint flex items-center justify-center text-sm" style={{ height }}>{emptyText}</div>;
  }
  const H = height, L = 40, R = 14, T = 12, B = 26;
  const vals = points.map((p) => p.value).concat(goal ? [goal] : []);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.12;
  min -= pad; max += pad;
  const x = (i: number) => (points.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (points.length - 1));
  const y = (v: number) => T + ((max - v) * (H - T - B)) / (max - min);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const ticks = [0, 1, 2, 3].map((i) => min + ((max - min) * i) / 3);
  const first = points[0], last = points[points.length - 1];

  return (
    <div ref={box} className="w-full">
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={id} className="block">
      <title id={id}>{`Readings from ${fmtDay(first.date)} to ${fmtDay(last.date)}, latest ${last.value}${unit ? ' ' + unit : ''}`}</title>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--color-rule)" strokeWidth="1" />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-ink-3)">{Math.round(t * 10) / 10}</text>
        </g>
      ))}
      {goal ? (
        <g>
          <line x1={L} x2={W - R} y1={y(goal)} y2={y(goal)} stroke="var(--color-green)" strokeDasharray="5 4" strokeWidth="1.5" />
          <text x={W - R} y={y(goal) - 5} textAnchor="end" fontSize="11" fill="var(--color-green)">Goal {goal}</text>
        </g>
      ) : null}
      <path d={path} fill="none" stroke="var(--color-blue)" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
      {points.length <= 40 && points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r="2.8" fill="var(--color-surface)" stroke="var(--color-blue)" strokeWidth="1.75" />)}
      <circle cx={x(points.length - 1)} cy={y(last.value)} r="4.5" fill="var(--color-blue)" />
      <text x={L} y={H - 6} fontSize="11" fill="var(--color-ink-3)">{fmtDay(first.date)}</text>
      <text x={W - R} y={H - 6} textAnchor="end" fontSize="11" fill="var(--color-ink-3)">{fmtDay(last.date)}</text>
    </svg>
    </div>
  );
}

/** Seven small pips for "workouts this week". Filled pips are completed sessions. */
export function WeekPips({ done, target = 7 }: { done: number; target?: number }) {
  return (
    <span className="inline-flex items-center gap-[3px]" aria-label={`${done} workouts this week`}>
      {Array.from({ length: target }).map((_, i) => (
        <span key={i} className={`h-3.5 w-1.5 rounded-[2px] ${i < done ? 'bg-blue' : 'bg-rule'}`} />
      ))}
    </span>
  );
}
