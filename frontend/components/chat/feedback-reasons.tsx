"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, X } from "lucide-react";
import { useState } from "react";

// Short, specific reasons map to what staff can fix: missing content, retrieval, wording, or language.
const REASONS = ["Wrong or inaccurate", "Not from my textbook", "Didn't answer my question", "Hard to understand", "Wrong language"];

type Props = {
  open: boolean;
  onSubmit: (details: { reason?: string; comment?: string }) => void;
  onClose: () => void;
};

/** Asked once after "Not helpful": why, in one tap. The rating itself is already saved. */
export function FeedbackReasons({ open, onSubmit, onClose }: Props) {
  const [reason, setReason] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);

  const submit = () => {
    onSubmit({ reason: reason ?? undefined, comment: comment.trim() || undefined });
    setSent(true);
    window.setTimeout(onClose, 1600);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.22 }}
          className="overflow-hidden"
        >
          <div className="mt-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
            {sent ? (
              <p className="flex items-center gap-2 text-sm text-emerald-200" role="status">
                <Check className="h-4 w-4" /> Thanks — our team reviews every answer marked not helpful.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[13px] font-medium text-slate-200">What went wrong?</p>
                  <button type="button" onClick={onClose} aria-label="Close" className="grid h-6 w-6 place-items-center rounded-md text-slate-500 hover:bg-white/[0.06] hover:text-white">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Reason">
                  {REASONS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      role="radio"
                      aria-checked={reason === item}
                      onClick={() => setReason(reason === item ? null : item)}
                      className={`rounded-full border px-3 py-1.5 text-xs transition ${
                        reason === item ? "border-rose-300/40 bg-rose-400/15 text-rose-100" : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20"
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <label className="sr-only" htmlFor="feedback-comment">Anything else (optional)</label>
                <textarea
                  id="feedback-comment"
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  maxLength={1000}
                  rows={2}
                  placeholder="Anything else? (optional)"
                  className="mt-2.5 w-full resize-none rounded-xl border border-white/[0.08] bg-black/20 px-3 py-2 text-sm text-slate-200 outline-none placeholder:text-slate-600 focus:border-accent-300/30"
                />
                <div className="mt-2 flex justify-end gap-2">
                  <button type="button" onClick={onClose} className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-white">Skip</button>
                  <button
                    type="button"
                    onClick={submit}
                    disabled={!reason && !comment.trim()}
                    className="rounded-lg bg-white/[0.08] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/[0.12] disabled:opacity-40"
                  >
                    Send feedback
                  </button>
                </div>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
