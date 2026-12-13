"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Database, Gauge, HardDrive, Layers, ServerCog, ThumbsDown, ThumbsUp, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { formatCompact, formatPercent } from "@/lib/admin/format";
import type { AdminDashboard, ServiceHealth } from "@/lib/admin/types";
import { AnimatedNumber, Panel } from "@/components/dashboard/primitives";

/** Radial meter: the fill carries the value; the track is a lighter step of the same hue. */
function Meter({ ratio, color, track, children }: { ratio: number | null; color: string; track: string; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const size = 132;
  const stroke = 11;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={track} strokeWidth={stroke} />
        {ratio !== null && (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={reduceMotion ? false : { strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: circumference * (1 - Math.min(1, Math.max(0, ratio))) }}
            transition={{ duration: 1.3, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

function groundingTone(rate: number | null): { color: string; track: string; note: string } {
  if (rate === null) return { color: "#64748b", track: "rgb(100 116 139 / 0.18)", note: "No answers yet" };
  if (rate >= 0.8) return { color: "#10b981", track: "rgb(16 185 129 / 0.16)", note: "Healthy" };
  if (rate >= 0.6) return { color: "#f59e0b", track: "rgb(245 158 11 / 0.18)", note: "Watch" };
  return { color: "#ef4444", track: "rgb(239 68 68 / 0.15)", note: "Low: check retrieval" };
}

export function AnswerQuality({ data }: { data: AdminDashboard }) {
  const { engagement } = data;
  const tone = groundingTone(engagement.grounded_rate);
  const votes = engagement.feedback_positive + engagement.feedback_negative;
  const positiveShare = votes ? engagement.feedback_positive / votes : null;

  return (
    <Panel eyebrow="AI tutor" title="Answer quality">
      <div className="flex flex-col items-center gap-5 sm:flex-row">
        <Meter ratio={engagement.grounded_rate} color={tone.color} track={tone.track}>
          <div>
            <div className="text-2xl font-semibold tracking-tight text-white tabular-nums">{formatPercent(engagement.grounded_rate, 0)}</div>
            <div className="text-[10.5px] text-slate-400">grounded</div>
          </div>
        </Meter>
        <dl className="grid w-full flex-1 grid-cols-2 gap-2">
          <Stat icon={<Gauge className="h-3.5 w-3.5" />} label="Grounding" value={tone.note} />
          <Stat icon={<Layers className="h-3.5 w-3.5" />} label="Answers" value={formatCompact(engagement.answers)} />
          <Stat
            icon={<Zap className="h-3.5 w-3.5" />}
            label="Avg. response"
            value={engagement.avg_latency_ms === null ? "—" : `${(engagement.avg_latency_ms / 1000).toFixed(1)}s`}
          />
          <Stat icon={<ThumbsUp className="h-3.5 w-3.5" />} label="Helpful votes" value={formatPercent(positiveShare, 0)} />
        </dl>
      </div>
      <div className="mt-5">
        <div className="mb-1.5 flex justify-between text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1"><ThumbsUp className="h-3 w-3" /> {formatCompact(engagement.feedback_positive)} helpful</span>
          <span className="inline-flex items-center gap-1">{formatCompact(engagement.feedback_negative)} not helpful <ThumbsDown className="h-3 w-3" /></span>
        </div>
        <div className="flex h-2 gap-[2px] overflow-hidden rounded-full bg-white/[0.04]">
          {votes > 0 && (
            <>
              <motion.div className="h-full rounded-l-full bg-emerald-400" initial={{ width: 0 }} animate={{ width: `${(positiveShare ?? 0) * 100}%` }} transition={{ duration: 0.9, delay: 0.3 }} />
              <motion.div className="h-full flex-1 rounded-r-full bg-rose-400/80" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }} />
            </>
          )}
        </div>
      </div>
    </Panel>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-black/15 p-3">
      <dt className="flex items-center gap-1.5 text-[11px] text-slate-500">{icon}{label}</dt>
      <dd className="mt-1 truncate text-[15px] font-semibold text-white tabular-nums">{value}</dd>
    </div>
  );
}

const JOB_STYLES = [
  ["completed", "Completed", "bg-emerald-400"],
  ["processing", "Processing", "bg-sky-400"],
  ["pending", "Queued", "bg-slate-400"],
  ["failed", "Failed", "bg-rose-400"],
] as const;

export function KnowledgeBase({ data }: { data: AdminDashboard }) {
  const { knowledge } = data;
  const indexedShare = knowledge.documents ? knowledge.indexed_documents / knowledge.documents : 0;
  const jobTotal = JOB_STYLES.reduce((sum, [key]) => sum + knowledge.jobs[key], 0);

  return (
    <Panel
      eyebrow="NCERT"
      title="Knowledge base"
      action={
        <Link href="/admin/library" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-white/[0.05] hover:text-white">
          Library <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        {[
          ["Books", knowledge.active_books, `${knowledge.books} current`],
          ["Documents", knowledge.documents, `${knowledge.indexed_documents} indexed`],
          ["Chunks", knowledge.chunks, "searchable"],
        ].map(([label, value, hint]) => (
          <div key={label as string} className="rounded-xl border border-white/[0.06] bg-black/15 p-3">
            <div className="text-[11px] text-slate-500">{label}</div>
            <div className="mt-1 text-xl font-semibold text-white tabular-nums">
              <AnimatedNumber value={value as number} format={formatCompact} />
            </div>
            <div className="text-[10.5px] text-slate-500">{hint}</div>
          </div>
        ))}
      </div>

      <div className="mt-5">
        <div className="flex justify-between text-xs">
          <span className="text-slate-400">Documents indexed</span>
          <span className="tabular-nums text-slate-200">{formatPercent(knowledge.documents ? indexedShare : null, 0)}</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-cyan-300/10">
          <motion.div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-indigo-400" initial={{ width: 0 }} animate={{ width: `${indexedShare * 100}%` }} transition={{ duration: 1, delay: 0.3, ease: [0.16, 1, 0.3, 1] }} />
        </div>
      </div>

      <div className="mt-5">
        <div className="text-xs text-slate-400">Ingestion jobs</div>
        <div className="mt-2 flex h-2 gap-[2px] overflow-hidden rounded-full bg-white/[0.04]">
          {jobTotal > 0 &&
            JOB_STYLES.map(([key, , color]) =>
              knowledge.jobs[key] ? (
                <motion.div key={key} className={`h-full ${color}`} initial={{ width: 0 }} animate={{ width: `${(knowledge.jobs[key] / jobTotal) * 100}%` }} transition={{ duration: 0.8, delay: 0.4 }} />
              ) : null,
            )}
        </div>
        <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
          {JOB_STYLES.map(([key, label, color]) => (
            <li key={key} className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span className={`h-2 w-2 rounded-sm ${color}`} aria-hidden />
              {label} <span className="tabular-nums text-slate-200">{knowledge.jobs[key]}</span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

const SERVICES: Record<ServiceHealth["name"], { label: string; detail: string; icon: typeof Database }> = {
  mongodb: { label: "MongoDB", detail: "Primary data", icon: Database },
  redis: { label: "Redis", detail: "Quotas & queues", icon: HardDrive },
  qdrant: { label: "Qdrant", detail: "Vector search", icon: ServerCog },
};

export function SystemHealth({ data }: { data: AdminDashboard }) {
  const healthy = data.health.every((service) => service.status === "ok");
  return (
    <Panel
      eyebrow="Infrastructure"
      title="System health"
      action={
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${healthy ? "bg-emerald-300/10 text-emerald-200" : "bg-rose-400/10 text-rose-200"}`}>
          {healthy ? "Operational" : "Degraded"}
        </span>
      }
    >
      <ul className="space-y-2">
        {data.health.map((service) => {
          const meta = SERVICES[service.name];
          const ok = service.status === "ok";
          return (
            <li key={service.name} className="flex items-center gap-3 rounded-xl border border-white/[0.05] bg-black/10 p-3">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/[0.04] text-slate-300">
                <meta.icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm text-slate-200">{meta.label}</div>
                <div className="text-[11px] text-slate-500">{meta.detail}</div>
              </div>
              <span className={`flex items-center gap-2 text-xs ${ok ? "text-emerald-200" : "text-rose-200"}`}>
                <span className="relative flex h-2 w-2">
                  {ok && <span className="live-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300" />}
                  <span className={`relative inline-flex h-2 w-2 rounded-full ${ok ? "bg-emerald-300" : "bg-rose-400"}`} />
                </span>
                {ok ? `${service.latency_ms ?? 0} ms` : "Unreachable"}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
