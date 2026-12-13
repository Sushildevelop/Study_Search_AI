"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Sparkles, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { Quiz } from "@/lib/explainer/types";

const LETTERS = ["A", "B", "C", "D"];

function Burst() {
  // A one-shot celebratory burst; positions are fixed per render so it never jitters.
  const particles = useMemo(
    () =>
      Array.from({ length: 18 }, (_, index) => {
        const angle = (index / 18) * Math.PI * 2;
        const distance = 60 + (index % 3) * 28;
        return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance, color: ["#a5b4fc", "#67e8f9", "#fcd34d", "#f0abfc"][index % 4] };
      }),
    [],
  );
  return (
    <span className="pointer-events-none absolute left-1/2 top-1/2" aria-hidden>
      {particles.map((particle, index) => (
        <motion.span
          key={index}
          className="absolute h-2 w-2 rounded-full"
          style={{ background: particle.color }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
          animate={{ x: particle.x, y: particle.y, opacity: 0, scale: 0.4 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        />
      ))}
    </span>
  );
}

/** One checkpoint question at the end of an explainer. Nothing is recorded; it is practice. */
export function QuizCard({ quiz, compact = false }: { quiz: Quiz; compact?: boolean }) {
  const [picked, setPicked] = useState<number | null>(null);
  const reduce = useReducedMotion();
  const answered = picked !== null;
  const correct = picked === quiz.answer;

  return (
    <div className="relative w-full">
      <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-accent-300">
        <Sparkles className="h-3.5 w-3.5" /> Check your understanding
      </div>
      <p className={`font-semibold leading-snug text-white ${compact ? "text-[15px]" : "text-lg"}`}>{quiz.question}</p>
      <div className={`mt-4 grid gap-2 ${quiz.options.length > 2 && !compact ? "sm:grid-cols-2" : ""}`} role="radiogroup" aria-label="Answer options">
        {quiz.options.map((option, index) => {
          const isAnswer = index === quiz.answer;
          const isPicked = index === picked;
          const tone = !answered
            ? "border-white/10 bg-white/[0.04] hover:border-accent-300/40 hover:bg-accent-500/10"
            : isAnswer
              ? "border-emerald-300/50 bg-emerald-400/15"
              : isPicked
                ? "border-rose-300/40 bg-rose-400/10"
                : "border-white/5 bg-white/[0.02] opacity-60";
          return (
            <motion.button
              key={index}
              type="button"
              role="radio"
              aria-checked={isPicked}
              disabled={answered}
              onClick={() => setPicked(index)}
              animate={isPicked && !isAnswer && !reduce ? { x: [0, -6, 6, -4, 4, 0] } : {}}
              transition={{ duration: 0.4 }}
              className={`relative flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm text-slate-100 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50 disabled:cursor-default ${tone}`}
            >
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${answered && isAnswer ? "bg-emerald-400 text-ink-950" : answered && isPicked ? "bg-rose-400 text-ink-950" : "bg-white/[0.08] text-slate-300"}`}>
                {answered && isAnswer ? <Check className="h-4 w-4" /> : answered && isPicked ? <X className="h-4 w-4" /> : LETTERS[index]}
              </span>
              <span className="flex-1">{option}</span>
              {isPicked && isAnswer && !reduce && <Burst />}
            </motion.button>
          );
        })}
      </div>
      <AnimatePresence>
        {answered && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={`mt-4 rounded-xl border p-3.5 text-sm leading-6 ${correct ? "border-emerald-300/20 bg-emerald-300/[0.07] text-emerald-50" : "border-amber-300/20 bg-amber-300/[0.07] text-amber-50"}`}
            role="status"
          >
            <span className="font-semibold">{correct ? "Correct! " : "Not quite. "}</span>
            {quiz.explanation}
            {!correct && (
              <button type="button" onClick={() => setPicked(null)} className="ml-2 font-semibold underline underline-offset-2">
                Try again
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
