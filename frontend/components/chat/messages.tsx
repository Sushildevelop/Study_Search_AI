"use client";

import { motion } from "framer-motion";
import { AlertTriangle, Check, CircleSlash, Copy, RotateCcw, SearchX, ShieldAlert, ShieldCheck, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { memo, useId, useState, type ReactNode } from "react";
import { evidenceOf, type Evidence } from "@/lib/chat/format";
import type { ViewMessage } from "@/lib/chat/use-chat";
import { ExplainerLauncher } from "@/components/explainer/launcher";
import { FeedbackReasons } from "./feedback-reasons";
import { RelatedVideos } from "./related-videos";
import { ActivityIndicator } from "./activity-indicator";
import { AnswerMarkdown } from "./markdown";
import { SourcesPanel, SourcesProvider } from "./sources";

const ENTER = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.42, ease: [0.16, 1, 0.3, 1] as const } };

function useCopy() {
  const [copied, setCopied] = useState(false);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked: the text remains selectable.
    }
  };
  return { copied, copy };
}

function ActionButton({ label, onClick, active = false, children }: { label: string; onClick: () => void; active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active || undefined}
      title={label}
      className={`grid h-8 w-8 place-items-center rounded-lg transition duration-200 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50 active:scale-90 ${
        active ? "text-accent-300" : "text-slate-500 hover:text-slate-200"
      }`}
    >
      {children}
    </button>
  );
}

export const UserMessage = memo(function UserMessage({ message }: { message: ViewMessage }) {
  const { copied, copy } = useCopy();
  return (
    <motion.div {...ENTER} className="group flex justify-end">
      <div className="flex max-w-[88%] flex-col items-end gap-1 sm:max-w-[78%]">
        <div className="rounded-[22px] rounded-br-md border border-white/[0.07] bg-gradient-to-br from-ink-700 to-ink-800 px-4 py-2.5 text-[15px] leading-7 text-slate-100 shadow-lg shadow-black/20">
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        </div>
        <div className="opacity-100 transition-opacity duration-200 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <ActionButton label={copied ? "Copied" : "Copy question"} onClick={() => void copy(message.content)}>
            {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
          </ActionButton>
        </div>
      </div>
    </motion.div>
  );
});

const EVIDENCE: Record<Evidence, { label: string; hint: string; icon: typeof ShieldCheck; tone: string }> = {
  verified: {
    label: "Grounded in NCERT",
    hint: "The evidence was checked and every source cited below is a real NCERT passage.",
    icon: ShieldCheck,
    tone: "border-emerald-300/20 bg-emerald-300/[0.08] text-emerald-200",
  },
  partial: {
    label: "Partly supported",
    hint: "Textbook passages were found and cited, but they may not cover the whole question.",
    icon: ShieldAlert,
    tone: "border-amber-300/20 bg-amber-300/[0.07] text-amber-200",
  },
  none: {
    label: "Not found in NCERT",
    hint: "No matching textbook passage was found, so the tutor did not answer from general knowledge.",
    icon: SearchX,
    tone: "border-white/10 bg-white/[0.04] text-slate-400",
  },
};

function EvidenceBadge({ evidence }: { evidence: Evidence }) {
  const tooltipId = useId();
  const { label, hint, icon: Icon, tone } = EVIDENCE[evidence];
  return (
    <span className="group/badge relative">
      <span tabIndex={0} aria-describedby={tooltipId} className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50 ${tone}`}>
        <Icon className="h-3.5 w-3.5" /> {label}
      </span>
      <span
        id={tooltipId}
        role="tooltip"
        className="pointer-events-none absolute left-0 top-full z-30 mt-2 w-64 rounded-xl border border-white/10 bg-ink-800/95 p-3 text-xs leading-5 text-slate-300 opacity-0 shadow-xl shadow-black/40 backdrop-blur transition duration-150 group-hover/badge:opacity-100 group-focus-within/badge:opacity-100"
      >
        {hint}
      </span>
    </span>
  );
}

function AssistantMark({ live }: { live: boolean }) {
  return (
    <span className="relative mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent-400 via-indigo-500 to-glow-300 shadow-lg shadow-indigo-900/40" aria-hidden>
      {live && <span className="absolute inset-0 animate-ping rounded-xl bg-accent-400/30 [animation-duration:2s]" />}
      <Sparkles className="relative h-4 w-4 text-white" strokeWidth={2} />
    </span>
  );
}

type AssistantProps = {
  message: ViewMessage;
  onRetry: (key: string) => void;
  onRate: (key: string, value: "positive" | "negative", details?: { reason?: string; comment?: string }) => void;
};

export const AssistantMessage = memo(function AssistantMessage({ message, onRetry, onRate }: AssistantProps) {
  const { copied, copy } = useCopy();
  const [askReason, setAskReason] = useState(false);
  const streaming = message.status === "streaming";
  const finished = message.status === "complete";

  return (
    <SourcesProvider citations={message.citations} question={message.question}>
      <motion.article {...ENTER} className="group flex gap-3.5 sm:gap-4" aria-busy={streaming}>
        <AssistantMark live={streaming} />
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-semibold text-white">StudySearch AI</span>
            {finished && <EvidenceBadge evidence={evidenceOf(message)} />}
          </div>

          {streaming && !message.content ? (
            <ActivityIndicator stage={message.stage} passages={message.passages} />
          ) : (
            message.content &&
            message.status !== "failed" && (
              <div>
                <AnswerMarkdown text={message.content} />
                {streaming && <span className="stream-caret" aria-hidden />}
              </div>
            )
          )}

          {message.status === "failed" && (
            <div role="alert" className="mt-3 flex flex-col gap-3 rounded-2xl border border-rose-300/15 bg-rose-400/[0.06] p-4 sm:flex-row sm:items-center">
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-300" />
              <div className="flex-1 text-sm">
                <p className="font-medium text-rose-100">{message.error?.title ?? "Something went wrong"}</p>
                <p className="mt-0.5 text-rose-100/70">{message.error?.message ?? "The tutor couldn't finish this answer."}</p>
              </div>
              {message.question && message.error?.retryable !== false && (
                <button
                  type="button"
                  onClick={() => onRetry(message.key)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2 text-sm font-medium text-white transition hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50"
                >
                  <RotateCcw className="h-4 w-4" /> Try again
                </button>
              )}
            </div>
          )}

          {message.status === "stopped" && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-400">
              <span className="inline-flex items-center gap-1.5"><CircleSlash className="h-4 w-4" /> You stopped this answer; it wasn&apos;t saved and the question was not counted.</span>
              {message.question && (
                <button type="button" onClick={() => onRetry(message.key)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium text-accent-300 transition hover:bg-accent-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50">
                  <RotateCcw className="h-3.5 w-3.5" /> Ask again
                </button>
              )}
            </div>
          )}

          {finished && <SourcesPanel citations={message.citations} />}

          {/* Only answers backed by NCERT passages can be animated: every scene must rest on evidence. */}
          {finished && message.id && message.citations.length > 0 && (
            <ExplainerLauncher messageId={message.id} ready={Boolean(message.hasExplainer)} language={message.language ?? "en"} citations={message.citations} />
          )}

          {finished && message.question && <RelatedVideos question={message.question} language={message.language ?? "auto"} />}

          {finished && (
            <div className="mt-2 flex items-center gap-0.5 opacity-100 transition-opacity duration-200 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              <ActionButton label={copied ? "Copied" : "Copy answer"} onClick={() => void copy(message.content)}>
                {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
              </ActionButton>
              {message.id && (
                <>
                  <ActionButton label="Helpful" active={message.feedback === "positive"} onClick={() => onRate(message.key, "positive")}>
                    <ThumbsUp className="h-3.5 w-3.5" />
                  </ActionButton>
                  <ActionButton label="Not helpful" active={message.feedback === "negative"} onClick={() => {
                      // A first "not helpful" asks why; the rating itself is saved immediately.
                      if (message.feedback !== "negative") setAskReason(true);
                      onRate(message.key, "negative");
                    }}>
                    <ThumbsDown className="h-3.5 w-3.5" />
                  </ActionButton>
                </>
              )}
            </div>
          )}

          {message.id && (
            <FeedbackReasons
              open={askReason}
              onClose={() => setAskReason(false)}
              onSubmit={(details) => onRate(message.key, "negative", details)}
            />
          )}
        </div>
      </motion.article>
    </SourcesProvider>
  );
});
