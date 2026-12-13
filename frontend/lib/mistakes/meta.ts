import {
  BookOpenCheck, Calculator, Diff, Languages, LayoutTemplate, Lightbulb, ListChecks, Puzzle, Ruler, Shapes, SquareFunction, Tag,
  type LucideIcon,
} from "lucide-react";
import type { CheckStatus, QuestionResult } from "./types";

export type CategoryMeta = { label: string; icon: LucideIcon; tone: string };

/** One colour family per kind of mistake, shared by chips, the mix bar and the legend. */
export const CATEGORIES: Record<string, CategoryMeta> = {
  concept: { label: "Concept", icon: Lightbulb, tone: "violet" },
  calculation: { label: "Calculation", icon: Calculator, tone: "rose" },
  sign: { label: "Sign slip", icon: Diff, tone: "rose" },
  unit: { label: "Units", icon: Ruler, tone: "amber" },
  formula: { label: "Formula", icon: SquareFunction, tone: "orange" },
  missing_step: { label: "Missing step", icon: ListChecks, tone: "sky" },
  diagram: { label: "Diagram", icon: Shapes, tone: "teal" },
  label: { label: "Label", icon: Tag, tone: "teal" },
  fact: { label: "Fact", icon: BookOpenCheck, tone: "indigo" },
  incomplete: { label: "Incomplete", icon: Puzzle, tone: "slate" },
  language: { label: "Language", icon: Languages, tone: "fuchsia" },
  presentation: { label: "Presentation", icon: LayoutTemplate, tone: "slate" },
};

export const categoryMeta = (category: string): CategoryMeta => CATEGORIES[category] ?? CATEGORIES.concept;

/** Literal class strings so Tailwind keeps them. */
export const TONE_CHIP: Record<string, string> = {
  violet: "bg-violet-400/10 text-violet-200 ring-violet-300/20",
  rose: "bg-rose-400/10 text-rose-200 ring-rose-300/20",
  amber: "bg-amber-400/10 text-amber-200 ring-amber-300/20",
  orange: "bg-orange-400/10 text-orange-200 ring-orange-300/20",
  sky: "bg-sky-400/10 text-sky-200 ring-sky-300/20",
  teal: "bg-teal-400/10 text-teal-200 ring-teal-300/20",
  indigo: "bg-indigo-400/10 text-indigo-200 ring-indigo-300/20",
  fuchsia: "bg-fuchsia-400/10 text-fuchsia-200 ring-fuchsia-300/20",
  slate: "bg-white/[0.06] text-slate-300 ring-white/10",
};

export const TONE_FILL: Record<string, string> = {
  violet: "#a78bfa", rose: "#fb7185", amber: "#fbbf24", orange: "#fb923c", sky: "#38bdf8",
  teal: "#2dd4bf", indigo: "#818cf8", fuchsia: "#e879f9", slate: "#94a3b8",
};

export const VERDICTS: Record<QuestionResult["verdict"], { label: string; chip: string }> = {
  correct: { label: "Correct", chip: "bg-emerald-400/10 text-emerald-200 ring-emerald-300/25" },
  partially_correct: { label: "Partly correct", chip: "bg-amber-400/10 text-amber-200 ring-amber-300/25" },
  incorrect: { label: "Needs work", chip: "bg-rose-400/10 text-rose-200 ring-rose-300/25" },
  unanswered: { label: "Not answered", chip: "bg-white/[0.06] text-slate-300 ring-white/10" },
};

export const SUBJECTS = [
  ["", "Auto-detect"], ["mathematics", "Mathematics"], ["physics", "Physics"], ["chemistry", "Chemistry"],
  ["biology", "Biology"], ["science", "Science"], ["social science", "Social science"], ["english", "English"], ["hindi", "Hindi"],
] as const;

export const STAGES: { status: CheckStatus; label: string; detail: string }[] = [
  { status: "reading", label: "Reading your handwriting", detail: "Every line, number and diagram label, exactly as written" },
  { status: "checking", label: "Verifying every calculation", detail: "A maths engine re-computes each line — no guessing" },
  { status: "reviewing", label: "Solving it independently", detail: "Then comparing your working, step by step, like an examiner" },
  { status: "ready", label: "Pinning mistakes on your page", detail: "With hints, corrections and practice" },
];

export const FAILURES: Record<string, { title: string; detail: string; retry: boolean }> = {
  nothing_found: {
    title: "We couldn't find an answer to check",
    detail: "The page looked empty or unreadable. Try a sharper, well-lit photo with the whole answer in frame.",
    retry: false,
  },
  timeout: { title: "That took too long", detail: "The check didn't finish in time. It wasn't counted — try again.", retry: true },
  cancelled: { title: "The check was interrupted", detail: "It wasn't counted. Try again.", retry: true },
  failed: { title: "Something went wrong on our side", detail: "This check wasn't counted against your daily limit. Please try again.", retry: true },
};

// Mid-tones: readable on the light mistake-detector screens and still bright on dark ones.
export const scoreTone = (score: number | null) =>
  score === null ? "#94a3b8" : score >= 80 ? "#10b981" : score >= 50 ? "#f59e0b" : "#f43f5e";

export const isProcessing = (status: CheckStatus) => status !== "ready" && status !== "failed";
