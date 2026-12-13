"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useId } from "react";
import { smoothPath } from "./scale";

/** A decorative trend for a stat tile; the tile's value and change carry the meaning. */
export function Sparkline({ values, color, width = 120, height = 36 }: { values: number[]; color: string; width?: number; height?: number }) {
  const reduceMotion = useReducedMotion();
  const id = useId().replace(/:/g, "");
  if (values.length < 2) return <div style={{ width, height }} />;

  const max = Math.max(...values, 1);
  const points = values.map((value, index) => [
    (index / (values.length - 1)) * (width - 4) + 2,
    height - 3 - (value / max) * (height - 6),
  ] as [number, number]);
  const line = smoothPath(points);
  const last = points[points.length - 1];

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.25} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <motion.path
        d={`${line} L${last[0]},${height} L${points[0][0]},${height} Z`}
        fill={`url(#${id})`}
        initial={reduceMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.4 }}
      />
      <motion.path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        initial={reduceMotion ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
      />
      <circle cx={last[0]} cy={last[1]} r={3.5} fill={color} stroke="var(--app-surface, #0b1424)" strokeWidth={2} />
    </svg>
  );
}
