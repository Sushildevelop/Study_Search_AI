"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useCountUp } from "@/lib/hooks/use-count-up";
import type { UsageStatus } from "@/lib/usage/types";
import { parseDate } from "@/lib/billing/format";

const SIZE = 132;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function UsageRing({ usage }: { usage: UsageStatus }) {
  const reduceMotion = useReducedMotion();
  const ratio = usage.limit > 0 ? Math.min(1, usage.used / usage.limit) : 0;
  const remaining = useCountUp(usage.remaining);
  const color = ratio >= 0.9 ? "#fda4af" : ratio >= 0.7 ? "#fcd34d" : "#67e8f9";
  const reset = parseDate(usage.reset_at);

  return (
    <div className="flex items-center gap-5">
      <div className="relative shrink-0" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="-rotate-90" aria-hidden>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="rgb(var(--app-fg, 255 255 255) / 0.06)" strokeWidth={STROKE} />
          <motion.circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke={color}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            initial={{ strokeDashoffset: reduceMotion ? CIRCUMFERENCE * (1 - ratio) : CIRCUMFERENCE }}
            animate={{ strokeDashoffset: CIRCUMFERENCE * (1 - ratio) }}
            transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
            style={{ filter: `drop-shadow(0 0 8px ${color}55)` }}
          />
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <div className="text-3xl font-semibold tabular-nums tracking-tight">{remaining}</div>
          <div className="text-[11px] uppercase tracking-wider text-slate-500">left today</div>
        </div>
      </div>
      <div className="min-w-0 text-sm">
        <div className="text-slate-300">
          <span className="font-semibold tabular-nums text-white">{usage.used}</span> of <span className="tabular-nums">{usage.limit}</span> AI questions used
        </div>
        <div className="mt-1 text-xs text-slate-500">
          {reset ? `Resets at ${reset.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}` : "Resets daily"}
        </div>
        <div className="mt-3 h-1.5 w-40 overflow-hidden rounded-full bg-white/[0.06]">
          <motion.div
            className="h-full rounded-full"
            style={{ background: color }}
            initial={{ width: reduceMotion ? `${ratio * 100}%` : 0 }}
            animate={{ width: `${ratio * 100}%` }}
            transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          />
        </div>
      </div>
    </div>
  );
}
