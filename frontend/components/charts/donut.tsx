"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";

export type DonutSegment = { key: string; label: string; value: number; color: string };

type Props = {
  segments: DonutSegment[];
  centerLabel: string;
  formatValue?: (value: number) => string;
  size?: number;
};

const STROKE = 16;
// A 2px gap in the surface colour between segments, expressed as arc length.
const GAP = 2;

/** Part-to-whole ring with a legend; hovering a segment or legend row shows it in the centre. */
export function Donut({ segments, centerLabel, formatValue = String, size = 176 }: Props) {
  const reduceMotion = useReducedMotion();
  const [hovered, setHovered] = useState<string | null>(null);
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = (size - STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const visible = segments.filter((segment) => segment.value > 0);
  const focus = visible.find((segment) => segment.key === hovered) ?? null;

  let offset = 0;
  const arcs = visible.map((segment) => {
    const length = (segment.value / (total || 1)) * circumference;
    const arc = { ...segment, dash: Math.max(0, length - (visible.length > 1 ? GAP : 0)), offset };
    offset += length;
    return arc;
  });

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgb(var(--app-fg, 255 255 255) / 0.05)" strokeWidth={STROKE} />
          {arcs.map((arc, index) => (
            <motion.circle
              key={arc.key}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={arc.color}
              strokeWidth={focus?.key === arc.key ? STROKE + 4 : STROKE}
              strokeDashoffset={-arc.offset}
              initial={reduceMotion ? false : { strokeDasharray: `0 ${circumference}` }}
              animate={{ strokeDasharray: `${arc.dash} ${circumference}`, opacity: focus && focus.key !== arc.key ? 0.35 : 1 }}
              transition={{ duration: 0.9, delay: 0.15 + index * 0.12, ease: [0.16, 1, 0.3, 1] }}
              onPointerEnter={() => setHovered(arc.key)}
              onPointerLeave={() => setHovered(null)}
              className="cursor-pointer transition-[stroke-width]"
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-[28px] font-semibold leading-none tracking-tight text-white tabular-nums">{formatValue(focus ? focus.value : total)}</div>
            <div className="mt-1.5 max-w-[110px] text-[11px] leading-4 text-slate-400">{focus ? focus.label : centerLabel}</div>
          </div>
        </div>
      </div>

      <ul className="w-full min-w-0 space-y-1">
        {segments.map((segment) => {
          const share = total ? Math.round((segment.value / total) * 100) : 0;
          return (
            <li key={segment.key}>
              <button
                type="button"
                onPointerEnter={() => setHovered(segment.key)}
                onPointerLeave={() => setHovered(null)}
                onFocus={() => setHovered(segment.key)}
                onBlur={() => setHovered(null)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition ${hovered === segment.key ? "bg-white/[0.05]" : ""}`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: segment.color }} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-slate-300">{segment.label}</span>
                <span className="tabular-nums text-white">{formatValue(segment.value)}</span>
                <span className="w-10 text-right text-xs tabular-nums text-slate-500">{share}%</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
