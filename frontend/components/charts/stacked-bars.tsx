"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useState, type PointerEvent } from "react";
import { labelIndexes, niceTicks, useWidth } from "./scale";

export type StackSeries = { key: string; label: string; color: string };
export type StackPoint = { key: string; label: string; detail: string; values: Record<string, number> };

const PAD = { top: 12, right: 8, bottom: 26, left: 40 };
// Gap in the surface colour between stacked segments.
const GAP = 2;

/** Columns stacked from the first series up, with a legend, hover tooltip and a screen-reader table. */
export function StackedBars({ points, series, height = 240, format = (value: number) => value.toLocaleString("en-IN") }: {
  points: StackPoint[];
  series: StackSeries[];
  height?: number;
  format?: (value: number) => string;
}) {
  const [wrapper, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const reduce = useReducedMotion();
  const totals = points.map((point) => series.reduce((sum, item) => sum + (point.values[item.key] ?? 0), 0));
  const ticks = niceTicks(Math.max(0, ...totals));
  const top = ticks[ticks.length - 1] || 1;
  const innerWidth = Math.max(0, width - PAD.left - PAD.right);
  const innerHeight = height - PAD.top - PAD.bottom;
  const band = points.length ? innerWidth / points.length : 0;
  const barWidth = Math.max(2, Math.min(24, band * 0.62));
  const y = (value: number) => PAD.top + innerHeight - (value / top) * innerHeight;
  const baseline = PAD.top + innerHeight;
  const labels = labelIndexes(points.length, width < 520 ? 4 : 7);

  const onPointer = (event: PointerEvent<SVGSVGElement>) => {
    const relative = event.clientX - event.currentTarget.getBoundingClientRect().left - PAD.left;
    setActive(Math.min(points.length - 1, Math.max(0, Math.floor(relative / (band || 1)))));
  };

  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400" aria-label="Legend">
        {series.map((item) => (
          <li key={item.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: item.color }} aria-hidden />
            {item.label}
          </li>
        ))}
      </ul>
      <div ref={wrapper} className="relative w-full" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} aria-hidden onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setActive(null)} className="block touch-pan-y">
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} stroke="rgb(var(--app-fg, 255 255 255) / 0.06)" />
                <text x={PAD.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-slate-500 text-[10.5px] tabular-nums">{format(tick)}</text>
              </g>
            ))}
            <line x1={PAD.left} x2={width - PAD.right} y1={baseline} y2={baseline} stroke="rgb(var(--app-fg, 255 255 255) / 0.14)" />
            {labels.map((index) => (
              <text key={points[index].key} x={PAD.left + band * index + band / 2} y={height - 7} textAnchor="middle" className="fill-slate-500 text-[10.5px]">{points[index].label}</text>
            ))}
            {points.map((point, index) => {
              const x = PAD.left + band * index + (band - barWidth) / 2;
              let cursor = baseline;
              return (
                <motion.g
                  key={point.key}
                  initial={reduce ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: active === null || active === index ? 1 : 0.4, y: 0 }}
                  transition={{ duration: 0.5, delay: reduce ? 0 : Math.min(index * 0.015, 0.4) }}
                >
                  {series.map((item, seriesIndex) => {
                    const value = point.values[item.key] ?? 0;
                    if (!value) return null;
                    const segmentHeight = baseline - y(value);
                    const isTop = series.slice(seriesIndex + 1).every((next) => !(point.values[next.key] ?? 0));
                    const gap = cursor === baseline ? 0 : GAP;
                    const rectTop = cursor - segmentHeight;
                    const visibleHeight = Math.max(1, segmentHeight - gap);
                    cursor = rectTop;
                    const radius = isTop ? Math.min(4, barWidth / 2, visibleHeight) : 0;
                    const bottom = rectTop + visibleHeight;
                    const d = `M${x},${bottom} V${rectTop + radius} Q${x},${rectTop} ${x + radius},${rectTop} H${x + barWidth - radius} Q${x + barWidth},${rectTop} ${x + barWidth},${rectTop + radius} V${bottom} Z`;
                    return <path key={item.key} d={d} fill={item.color} />;
                  })}
                </motion.g>
              );
            })}
            {active !== null && (
              <line x1={PAD.left + band * active + band / 2} x2={PAD.left + band * active + band / 2} y1={PAD.top} y2={baseline} stroke="rgb(var(--app-fg, 255 255 255) / 0.18)" pointerEvents="none" />
            )}
          </svg>
        )}
        <AnimatePresence>
          {active !== null && points[active] && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-xl border border-white/10 bg-ink-800/95 px-3 py-2 shadow-xl shadow-black/40 backdrop-blur-xl"
              style={{ left: Math.min(Math.max(PAD.left + band * active + band / 2, 90), width - 90) }}
            >
              <div className="text-[11px] text-slate-400">{points[active].detail}</div>
              {series.map((item) => (
                <div key={item.key} className="mt-0.5 flex items-center gap-2 text-xs text-slate-200">
                  <span className="h-2 w-2 rounded-full" style={{ background: item.color }} aria-hidden />
                  <span className="flex-1">{item.label}</span>
                  <span className="font-semibold tabular-nums text-white">{format(points[active].values[item.key] ?? 0)}</span>
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
        <table className="sr-only">
          <thead>
            <tr>
              <th scope="col">Day</th>
              {series.map((item) => <th key={item.key} scope="col">{item.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.key}>
                <th scope="row">{point.detail}</th>
                {series.map((item) => <td key={item.key}>{format(point.values[item.key] ?? 0)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
