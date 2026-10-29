"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import type { AnswerStage } from "@/lib/chat/types";

// Labels for the server's real pipeline events, in order. Nothing here is simulated on a timer.
const STAGES: { key: AnswerStage; label: string }[] = [
  { key: "understanding", label: "Understanding your question" },
  { key: "searching", label: "Searching NCERT textbooks" },
  { key: "checking", label: "Checking the evidence" },
  { key: "writing", label: "Writing your answer" },
];

export function stageLabel(stage: AnswerStage | null, passages: number | null): string {
  if (!stage) return "Connecting to your tutor…";
  if (stage === "checking" && passages) return `Checking ${passages} textbook passage${passages === 1 ? "" : "s"}`;
  return STAGES.find((item) => item.key === stage)!.label;
}

/** A small orbiting mark: the product's "thinking" signature. */
export function ThinkingMark({ size = 22 }: { size?: number }) {
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} aria-hidden>
      <span className="core-breathe absolute inset-[30%] rounded-full bg-gradient-to-br from-accent-300 to-glow-300 shadow-[0_0_12px_rgba(129,140,248,.8)]" />
      <span className="orbit-spin absolute inset-0 rounded-full border border-accent-300/25" style={{ ["--orbit-duration" as string]: "2.4s" }}>
        <span className="absolute -top-[2px] left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-glow-300 shadow-[0_0_6px_#67e8f9]" />
      </span>
    </span>
  );
}

export function ActivityIndicator({ stage, passages }: { stage: AnswerStage | null; passages: number | null }) {
  const current = stage ? STAGES.findIndex((item) => item.key === stage) : -1;
  return (
    <div className="py-1" aria-live="polite">
      <div className="flex items-center gap-3">
        <ThinkingMark />
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={`${stage}-${passages}`}
            initial={{ opacity: 0, y: 6, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -6, filter: "blur(4px)" }}
            transition={{ duration: 0.28 }}
            className="bg-gradient-to-r from-slate-100 via-accent-300 to-slate-100 bg-[length:200%_100%] bg-clip-text text-sm font-medium text-transparent"
          >
            {stageLabel(stage, passages)}
          </motion.span>
        </AnimatePresence>
      </div>
      {stage && (
        <ol className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-2 pl-[34px]" aria-label="Answer progress">
          {STAGES.map((item, index) => {
            const done = index < current;
            const active = index === current;
            return (
              <li key={item.key} className="flex items-center gap-1.5">
                <span
                  className={`flex h-5 items-center gap-1 rounded-full px-2 text-[10.5px] font-medium transition-colors duration-500 ${
                    done ? "bg-emerald-300/10 text-emerald-200" : active ? "bg-accent-500/20 text-accent-300 ring-1 ring-accent-300/30" : "bg-white/[0.03] text-slate-600"
                  }`}
                >
                  {done && <Check className="h-3 w-3" strokeWidth={3} />}
                  {item.label.split(" ")[0]}
                </span>
                {index < STAGES.length - 1 && <span className={`h-px w-3 ${done ? "bg-emerald-300/30" : "bg-white/10"}`} aria-hidden />}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
