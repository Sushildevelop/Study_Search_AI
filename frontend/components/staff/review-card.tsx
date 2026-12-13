"use client";

import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Check, ChevronDown, MessageCircleQuestion, ShieldAlert, ShieldCheck, ThumbsDown, XCircle } from "lucide-react";
import { useState } from "react";
import { AnswerMarkdown } from "@/components/chat/markdown";
import { Avatar } from "@/components/dashboard/primitives";
import { relativeTime } from "@/lib/admin/format";
import type { Resolution, ReviewItem } from "@/lib/staff/types";

const LANGUAGE: Record<string, string> = { en: "English", hi: "Hindi", hinglish: "Hinglish", auto: "Auto" };

/** One answer a learner rated unhelpful: the question, the answer, why, and the staff decision. */
export function ReviewCard({ item, onResolve, defaultOpen = false }: {
  item: ReviewItem;
  onResolve?: (item: ReviewItem, resolution: Resolution, note: string) => Promise<void>;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<Resolution | null>(null);

  const act = async (resolution: Resolution) => {
    if (!onResolve) return;
    setBusy(resolution);
    try {
      await onResolve(item, resolution, note.trim());
    } finally {
      setBusy(null);
    }
  };

  return (
    <article className="overflow-hidden rounded-2xl border border-white/[0.07] app-card bg-gradient-to-b from-white/[0.04] to-white/[0.015]">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-start gap-3 p-4 text-left transition hover:bg-white/[0.02]">
        <Avatar name={item.learner_name} email={item.learner_email} id={item.learner_id} size={34} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="font-medium text-slate-200">{item.learner_name ?? "Deleted account"}</span>
            <span>{relativeTime(item.created_at)}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-400/10 px-2 py-0.5 text-[10.5px] font-medium text-rose-200">
              <ThumbsDown className="h-3 w-3" /> Not helpful
            </span>
            {item.grounded ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-300/10 px-2 py-0.5 text-[10.5px] text-emerald-200"><ShieldCheck className="h-3 w-3" /> Grounded</span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-300/10 px-2 py-0.5 text-[10.5px] text-amber-200"><ShieldAlert className="h-3 w-3" /> No NCERT evidence</span>
            )}
            {item.resolution && (
              <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${item.resolution === "resolved" ? "bg-sky-300/10 text-sky-200" : "bg-white/[0.06] text-slate-400"}`}>
                {item.resolution === "resolved" ? "Resolved" : "Dismissed"}
              </span>
            )}
          </div>
          <p className="mt-1.5 line-clamp-2 text-sm font-medium leading-6 text-slate-100">{item.question || "(question unavailable)"}</p>
          {(item.reason || item.comment) && (
            <p className="mt-1 line-clamp-1 text-xs text-rose-200/80">“{[item.reason, item.comment].filter(Boolean).join(" — ")}”</p>
          )}
        </div>
        <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-slate-500 transition ${open ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
            <div className="space-y-3 border-t border-white/[0.06] p-4">
              <div className="flex gap-2.5 rounded-xl bg-white/[0.03] p-3">
                <MessageCircleQuestion className="mt-0.5 h-4 w-4 shrink-0 text-accent-300" />
                <p className="whitespace-pre-wrap text-sm leading-6 text-slate-200">{item.question}</p>
              </div>
              <div className="max-h-80 overflow-y-auto rounded-xl border border-white/[0.06] bg-black/20 p-4 [&_.answer-prose]:text-[14px]">
                <div className="mb-2 text-[11px] uppercase tracking-[0.14em] text-slate-500">Tutor answer · {LANGUAGE[item.language] ?? item.language}</div>
                <AnswerMarkdown text={item.answer} />
              </div>
              {item.sources.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {item.sources.map((source) => (
                    <span key={source.index} className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-300">
                      <BookOpen className="h-3 w-3 text-accent-300" /> [{source.index}] {source.chapter_name ?? source.book_name}
                      {source.page_number ? ` · p. ${source.page_number}` : ""}
                    </span>
                  ))}
                </div>
              )}

              {item.resolution ? (
                <p className="text-xs text-slate-500">
                  {item.resolution === "resolved" ? "Resolved" : "Dismissed"} by {item.reviewed_by_name ?? "staff"} {relativeTime(item.reviewed_at)}
                  {item.review_note && <span className="text-slate-300"> — {item.review_note}</span>}
                </p>
              ) : (
                onResolve && (
                  <div className="space-y-2">
                    <label className="sr-only" htmlFor={`note-${item.id}`}>Review note</label>
                    <textarea
                      id={`note-${item.id}`}
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      maxLength={1000}
                      rows={2}
                      placeholder="What did you find? (optional, visible to other staff)"
                      className="w-full resize-none rounded-xl border border-white/[0.08] bg-black/20 px-3 py-2 text-sm text-slate-200 outline-none placeholder:text-slate-600 focus:border-accent-300/30"
                    />
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void act("dismissed")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/[0.08] disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" /> {busy === "dismissed" ? "Dismissing…" : "Dismiss — answer is fine"}
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void act("resolved")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-accent-400 to-glow-300 px-3.5 py-2 text-xs font-semibold text-ink-950 transition hover:brightness-110 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" /> {busy === "resolved" ? "Saving…" : "Mark resolved"}
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  );
}
