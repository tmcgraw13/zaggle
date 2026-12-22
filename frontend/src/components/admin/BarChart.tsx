"use client";

import { useState } from "react";

export interface BarDatum {
  label: string; // e.g. "2026-12-21"
  value: number;
}

interface BarChartProps {
  title: string;
  data: BarDatum[];
  format?: (v: number) => string;
  /** Short date label for the x-axis ticks and tooltip */
  formatLabel?: (label: string) => string;
}

const W = 600;
const H = 180;
const PAD = { top: 12, right: 8, bottom: 24, left: 36 };
const BAR_COLOR = "#C6F432"; // single series: one hue (zap), validated vs the dark surface

/** Round a max up to a friendly axis value (1, 2, 5 × 10^n). */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 5, 10]) if (v <= m * exp) return m * exp;
  return 10 * exp;
}

const shortDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
};

/**
 * Single-series bar chart (one per metric; no dual axes). Thin bars with
 * rounded data-ends anchored to the baseline, 2px gaps, recessive grid,
 * hover/tap tooltip, and a table view for screen readers.
 */
export default function BarChart({ title, data, format = (v) => String(v), formatLabel = shortDate }: BarChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(1, data.length);
  const barW = Math.max(2, slot - 2); // 2px surface gap between bars
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  const xTicks = data.length > 2 ? [0, Math.floor((data.length - 1) / 2), data.length - 1] : data.map((_, i) => i);
  const total = data.reduce((s, d) => s + d.value, 0);

  return (
    <figure className="glass !rounded-2xl p-4">
      <figcaption className="flex items-baseline justify-between mb-2">
        <span className="text-sm font-bold">{title}</span>
        <span className="text-xs text-white/40 tabular-nums">
          {format(total)} total · {data.length} days
        </span>
      </figcaption>

      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`${title}, bar chart`}>
          {/* grid + y labels */}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.08)" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="rgba(255,255,255,0.45)">
                {format(t)}
              </text>
            </g>
          ))}

          {/* bars */}
          {data.map((d, i) => {
            const x = PAD.left + i * slot + (slot - barW) / 2;
            const top = y(d.value);
            const h = PAD.top + plotH - top;
            const r = Math.min(4, barW / 2, h);
            return (
              <g key={d.label}>
                {d.value > 0 && (
                  <path
                    d={`M${x},${PAD.top + plotH} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${PAD.top + plotH} Z`}
                    fill={BAR_COLOR}
                    opacity={hover === null || hover === i ? 1 : 0.45}
                  />
                )}
                {/* hit target: the whole column, bigger than the mark */}
                <rect
                  x={PAD.left + i * slot}
                  y={PAD.top}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => setHover(hover === i ? null : i)}
                />
              </g>
            );
          })}

          {/* baseline + x labels */}
          <line x1={PAD.left} x2={W - PAD.right} y1={PAD.top + plotH} y2={PAD.top + plotH} stroke="rgba(255,255,255,0.2)" />
          {xTicks.map((i) => (
            <text
              key={i}
              x={PAD.left + i * slot + slot / 2}
              y={H - 6}
              textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"}
              fontSize={11}
              fill="rgba(255,255,255,0.45)"
            >
              {data[i] ? formatLabel(data[i].label) : ""}
            </text>
          ))}
        </svg>

        {hover !== null && data[hover] && (
          <div
            className="pointer-events-none absolute -top-2 px-2.5 py-1.5 rounded-lg bg-ink-700 border border-white/10 text-xs shadow-xl whitespace-nowrap"
            style={{
              left: `${((PAD.left + hover * slot + slot / 2) / W) * 100}%`,
              transform: "translate(-50%, -100%)",
            }}
          >
            <span className="text-white/50">{formatLabel(data[hover].label)}</span>{" "}
            <span className="font-bold tabular-nums">{format(data[hover].value)}</span>
          </div>
        )}
      </div>

      <details className="mt-2">
        <summary className="text-[11px] text-white/40 cursor-pointer select-none">View as table</summary>
        <table className="w-full mt-2 text-xs tabular-nums">
          <thead>
            <tr className="text-white/40 text-left">
              <th className="font-semibold py-1">Day</th>
              <th className="font-semibold py-1 text-right">{title}</th>
            </tr>
          </thead>
          <tbody>
            {[...data].reverse().map((d) => (
              <tr key={d.label} className="border-t border-white/5">
                <td className="py-1 text-white/60">{formatLabel(d.label)}</td>
                <td className="py-1 text-right">{format(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
