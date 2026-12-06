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

/**
 * Clean, responsive SVG bar chart for backend progress & wellbeing series.
 * Handles single-point and multi-point ranges cleanly with hover readout and goal line.
 */
export function BarChart({
  points,
  unit,
  goal,
  height = 210,
  emptyText = 'No readings yet',
}: {
  points: Point[];
  unit?: string;
  goal?: number | null;
  height?: number;
  emptyText?: string;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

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

  const H = height;
  const L = 44;
  const R = 16;
  const T = 26;
  const B = 28;
  const plotW = Math.max(120, W - L - R);
  const plotH = Math.max(60, H - T - B);

  const vals = points.map((p) => p.value).concat(goal ? [goal] : []);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const spread = rawMax - rawMin;
  // Ground bars cleanly at 0 for low/small values, or a comfortable baseline for body weight.
  const yMin = rawMin > 15 && spread < rawMin * 0.4 ? Math.max(0, Math.floor(rawMin - Math.max(2, spread * 0.35))) : 0;
  let yMax = rawMax + Math.max(1, (rawMax - yMin) * 0.16);
  if (yMax <= yMin) yMax = yMin + 2;

  const y = (v: number) => T + ((yMax - v) * plotH) / (yMax - yMin);
  const baseLineY = T + plotH;

  const n = points.length;
  const slotW = plotW / n;
  const barW = Math.min(48, Math.max(8, slotW * 0.58));
  const barX = (i: number) => L + i * slotW + (slotW - barW) / 2;
  const centerX = (i: number) => L + i * slotW + slotW / 2;

  const ticks = [0, 1, 2, 3].map((i) => yMin + ((yMax - yMin) * i) / 3);
  const first = points[0];
  const last = points[n - 1];
  const activeIdx = hoverIdx !== null && hoverIdx < n ? hoverIdx : null;
  const labelStep = n <= 8 ? 1 : Math.ceil(n / 6);

  return (
    <div ref={box} className="w-full select-none">
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-labelledby={id}
        className="block overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <title id={id}>
          {`Readings from ${fmtDay(first.date)} to ${fmtDay(last.date)}, latest ${last.value}${unit ? ' ' + unit : ''}`}
        </title>

        {/* Horizontal gridlines + Y-axis labels */}
        {ticks.map((t, i) => (
          <g key={i}>
            <line
              x1={L}
              x2={W - R}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--color-rule)"
              strokeDasharray={i === 0 ? undefined : '3 4'}
              strokeWidth="1"
            />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-ink-3)">
              {Math.round(t * 10) / 10}
            </text>
          </g>
        ))}

        {/* Optional goal dashed line */}
        {goal ? (
          <g>
            <line
              x1={L}
              x2={W - R}
              y1={y(goal)}
              y2={y(goal)}
              stroke="var(--color-green)"
              strokeDasharray="5 4"
              strokeWidth="1.5"
            />
            <text x={W - R} y={y(goal) - 5} textAnchor="end" fontSize="11" fontWeight="600" fill="var(--color-green)">
              Goal {goal}{unit ? ` ${unit}` : ''}
            </text>
          </g>
        ) : null}

        {/* Bars */}
        {points.map((p, i) => {
          const bx = barX(i);
          const by = Math.min(baseLineY - 2, y(p.value));
          const bh = Math.max(2, baseLineY - by);
          const isLatest = i === n - 1;
          const isHovered = activeIdx === i;
          const showValue = isHovered || (activeIdx === null && (n <= 12 || isLatest));
          const showDate = n === 1 || i === n - 1 || i % labelStep === 0;
          const rx = Math.min(6, barW / 2);

          return (
            <g
              key={`${p.date}-${i}`}
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(i)}
              onClick={() => setHoverIdx(i === hoverIdx ? null : i)}
            >
              {/* Invisible full-column hit target for easy hovering */}
              <rect x={L + i * slotW} y={T} width={slotW} height={plotH + B} fill="transparent" />

              {/* Bar with rounded top corners */}
              <path
                d={`M${bx},${baseLineY} L${bx},${by + rx} Q${bx},${by} ${bx + rx},${by} L${bx + barW - rx},${by} Q${bx + barW},${by} ${bx + barW},${by + rx} L${bx + barW},${baseLineY} Z`}
                fill="var(--color-blue)"
                fillOpacity={isHovered ? 1 : isLatest ? 0.92 : 0.36}
                className="transition-[fill-opacity] duration-150"
              />

              {/* Value label above bar */}
              {showValue ? (
                <text
                  x={centerX(i)}
                  y={Math.max(12, by - 6)}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={isHovered || isLatest ? '700' : '600'}
                  fill={isHovered || isLatest ? 'var(--color-ink)' : 'var(--color-ink-2)'}
                >
                  {p.value}{isHovered && unit ? ` ${unit}` : ''}
                </text>
              ) : null}

              {/* X-axis date label */}
              {showDate ? (
                <text
                  x={centerX(i)}
                  y={H - 6}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={isHovered ? '700' : '500'}
                  fill={isHovered ? 'var(--color-ink)' : 'var(--color-ink-3)'}
                >
                  {fmtDay(p.date)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const PIE_PALETTE = [
  '#d64014', // Signal Ember (latest)
  '#0f766e', // Pine Teal
  '#111214', // Deep Carbon
  '#f59e0b', // Amber
  '#6366f1', // Indigo
  '#0ea5e9', // Sky
  '#ec4899', // Rose
  '#84cc16', // Lime
] as const;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function donutArcPath(cx: number, cy: number, outerR: number, innerR: number, startAngle: number, endAngle: number) {
  const startOuter = polarToCartesian(cx, cy, outerR, endAngle);
  const endOuter = polarToCartesian(cx, cy, outerR, startAngle);
  const startInner = polarToCartesian(cx, cy, innerR, endAngle);
  const endInner = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return [
    `M ${startOuter.x.toFixed(2)} ${startOuter.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 0 ${endOuter.x.toFixed(2)} ${endOuter.y.toFixed(2)}`,
    `L ${endInner.x.toFixed(2)} ${endInner.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 1 ${startInner.x.toFixed(2)} ${startInner.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/**
 * Interactive donut/pie chart for backend progress & wellbeing readings.
 * Renders a crisp full-ring readout for single readings and proportional
 * multi-color slices with interactive legend for multi-day trends.
 */
export function PieChart({
  points,
  unit,
  goal,
  height = 210,
  emptyText = 'No readings yet',
}: {
  points: Point[];
  unit?: string;
  goal?: number | null;
  height?: number;
  emptyText?: string;
}) {
  const id = useId();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return <div className="faint flex items-center justify-center text-sm" style={{ height }}>{emptyText}</div>;
  }

  // Show up to the latest 8 entries in reverse-chronological order (latest first = Signal Ember).
  const slicePoints = points.slice(-8).reverse();
  const positiveSum = slicePoints.reduce((acc, p) => acc + Math.max(0.001, Math.abs(p.value)), 0);
  const activeIdx = hoverIdx !== null && hoverIdx < slicePoints.length ? hoverIdx : 0;
  const active = slicePoints[activeIdx];
  const latest = slicePoints[0];

  const size = Math.min(200, Math.max(156, height - 10));
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.43;
  const innerR = size * 0.28;

  let cursor = 0;
  const slices = slicePoints.map((p, i) => {
    const share = Math.max(0.001, Math.abs(p.value)) / positiveSum;
    const sweep = slicePoints.length === 1 ? 359.99 : share * 360;
    const startAngle = cursor;
    const endAngle = cursor + sweep;
    cursor = endAngle;
    return {
      point: p,
      index: i,
      color: PIE_PALETTE[i % PIE_PALETTE.length],
      pct: Math.round(share * 100),
      startAngle,
      endAngle,
    };
  });

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:justify-between">
      {/* Donut / Pie Graphic */}
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-labelledby={id}
          className="block overflow-visible"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <title id={id}>
            {`Latest reading ${latest.value}${unit ? ' ' + unit : ''} on ${fmtDay(latest.date)}`}
          </title>

          {slices.map((s) => {
            const isActive = activeIdx === s.index;
            const rOut = isActive && slices.length > 1 ? outerR + 4 : outerR;
            const d =
              slices.length === 1
                ? undefined
                : donutArcPath(cx, cy, rOut, innerR, s.startAngle, s.endAngle);

            return slices.length === 1 ? (
              <circle
                key={`${s.point.date}-${s.index}`}
                cx={cx}
                cy={cy}
                r={(outerR + innerR) / 2}
                fill="none"
                stroke={s.color}
                strokeWidth={outerR - innerR}
              />
            ) : (
              <path
                key={`${s.point.date}-${s.index}`}
                d={d}
                fill={s.color}
                stroke="var(--color-surface)"
                strokeWidth="2.5"
                opacity={hoverIdx === null || isActive ? 1 : 0.45}
                className="cursor-pointer transition-all duration-150"
                onMouseEnter={() => setHoverIdx(s.index)}
                onClick={() => setHoverIdx(s.index)}
              />
            );
          })}
        </svg>

        {/* Center Readout */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[0.65rem] font-bold uppercase tracking-wider text-ink-3">
            {fmtDay(active.date)}
          </span>
          <span className="mt-0.5 text-xl font-extrabold tracking-tight text-ink">
            {active.value}
            {unit ? <span className="ml-0.5 text-xs font-semibold text-ink-2">{unit}</span> : null}
          </span>
        </div>
      </div>

      {/* Interactive Legend & Summary */}
      <div className="w-full flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2 text-xs">
          <span className="font-bold uppercase tracking-wider text-ink-3">
            {slicePoints.length === 1 ? 'Latest Reading' : `Recent ${slicePoints.length} Readings`}
          </span>
          {goal ? (
            <span className="rounded-full bg-green-tint px-2.5 py-0.5 font-bold text-green">
              Goal: {goal}{unit ? ` ${unit}` : ''}
            </span>
          ) : null}
        </div>

        <div className="grid gap-1.5 sm:grid-cols-2">
          {slices.map((s) => {
            const isActive = activeIdx === s.index;
            return (
              <button
                key={`${s.point.date}-${s.index}`}
                type="button"
                onMouseEnter={() => setHoverIdx(s.index)}
                onMouseLeave={() => setHoverIdx(null)}
                onClick={() => setHoverIdx(s.index)}
                className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                  isActive ? 'bg-paper ring-1 ring-rule-strong' : 'hover:bg-paper/70'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                  <span className="font-semibold text-ink-2">{fmtDay(s.point.date)}</span>
                </span>
                <span className="font-bold text-ink">
                  {s.point.value}{unit ? ` ${unit}` : ''}
                  {slices.length > 1 ? <span className="ml-1.5 font-normal text-ink-3">({s.pct}%)</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>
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
