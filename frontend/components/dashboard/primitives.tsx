"use client";

import { motion, type Variants } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { PointerEvent, ReactNode } from "react";
import { useCountUp } from "@/lib/hooks/use-count-up";
import { change, formatChange, initials } from "@/lib/admin/format";
import type { Comparison } from "@/lib/admin/types";

export const rise: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] } },
};

export const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.06 } } };

/** Records the pointer position so `.spotlight` can light the card under the cursor. */
function trackPointer(event: PointerEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
  event.currentTarget.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
}

export function Panel({ title, eyebrow, action, children, className = "", flush = false }: {
  title?: ReactNode;
  eyebrow?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Body runs edge to edge (tables); only the header keeps the panel padding. */
  flush?: boolean;
}) {
  return (
    <motion.section
      variants={rise}
      onPointerMove={trackPointer}
      className={`spotlight relative min-w-0 rounded-[22px] border border-white/[0.07] app-card bg-gradient-to-b from-white/[0.045] to-white/[0.015] shadow-[0_1px_0_0_rgb(255_255_255/0.04)_inset] ${flush ? "pb-1" : "p-5 sm:p-6"} ${className}`}
    >
      {(title || action) && (
        <div className={`relative mb-5 flex items-start justify-between gap-3 ${flush ? "px-5 pt-5 sm:px-6 sm:pt-6" : ""}`}>
          <div className="min-w-0">
            {eyebrow && <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-500">{eyebrow}</div>}
            {title && <h2 className="mt-1 text-[15px] font-semibold tracking-tight text-white">{title}</h2>}
          </div>
          {action}
        </div>
      )}
      <div className="relative">{children}</div>
    </motion.section>
  );
}

/** Change vs the previous range. `goodWhenUp` sets the colour; an icon carries the direction too. */
export function ChangeBadge({ value, goodWhenUp = true, suffix }: { value: Comparison; goodWhenUp?: boolean; suffix?: string }) {
  const delta = change(value);
  const good = delta.direction === "flat" ? null : (delta.direction === "up") === goodWhenUp;
  const Icon = delta.direction === "up" ? ArrowUpRight : delta.direction === "down" ? ArrowDownRight : Minus;
  const tone = good === null ? "bg-white/[0.05] text-slate-400" : good ? "bg-emerald-400/10 text-emerald-300" : "bg-rose-400/10 text-rose-300";
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${tone}`} title={`Previous range: ${value.previous.toLocaleString("en-IN")}`}>
      <Icon className="h-3 w-3" aria-hidden />
      {formatChange(delta)}
      {suffix && <span className="ml-1 font-normal text-slate-500">{suffix}</span>}
    </span>
  );
}

/** A number that counts up to its value, formatted on every frame. */
export function AnimatedNumber({ value, format }: { value: number; format: (value: number) => string }) {
  const animated = useCountUp(value);
  return <>{format(animated)}</>;
}

const AVATAR_TONES = [
  "from-indigo-400 to-violet-500",
  "from-cyan-400 to-sky-500",
  "from-emerald-400 to-teal-500",
  "from-amber-400 to-orange-500",
  "from-fuchsia-400 to-pink-500",
];

export function Avatar({ name, email, id, size = 32 }: { name: string | null; email: string | null; id: string; size?: number }) {
  const tone = AVATAR_TONES[[...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % AVATAR_TONES.length];
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full bg-gradient-to-br ${tone} font-semibold text-[#fff] shadow-inner shadow-black/20`}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials(name, email)}
    </span>
  );
}

export function PersonCell({ name, email, id }: { name: string | null; email: string | null; id: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={name} email={email} id={id} />
      <div className="min-w-0">
        <div className="truncate text-sm font-medium text-slate-100">{name ?? "Deleted account"}</div>
        <div className="truncate text-xs text-slate-500">{email ?? id}</div>
      </div>
    </div>
  );
}

export function Empty({ icon, title, detail }: { icon: ReactNode; title: string; detail?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.08] px-6 py-10 text-center">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.04] text-slate-500">{icon}</span>
      <div className="mt-3 text-sm font-medium text-slate-300">{title}</div>
      {detail && <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">{detail}</p>}
    </div>
  );
}
