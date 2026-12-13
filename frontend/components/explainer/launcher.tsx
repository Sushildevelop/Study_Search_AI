"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Clapperboard, Play, RotateCcw, Sparkles, X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api/errors";
import type { ChatLanguage, Citation } from "@/lib/chat/types";
import { explainerApi } from "@/lib/explainer/api";
import type { Explainer } from "@/lib/explainer/types";
import type { UsageStatus } from "@/lib/usage/types";
import { ExplainerPlayer } from "./player";

type ExplainerContextValue = { onQuota: (quota: UsageStatus) => void; isCustomer: boolean };
const ExplainerContext = createContext<ExplainerContextValue>({ onQuota: () => undefined, isCustomer: false });

/** Lets explainers update the chat's quota display without threading callbacks through every message. */
export function ExplainerProvider({ onQuota, isCustomer, children }: ExplainerContextValue & { children: ReactNode }) {
  return <ExplainerContext.Provider value={{ onQuota, isCustomer }}>{children}</ExplainerContext.Provider>;
}

type State =
  | { kind: "idle" }
  | { kind: "loading"; startedAt: number }
  | { kind: "ready"; explainer: Explainer; open: boolean }
  | { kind: "error"; title: string; message: string; retry: boolean };

const POLL_MS = 3000;
const POLL_LIMIT_MS = 90_000;
const STATUS_LINES = [
  "Reading your answer and its NCERT sources",
  "Choosing the clearest visual for each idea",
  "Writing the narration",
  "Timing every scene",
  "Adding a quick check-your-understanding question",
];

function describe(error: unknown): Extract<State, { kind: "error" }> {
  if (error instanceof ApiError) {
    if (error.code === "explainer_unavailable") {
      return { kind: "error", title: "Not available for this answer", message: error.message, retry: false };
    }
    if (error.status === 429 && error.code === "rate_limited") {
      return { kind: "error", title: "Slow down a little", message: "Too many animations at once. Try again in a minute.", retry: true };
    }
    if (error.status === 429) {
      return { kind: "error", title: "Daily limit reached", message: "You've used today's AI questions. Animations you've already made can still be replayed.", retry: false };
    }
    if (error.code === "explainer_failed") {
      return { kind: "error", title: "Couldn't build the animation", message: error.message, retry: true };
    }
    if (error.status === 0 || error.status >= 500) {
      return { kind: "error", title: "Couldn't build the animation", message: "Something went wrong on our side. Your question was not counted.", retry: true };
    }
    return { kind: "error", title: "Couldn't open the animation", message: error.message, retry: true };
  }
  return { kind: "error", title: "Connection lost", message: "Check your internet connection and try again.", retry: true };
}

export function ExplainerLauncher({ messageId, ready, language, citations }: {
  messageId: string;
  /** The server already has an explainer for this answer (replay is free). */
  ready: boolean;
  language: ChatLanguage;
  citations: Citation[];
}) {
  const { onQuota, isCustomer } = useContext(ExplainerContext);
  const [state, setState] = useState<State>({ kind: "idle" });
  const alive = useRef(true);
  const anchor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const show = (explainer: Explainer) => {
    if (!alive.current) return;
    if (explainer.quota) onQuota(explainer.quota);
    setState({ kind: "ready", explainer, open: true });
    window.setTimeout(() => anchor.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 120);
  };

  /** Another tab or a double-click is already generating it: wait for that result instead of paying twice. */
  const waitForRunning = async (startedAt: number) => {
    while (alive.current && Date.now() - startedAt < POLL_LIMIT_MS) {
      await new Promise((resolve) => window.setTimeout(resolve, POLL_MS));
      try {
        return show(await explainerApi.get(messageId));
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
    }
    throw new ApiError(503, "explainer_failed", "The animation took too long. Please try again.");
  };

  const start = async () => {
    if (state.kind === "ready") {
      setState({ ...state, open: !state.open });
      return;
    }
    const startedAt = Date.now();
    setState({ kind: "loading", startedAt });
    try {
      show(ready ? await explainerApi.get(messageId) : await explainerApi.create(messageId));
    } catch (error) {
      try {
        if (error instanceof ApiError && error.code === "explainer_in_progress") return await waitForRunning(startedAt);
        if (ready && error instanceof ApiError && error.status === 404) return show(await explainerApi.create(messageId));
        throw error;
      } catch (final) {
        if (alive.current) setState(describe(final));
      }
    }
  };

  const open = state.kind === "ready" && state.open;

  return (
    <div ref={anchor} className="mt-3">
      {!open && state.kind !== "loading" && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <motion.button
            type="button"
            onClick={() => void start()}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            className="glow-border group relative inline-flex items-center gap-2 rounded-full bg-ink-850 px-4 py-2 text-[13px] font-semibold text-white shadow-lg shadow-indigo-950/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50"
          >
            <span className="grid h-6 w-6 place-items-center rounded-full bg-gradient-to-br from-accent-400 to-glow-300 text-ink-950">
              {ready || state.kind === "ready" ? <Play className="ml-0.5 h-3.5 w-3.5 fill-current" /> : <Clapperboard className="h-3.5 w-3.5" />}
            </span>
            {ready || state.kind === "ready" ? "Watch the animation" : "Explain with animation"}
            <Sparkles className="h-3.5 w-3.5 text-glow-300 transition group-hover:rotate-12" />
          </motion.button>
          {!ready && state.kind === "idle" && isCustomer && <span className="text-[11px] text-slate-500">Uses 1 AI question · replays are free</span>}
        </div>
      )}

      <AnimatePresence mode="wait">
        {state.kind === "loading" && <Storyboarding key="loading" startedAt={state.startedAt} />}

        {state.kind === "error" && (
          <motion.div
            key="error"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role="alert"
            className="mt-3 flex items-start gap-3 rounded-2xl border border-amber-300/15 bg-amber-300/[0.06] p-3.5 text-sm"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div className="flex-1">
              <p className="font-medium text-amber-50">{state.title}</p>
              <p className="mt-0.5 text-amber-50/70">{state.message}</p>
            </div>
            {state.retry && (
              <button type="button" onClick={() => void start()} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-amber-100 hover:bg-white/[0.06]">
                <RotateCcw className="h-3.5 w-3.5" /> Retry
              </button>
            )}
          </motion.div>
        )}

        {open && (
          <motion.div
            key="player"
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300">
                <Clapperboard className="h-3.5 w-3.5 text-accent-300" /> Animated explanation
              </span>
              <button
                type="button"
                onClick={() => state.kind === "ready" && setState({ ...state, open: false })}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-3.5 w-3.5" /> Close
              </button>
            </div>
            <ExplainerPlayer storyboard={state.explainer.storyboard} language={language} citations={citations} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Shown while the storyboard is generated: a film strip assembling itself, and what is happening. */
function Storyboarding({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.floor((now - startedAt) / 1000);
  const line = STATUS_LINES[Math.min(STATUS_LINES.length - 1, Math.floor(seconds / 3))];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98 }}
      className="relative mt-3 aspect-video w-full overflow-hidden rounded-[20px] border border-white/10 bg-ink-950"
      role="status"
      aria-live="polite"
    >
      <div aria-hidden className="absolute inset-0">
        <div className="explainer-blob absolute -left-[10%] -top-[30%] h-[80%] w-[60%] rounded-full bg-accent-500/25 blur-[70px]" />
        <div className="explainer-blob absolute -bottom-[30%] -right-[10%] h-[80%] w-[60%] rounded-full bg-glow-300/15 blur-[70px] [animation-delay:-6s]" />
      </div>
      <div className="relative flex h-full flex-col items-center justify-center gap-6 px-6">
        <div className="flex items-end gap-3" aria-hidden>
          {[0, 1, 2, 3].map((frame) => (
            <motion.div
              key={frame}
              className="relative h-16 w-24 overflow-hidden rounded-xl border border-white/15 bg-white/[0.05] sm:h-20 sm:w-32"
              initial={{ opacity: 0, y: 24, rotate: -6 + frame * 4 }}
              animate={{ opacity: 1, y: [0, -6, 0], rotate: -6 + frame * 4 }}
              transition={{ opacity: { delay: frame * 0.25 }, y: { duration: 2.4, repeat: Infinity, delay: frame * 0.3, ease: "easeInOut" } }}
            >
              <div className="shimmer absolute inset-0" />
              <div className="absolute left-2 top-2 h-1.5 w-8 rounded-full bg-white/25" />
              <div className="absolute bottom-2 left-2 right-2 flex items-end gap-1">
                {[40, 70, 55].map((height, bar) => (
                  <motion.span
                    key={bar}
                    className="flex-1 rounded-sm bg-gradient-to-t from-accent-400/70 to-glow-300/70"
                    animate={{ height: [`${height * 0.3}%`, `${height}%`, `${height * 0.5}%`] }}
                    transition={{ duration: 1.8, repeat: Infinity, delay: bar * 0.2 + frame * 0.15 }}
                    style={{ height: `${height}%`, maxHeight: 28 }}
                  />
                ))}
              </div>
            </motion.div>
          ))}
        </div>
        <div className="text-center">
          <div className="text-sm font-semibold text-white">Directing your animated explainer…</div>
          <AnimatePresence mode="wait">
            <motion.div key={line} className="mt-1.5 text-xs text-slate-400" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}>
              {line}
            </motion.div>
          </AnimatePresence>
          <div className="mt-3 text-[11px] tabular-nums text-slate-600">{seconds}s · usually 10–25 seconds</div>
        </div>
      </div>
    </motion.div>
  );
}
