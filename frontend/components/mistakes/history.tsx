"use client";

import { motion } from "framer-motion";
import { ArrowRight, Crown, History, Loader2, ScanSearch } from "lucide-react";
import Link from "next/link";
import { rise, stagger } from "@/components/dashboard/primitives";
import { isProcessing } from "@/lib/mistakes/meta";
import type { CheckAllowance, CheckSummary } from "@/lib/mistakes/types";
import { ScoreRing } from "./score-ring";

const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const cap = (text: string | null) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : null);

export function AllowanceMeter({ allowance }: { allowance: CheckAllowance | null }) {
  if (!allowance) return <div className="shimmer h-[104px] rounded-[22px]" />;
  if (allowance.unlimited) {
    return (
      <div className="app-card rounded-[22px] border border-white/[0.08] bg-white/[0.03] p-5 text-sm text-slate-400">
        Staff accounts can run unlimited checks.
      </div>
    );
  }
  const empty = allowance.remaining === 0;
  return (
    <div className="rounded-[22px] border border-white/[0.08] bg-gradient-to-br from-glow-300/[0.08] via-white/[0.03] to-accent-500/[0.08] p-5">
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Checks today</span>
        <span className="text-sm tabular-nums text-slate-300">
          <span className="text-2xl font-semibold text-white">{allowance.remaining}</span> / {allowance.limit} left
        </span>
      </div>
      <div className="mt-3 flex gap-1.5">
        {Array.from({ length: Math.min(allowance.limit, 25) }, (_, index) => (
          <motion.span
            key={index}
            className={`h-2 flex-1 rounded-full ${index < allowance.used ? "bg-white/[0.08]" : "bg-gradient-to-r from-glow-300 to-accent-400"}`}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: index * 0.04, duration: 0.4 }}
            style={{ transformOrigin: "left" }}
          />
        ))}
      </div>
      {empty && allowance.limit < 10 ? (
        <Link href="/billing?upgrade=1" className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-amber-200 hover:text-amber-100">
          <Crown className="h-3.5 w-3.5" /> Get more daily checks with Pro <ArrowRight className="h-3 w-3" />
        </Link>
      ) : (
        <p className="mt-3 text-xs text-slate-500">Resets at {new Date(allowance.reset_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}. Re-checking the same pages is free.</p>
      )}
    </div>
  );
}

export function CheckHistory({ items, loading }: { items: CheckSummary[]; loading: boolean }) {
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-semibold uppercase tracking-[0.14em] text-slate-400">
        <History className="h-4 w-4 text-accent-300" /> Recent checks
      </h2>
      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((item) => <div key={item} className="shimmer h-[92px] rounded-[20px]" />)}</div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center rounded-[22px] border border-dashed border-white/[0.08] px-6 py-10 text-center">
          <ScanSearch className="h-6 w-6 text-slate-500" />
          <p className="mt-3 text-sm font-medium text-slate-300">Your checked answers will appear here</p>
          <p className="mt-1 text-xs text-slate-500">Each one keeps its pinned mistakes, corrections and practice for 30 days.</p>
        </div>
      ) : (
        <motion.ul variants={stagger} initial="hidden" animate="show" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const running = isProcessing(item.status);
            return (
              <motion.li key={item.id} variants={rise}>
                <Link
                  href={`/check/${item.id}`}
                  className="app-card group flex items-center gap-4 rounded-[20px] border border-white/[0.07] bg-white/[0.025] p-3.5 transition hover:-translate-y-0.5 hover:border-white/[0.14] hover:bg-white/[0.045]"
                >
                  {running ? (
                    <span className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-glow-300/10 text-glow-300"><Loader2 className="h-5 w-5 animate-spin" /></span>
                  ) : item.status === "failed" ? (
                    <span className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-rose-400/10 text-xs font-semibold text-rose-300">Failed</span>
                  ) : (
                    <ScoreRing score={item.score} size={52} stroke={5} />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-slate-100">{item.title || cap(item.subject) || "Answer check"}</div>
                    <div className="mt-0.5 truncate text-xs text-slate-500">
                      {[cap(item.subject), item.class_level && `Class ${item.class_level}`, when(item.created_at)].filter(Boolean).join(" · ")}
                    </div>
                    <div className="mt-1 text-xs">
                      {running ? (
                        <span className="text-glow-300">Checking…</span>
                      ) : item.status === "ready" ? (
                        <span className={item.finding_count ? "text-rose-300" : "text-emerald-300"}>
                          {item.finding_count ? `${item.finding_count} mistake${item.finding_count === 1 ? "" : "s"}` : "No mistakes"}
                        </span>
                      ) : (
                        <span className="text-slate-500">Not counted · tap to retry</span>
                      )}
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-slate-300" />
                </Link>
              </motion.li>
            );
          })}
        </motion.ul>
      )}
    </section>
  );
}
