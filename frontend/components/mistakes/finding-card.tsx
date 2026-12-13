"use client";

import { AnimatePresence, motion } from "framer-motion";
import { BadgeCheck, BookOpen, Flag, Lightbulb, MessageSquareText, Undo2, Wand2 } from "lucide-react";
import Link from "next/link";
import { forwardRef, useState } from "react";
import { categoryMeta, TONE_CHIP } from "@/lib/mistakes/meta";
import type { Pin } from "./page-viewer";

const VERIFIED_LABEL = { calculation: "Verified by calculation", algebra: "Verified by algebra check", chemistry: "Verified by atom count" } as const;

export const FindingCard = forwardRef<HTMLElement, {
  pin: Pin;
  active: boolean;
  onSelect: () => void;
  onDispute: (disputed: boolean) => Promise<void>;
  questionLabel?: string;
}>(function FindingCard({ pin, active, onSelect, onDispute, questionLabel }, ref) {
  const [revealed, setRevealed] = useState(false);
  const [saving, setSaving] = useState(false);
  const meta = categoryMeta(pin.category);
  const Icon = meta.icon;
  const unsure = !pin.verified_by && pin.confidence < 0.6;
  const major = pin.severity === "major";

  const dispute = async () => {
    setSaving(true);
    try {
      await onDispute(!pin.disputed);
    } finally {
      setSaving(false);
    }
  };

  const ask = `I made this mistake in my answer: "${pin.title}". ${pin.explanation} Explain the idea behind it simply, with one example.`;

  return (
    <motion.article
      ref={ref}
      layout
      variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] } } }}
      onClick={onSelect}
      className={`relative cursor-pointer scroll-mt-24 overflow-hidden rounded-[20px] border p-4 transition-[border-color,background-color,box-shadow] duration-300 sm:p-5 ${
        active
          ? "border-rose-300/30 bg-gradient-to-br from-rose-400/[0.08] via-white/[0.03] to-transparent shadow-[0_0_0_1px_rgb(251_113_133/0.12),0_20px_50px_-20px_rgb(251_113_133/0.35)]"
          : "border-white/[0.07] bg-white/[0.025] hover:border-white/[0.12] hover:bg-white/[0.04]"
      } ${pin.disputed ? "opacity-60" : ""}`}
    >
      {pin.first_error && (
        <span className="absolute right-0 top-0 rounded-bl-xl bg-gradient-to-r from-rose-500 to-orange-400 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#fff]">
          First mistake
        </span>
      )}
      <div className="flex items-start gap-3.5">
        <span
          className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold text-[#fff] ring-4 ${
            pin.disputed ? "bg-slate-500 ring-slate-500/15" : major ? "bg-rose-500 ring-rose-500/15" : "bg-amber-500 ring-amber-500/15"
          }`}
        >
          {pin.number}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 pr-20">
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${TONE_CHIP[meta.tone]}`}>
              <Icon className="h-3 w-3" /> {meta.label}
            </span>
            {!major && <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[11px] text-slate-400 ring-1 ring-white/10">Minor</span>}
            {pin.verified_by && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/10 px-2 py-0.5 text-[11px] font-medium text-emerald-200 ring-1 ring-emerald-300/25">
                <BadgeCheck className="h-3 w-3" /> {VERIFIED_LABEL[pin.verified_by]}
              </span>
            )}
            {unsure && (
              <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-200 ring-1 ring-amber-300/20" title="The handwriting was unclear or the AI is unsure">
                Worth a second look
              </span>
            )}
            {questionLabel && <span className="text-[11px] text-slate-500">{questionLabel}</span>}
          </div>
          <h3 className="mt-2 text-[15px] font-semibold leading-snug tracking-tight text-white">{pin.title}</h3>
          {pin.explanation && <p className="mt-1.5 text-sm leading-6 text-slate-300">{pin.explanation}</p>}

          {pin.hint && (
            <div className="mt-3 flex gap-2 rounded-xl border border-amber-300/10 bg-amber-300/[0.05] px-3 py-2.5 text-[13px] leading-5 text-amber-100/90">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span><span className="font-semibold text-amber-200">Hint · </span>{pin.hint}</span>
            </div>
          )}

          {pin.correction && (
            <div className="mt-2.5" onClick={(event) => event.stopPropagation()}>
              <AnimatePresence initial={false} mode="wait">
                {revealed ? (
                  <motion.div
                    key="correction"
                    initial={{ opacity: 0, filter: "blur(8px)", y: 4 }}
                    animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    className="rounded-xl border border-emerald-300/15 bg-emerald-300/[0.05] px-3 py-2.5 text-[13px] leading-6 text-emerald-50"
                  >
                    <span className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
                      <Wand2 className="h-3 w-3" /> Correct version
                    </span>
                    {pin.correction}
                  </motion.div>
                ) : (
                  <motion.button
                    key="reveal"
                    type="button"
                    onClick={() => setRevealed(true)}
                    className="group relative w-full overflow-hidden rounded-xl border border-dashed border-white/15 px-3 py-2.5 text-left text-[13px] text-slate-400 transition hover:border-emerald-300/30 hover:text-emerald-100"
                  >
                    <span className="pointer-events-none absolute inset-0 select-none px-3 py-2.5 blur-[5px]" aria-hidden>{pin.correction}</span>
                    <span className="relative inline-flex items-center gap-1.5 rounded-lg bg-ink-900/80 px-2 py-0.5 font-medium">
                      <Wand2 className="h-3.5 w-3.5" /> Tried it? Reveal the correction
                    </span>
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          )}

          {pin.source && (
            <div className="mt-2.5 flex items-start gap-2 text-xs leading-5 text-slate-400">
              <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-300" />
              <span>
                NCERT · {pin.source.book_name}
                {pin.source.chapter_name && ` — ${pin.source.chapter_name}`}
                {pin.source.page_number && `, p. ${pin.source.page_number}`}
              </span>
            </div>
          )}

          <div className="mt-3.5 flex flex-wrap items-center gap-2" onClick={(event) => event.stopPropagation()}>
            <Link
              href={`/chat?q=${encodeURIComponent(ask.slice(0, 900))}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-accent-300/30 hover:text-white"
            >
              <MessageSquareText className="h-3.5 w-3.5 text-accent-300" /> Explain in chat
            </Link>
            <button
              type="button"
              onClick={() => void dispute()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-500 transition hover:bg-white/[0.04] hover:text-slate-200 disabled:opacity-50"
            >
              {pin.disputed ? <><Undo2 className="h-3.5 w-3.5" /> Undo — it is a mistake</> : <><Flag className="h-3.5 w-3.5" /> Not a mistake?</>}
            </button>
          </div>
        </div>
      </div>
    </motion.article>
  );
});
