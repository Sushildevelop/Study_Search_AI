"use client";

import { motion } from "framer-motion";
import { ArrowUpRight, Atom, BookOpenCheck, Dna, FlaskConical, Landmark, Languages, Target } from "lucide-react";
import type { ReactNode } from "react";
import { KnowledgeOrbit } from "./knowledge-orbit";

type Prompt = { text: string; subject: string; icon: typeof Atom; tint: string };

// Specific questions NCERT textbooks can actually answer, across subjects and both languages.
const PROMPTS: Prompt[] = [
  { text: "Explain Newton's three laws of motion with real-life examples", subject: "Physics", icon: Atom, tint: "from-sky-400/25 text-sky-200" },
  { text: "Compare mitosis and meiosis in a table", subject: "Biology", icon: Dna, tint: "from-emerald-400/25 text-emerald-200" },
  { text: "प्रकाश संश्लेषण को सरल हिंदी में समझाइए", subject: "हिंदी में", icon: Languages, tint: "from-amber-400/25 text-amber-200" },
  { text: "How do I balance a chemical equation? Show it step by step", subject: "Chemistry", icon: FlaskConical, tint: "from-pink-400/25 text-pink-200" },
  { text: "Make exam-oriented revision notes on the French Revolution", subject: "History", icon: Landmark, tint: "from-orange-400/25 text-orange-200" },
  { text: "Why does the sky appear blue? Explain it simply", subject: "Science", icon: BookOpenCheck, tint: "from-indigo-400/25 text-indigo-200" },
];

export const SUBJECTS = ["Science", "Mathematics", "Physics", "Chemistry", "Biology", "History", "Geography", "Political Science", "Economics", "English", "Hindi"];
export const CLASS_LEVELS = [6, 7, 8, 9, 10, 11, 12];

export type Focus = { classLevel: number | null; subject: string | null };

function FocusSelect({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 cursor-pointer appearance-none rounded-full border border-white/[0.08] bg-white/[0.03] pl-3 pr-7 text-xs text-slate-300 outline-none transition hover:border-white/15 hover:text-white focus-visible:ring-2 focus-visible:ring-accent-300/50"
      >
        {children}
      </select>
      <span className="pointer-events-none absolute right-2.5 text-[9px] text-slate-500" aria-hidden>▼</span>
    </label>
  );
}

export function FocusPicker({ focus, onChange }: { focus: Focus; onChange: (focus: Focus) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
        <Target className="h-3.5 w-3.5 text-accent-300" /> Focus
      </span>
      <FocusSelect label="Class" value={focus.classLevel?.toString() ?? ""} onChange={(v) => onChange({ ...focus, classLevel: v ? Number(v) : null })}>
        <option value="" className="bg-ink-900">Any class</option>
        {CLASS_LEVELS.map((level) => (
          <option key={level} value={level} className="bg-ink-900">Class {level}</option>
        ))}
      </FocusSelect>
      <FocusSelect label="Subject" value={focus.subject ?? ""} onChange={(v) => onChange({ ...focus, subject: v || null })}>
        <option value="" className="bg-ink-900">Any subject</option>
        {SUBJECTS.map((subject) => (
          <option key={subject} value={subject} className="bg-ink-900">{subject}</option>
        ))}
      </FocusSelect>
    </div>
  );
}

export function ChatWelcome({ name, composer, focus, onFocus, onPrompt, disabled }: {
  name: string | null;
  composer: ReactNode;
  focus: Focus;
  onFocus: (focus: Focus) => void;
  onPrompt: (text: string) => void;
  disabled: boolean;
}) {
  const firstName = name?.split(" ")[0];
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 pb-10 pt-6 sm:pt-10">
      <KnowledgeOrbit />
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="mt-4 text-center"
      >
        {firstName && <p className="text-sm text-slate-400">Hi {firstName} — what are we learning today?</p>}
        <h1 className="mt-2 font-display text-[2.4rem] font-medium leading-[1.05] tracking-[-0.03em] text-white sm:text-6xl">
          Understand anything.{" "}
          <span className="bg-gradient-to-r from-accent-300 via-glow-300 to-accent-400 bg-[length:200%_auto] bg-clip-text italic text-transparent motion-safe:animate-[gradient-pan_8s_ease-in-out_infinite]">
            Learn everything.
          </span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-[15px] leading-7 text-slate-400">
          Ask a question, explore a concept, or discover the answer hidden inside your NCERT textbooks — with the exact
          passage and page behind every explanation.
        </p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.28, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="mt-8 w-full"
      >
        {composer}
        <div className="mt-4">
          <FocusPicker focus={focus} onChange={onFocus} />
        </div>
      </motion.div>

      <ul className="mt-10 grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PROMPTS.map((prompt, index) => {
          const Icon = prompt.icon;
          return (
            <motion.li
              key={prompt.text}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 + index * 0.06, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPrompt(prompt.text)}
                className="group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4 text-left transition duration-300 hover:-translate-y-1 hover:border-white/15 hover:bg-white/[0.045] hover:shadow-xl hover:shadow-black/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50 disabled:pointer-events-none disabled:opacity-50"
              >
                <span className="pointer-events-none absolute -right-10 -top-10 h-24 w-24 rounded-full bg-accent-500/0 blur-2xl transition duration-500 group-hover:bg-accent-500/20" aria-hidden />
                <span className="flex items-center justify-between">
                  <span className={`inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r to-transparent px-2 py-0.5 text-[11px] font-medium ${prompt.tint}`}>
                    <Icon className="h-3.5 w-3.5" /> {prompt.subject}
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-slate-600 transition duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent-300" />
                </span>
                <span className="mt-3 text-sm leading-6 text-slate-200">{prompt.text}</span>
              </button>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
