"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useCountUp } from "@/lib/hooks/use-count-up";
import { scoreTone } from "@/lib/mistakes/meta";

/** Animated score dial: the arc sweeps in while the number counts up. */
export function ScoreRing({ score, size = 132, stroke = 10, label = "score" }: { score: number | null; size?: number; stroke?: number; label?: string }) {
  const reduceMotion = useReducedMotion();
  const shown = useCountUp(score ?? 0, 1.2);
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const tone = scoreTone(score);
  const gradientId = `ring-${size}-${score ?? "na"}`;

  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={score === null ? "No score" : `${label} ${score} out of 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={tone} />
            <stop offset="100%" stopColor={tone} stopOpacity={0.55} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgb(255 255 255 / 0.07)" strokeWidth={stroke} />
        {score !== null && (
          <motion.circle
            cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={`url(#${gradientId})`} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: reduceMotion ? circumference * (1 - score / 100) : circumference }}
            animate={{ strokeDashoffset: circumference * (1 - score / 100) }}
            transition={{ duration: 1.3, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
            style={{ filter: `drop-shadow(0 0 ${size / 18}px ${tone}66)` }}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="font-semibold tabular-nums tracking-tight text-white" style={{ fontSize: size * 0.27 }}>
            {score === null ? "—" : shown}
          </div>
          {size >= 96 && <div className="-mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</div>}
        </div>
      </div>
    </div>
  );
}
