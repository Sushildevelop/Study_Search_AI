"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { labelIndexes, niceTicks, smoothPath, useWidth } from "./scale";

export type TrendPoint = { key: string; label: string; detail: string; value: number };

type Props = {
  points: TrendPoint[];
  kind: "area" | "bar";
  color: string;
  /** Names the series for screen readers and the tooltip. */
  name: string;
  formatValue: (value: number) => string;
  formatTick: (value: number) => string;
  height?: number;
};

const PAD = { top: 16, right: 12, bottom: 28, left: 48 };
const SURFACE = "var(--app-surface, #0b1424)";

/**
 * Single-series time chart: an area (2px line, ~10% wash) or columns (≤24px, 4px rounded tops). Hover or arrow
 * keys move a crosshair with a tooltip; every value is also in a visually hidden table.
 */
export function TrendChart({ points, kind, color, name, formatValue, formatTick, height = 260 }: Props) {
  const [wrapper, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const reduceMotion = useReducedMotion();
  const gradientId = useId().replace(/:/g, "");

  const geometry = useMemo(() => {
    const innerWidth = Math.max(0, width - PAD.left - PAD.right);
    const innerHeight = height - PAD.top - PAD.bottom;
    const ticks = niceTicks(Math.max(...points.map((point) => point.value), 0));
    const top = ticks[ticks.length - 1] || 1;
    const band = points.length ? innerWidth / points.length : 0;
    const x = (index: number) =>
      kind === "bar" ? PAD.left + band * index + band / 2 : PAD.left + (points.length <= 1 ? innerWidth / 2 : (innerWidth * index) / (points.length - 1));
    const y = (value: number) => PAD.top + innerHeight - (value / top) * innerHeight;
    return { innerWidth, innerHeight, ticks, band, x, y, baseline: PAD.top + innerHeight };
  }, [width, height, points, kind]);

  const { x, y, ticks, band, baseline, innerWidth } = geometry;
  const coordinates = points.map((point, index) => [x(index), y(point.value)] as [number, number]);
  const line = smoothPath(coordinates);
  const area = coordinates.length ? `${line} L${coordinates[coordinates.length - 1][0]},${baseline} L${coordinates[0][0]},${baseline} Z` : "";
  const barWidth = Math.max(2, Math.min(24, band * 0.62));
  const labels = labelIndexes(points.length, width < 520 ? 4 : 7);
  const shape = `${kind}-${points.length}-${width > 0}`;

  const indexAt = (clientX: number, element: SVGSVGElement) => {
    const left = element.getBoundingClientRect().left;
    const relative = clientX - left - PAD.left;
    const index = kind === "bar" ? Math.floor(relative / (band || 1)) : Math.round((relative / (innerWidth || 1)) * (points.length - 1));
    return Math.min(points.length - 1, Math.max(0, index));
  };

  const onPointer = (event: PointerEvent<SVGSVGElement>) => setActive(indexAt(event.clientX, event.currentTarget));
  const onKey = (event: KeyboardEvent<SVGSVGElement>) => {
    if (!points.length) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      setActive((current) => Math.min(points.length - 1, Math.max(0, (current ?? (step > 0 ? -1 : points.length)) + step)));
    } else if (event.key === "Escape") setActive(null);
  };

  const activePoint = active === null ? null : points[active];
  const tooltipLeft = active === null ? 0 : Math.min(Math.max(x(active), 80), width - 80);

  return (
    <div ref={wrapper} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          tabIndex={0}
          aria-label={`${name}: use the arrow keys to read each day`}
          className="block touch-pan-y overflow-visible rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent-300/40"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.22} />
              <stop offset="100%" stopColor={color} stopOpacity={0.01} />
            </linearGradient>
          </defs>

          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} stroke="rgb(var(--app-fg, 255 255 255) / 0.06)" />
              <text x={PAD.left - 10} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-slate-500 text-[10.5px] tabular-nums">
                {formatTick(tick)}
              </text>
            </g>
          ))}
          <line x1={PAD.left} x2={width - PAD.right} y1={baseline} y2={baseline} stroke="rgb(var(--app-fg, 255 255 255) / 0.14)" />
          {labels.map((index) => (
            <text key={points[index].key} x={x(index)} y={height - 8} textAnchor={index === 0 && kind === "area" ? "start" : index === points.length - 1 && kind === "area" ? "end" : "middle"} className="fill-slate-500 text-[10.5px]">
              {points[index].label}
            </text>
          ))}

          {kind === "area" ? (
            <g key={shape}>
              <motion.path d={area} fill={`url(#${gradientId})`} initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.9, delay: 0.25 }} />
              <motion.path
                d={line}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={reduceMotion ? false : { pathLength: 0 }}
                animate={{ pathLength: 1, d: line }}
                transition={{ pathLength: { duration: 1.1, ease: [0.16, 1, 0.3, 1] }, d: { duration: 0.5 } }}
              />
            </g>
          ) : (
            <g key={shape}>
              {points.map((point, index) => {
                const barHeight = Math.max(point.value > 0 ? 2 : 0, baseline - y(point.value));
                const left = x(index) - barWidth / 2;
                const radius = Math.min(4, barWidth / 2, barHeight);
                const top = baseline - barHeight;
                const d = barHeight
                  ? `M${left},${baseline} V${top + radius} Q${left},${top} ${left + radius},${top} H${left + barWidth - radius} Q${left + barWidth},${top} ${left + barWidth},${top + radius} V${baseline} Z`
                  : "";
                return (
                  <motion.path
                    key={point.key}
                    d={d}
                    fill={color}
                    fillOpacity={active === null || active === index ? 0.9 : 0.35}
                    // framer-motion measures SVG transforms against the mark's own box: 1 = its baseline end.
                    style={{ originY: 1 }}
                    initial={reduceMotion ? false : { scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ duration: 0.6, delay: Math.min(index * 0.012, 0.5), ease: [0.16, 1, 0.3, 1] }}
                  />
                );
              })}
            </g>
          )}

          {activePoint && active !== null && (
            <g pointerEvents="none">
              <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={baseline} stroke="rgb(var(--app-fg, 255 255 255) / 0.22)" />
              {kind === "area" && <circle cx={x(active)} cy={y(activePoint.value)} r={5} fill={color} stroke={SURFACE} strokeWidth={2} />}
            </g>
          )}
        </svg>
      )}

      <AnimatePresence>
        {activePoint && (
          <motion.div
            key="tooltip"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-xl border border-white/10 bg-ink-800/95 px-3 py-2 shadow-xl shadow-black/40 backdrop-blur-xl"
            style={{ left: tooltipLeft }}
            role="status"
          >
            <div className="text-[11px] text-slate-400">{activePoint.detail}</div>
            <div className="mt-0.5 flex items-center gap-2 text-sm font-semibold text-white tabular-nums">
              <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden />
              {formatValue(activePoint.value)}
              <span className="text-xs font-normal text-slate-400">{name}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <table className="sr-only">
        <caption>{name} by day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">{name}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.key}>
              <th scope="row">{point.detail}</th>
              <td>{formatValue(point.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
