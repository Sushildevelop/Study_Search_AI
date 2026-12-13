"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, RotateCw, ScanSearch, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FAILURES, STAGES } from "@/lib/mistakes/meta";
import type { CheckStatus } from "@/lib/mistakes/types";

const ORDER: CheckStatus[] = ["queued", "reading", "checking", "reviewing", "ready"];

/** Seconds since this view appeared (a retry restarts the clock, which is what the student expects). */
function useElapsed() {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return Math.max(0, Math.round((now - start) / 1000));
}

/** The page being "scanned" while the check runs: a sweeping beam, a grid, and the live pipeline stages. */
export function Scanner({ image, size, status }: { image: string | null; size: { width: number; height: number } | undefined; status: CheckStatus }) {
  const elapsed = useElapsed();
  const current = ORDER.indexOf(status);
  const ratio = size ? size.width / size.height : 3 / 4;

  return (
    <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,420px)_1fr] lg:gap-14">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, rotate: -1.5 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className="relative mx-auto w-full max-w-[420px]"
      >
        <div aria-hidden className="absolute -inset-6 rounded-[36px] bg-gradient-to-br from-glow-300/20 via-accent-500/10 to-transparent blur-2xl" />
        <div className="glow-border relative overflow-hidden rounded-[22px] bg-ink-900 p-2.5 shadow-2xl shadow-black/60">
          <div className="relative overflow-hidden rounded-[16px] bg-white/[0.03]" style={{ aspectRatio: `${ratio}` }}>
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} alt="Your answer being checked" className="h-full w-full object-contain opacity-90" />
            ) : (
              <div className="shimmer absolute inset-0" />
            )}
            <div className="scan-grid absolute inset-0" />
            <div className="scan-beam" />
            <div className="absolute inset-0 bg-gradient-to-t from-ink-950/60 via-transparent to-transparent" />
            {["left-3 top-3 border-l-2 border-t-2", "right-3 top-3 border-r-2 border-t-2", "bottom-3 left-3 border-b-2 border-l-2", "bottom-3 right-3 border-b-2 border-r-2"].map((corner) => (
              <span key={corner} className={`absolute h-6 w-6 rounded-[3px] border-glow-300/80 ${corner}`} />
            ))}
          </div>
        </div>
      </motion.div>

      <div>
        <div className="inline-flex items-center gap-2 rounded-full border border-glow-300/20 bg-glow-300/[0.06] px-3 py-1 text-xs font-medium text-cyan-100">
          <ScanSearch className="h-3.5 w-3.5" /> Checking your answer · {elapsed}s
        </div>
        <h1 className="mt-4 text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">
          Going through it{" "}
          <span className="bg-gradient-to-r from-glow-300 via-accent-300 to-violet-300 bg-clip-text text-transparent">line by line</span>
        </h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-slate-400">Usually 20–60 seconds. You can leave this page — the check keeps running and appears in your history.</p>

        <ol className="mt-8 space-y-1">
          {STAGES.map((stage, index) => {
            const position = ORDER.indexOf(stage.status);
            const done = current > position || (stage.status === "ready" && status === "ready");
            const active = !done && (current === position || (status === "queued" && index === 0));
            return (
              <li key={stage.status} className="relative flex gap-4 pb-5 last:pb-0">
                {index < STAGES.length - 1 && (
                  <span aria-hidden className="absolute left-[15px] top-9 h-[calc(100%-28px)] w-px overflow-hidden bg-white/[0.08]">
                    <motion.span className="block w-full bg-gradient-to-b from-glow-300 to-accent-400" initial={{ height: 0 }} animate={{ height: done ? "100%" : 0 }} transition={{ duration: 0.6 }} />
                  </span>
                )}
                <span
                  className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-full border transition-colors duration-500 ${
                    done ? "border-transparent bg-gradient-to-br from-glow-300 to-accent-400 text-ink-950" : active ? "border-glow-300/50 bg-glow-300/10 text-glow-300" : "border-white/10 text-slate-600"
                  }`}
                >
                  {done ? <Check className="h-4 w-4" strokeWidth={3} /> : active ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="text-xs font-semibold">{index + 1}</span>}
                  {active && <span className="live-ping absolute inset-0 rounded-full border border-glow-300/50" />}
                </span>
                <div className="pt-1">
                  <div className={`text-sm font-semibold transition-colors ${done || active ? "text-white" : "text-slate-500"}`}>{stage.label}</div>
                  <AnimatePresence>
                    {active && (
                      <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="text-xs leading-5 text-slate-400">
                        {stage.detail}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

export function FailedCheck({ error, onRetry, retrying }: { error: string | null; onRetry: () => void; retrying: boolean }) {
  const failure = FAILURES[error ?? "failed"] ?? FAILURES.failed;
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-lg py-16 text-center">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-rose-400/10 text-rose-300 ring-1 ring-rose-300/20">
        <ScanSearch className="h-7 w-7" />
      </span>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight text-white">{failure.title}</h1>
      <p className="mt-2 text-sm leading-6 text-slate-400">{failure.detail}</p>
      <div className="mt-7 flex flex-wrap justify-center gap-2">
        {failure.retry && (
          <Button onClick={onRetry} loading={retrying}>
            <RotateCw className="h-4 w-4" /> Try again
          </Button>
        )}
        <Link href="/check" className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-white/[0.08]">
          <Upload className="h-4 w-4" /> Upload a new photo
        </Link>
      </div>
    </motion.div>
  );
}
