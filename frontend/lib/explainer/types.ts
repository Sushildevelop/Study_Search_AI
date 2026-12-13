import type { ChatLanguage } from "@/lib/chat/types";
import type { UsageStatus } from "@/lib/usage/types";

/** Mirrors backend `app/animation/storyboard.py`. The model picks visuals; the app owns layout and motion. */
export type IconName = string;

export type Item = { label: string; detail?: string | null; icon: IconName };

export type StepsVisual = { kind: "steps"; items: Item[] };
export type CycleVisual = { kind: "cycle"; center?: string | null; items: Item[] };
export type CompareSide = { title: string; icon: IconName; points: string[] };
export type CompareVisual = { kind: "compare"; left: CompareSide; right: CompareSide; verdict?: string | null };
export type EquationTerm = { text: string; note?: string | null };
export type EquationVisual = { kind: "equation"; left: EquationTerm[]; operator: "→" | "=" | "⇌"; right: EquationTerm[]; condition?: string | null };
export type BreakdownVisual = { kind: "breakdown"; center: string; center_icon: IconName; branches: Item[] };
export type TimelineVisual = { kind: "timeline"; events: { when: string; label: string; detail?: string | null }[] };
export type QuantitiesVisual = { kind: "quantities"; unit?: string | null; bars: { label: string; value: number; display?: string | null }[] };
export type KeyFactVisual = { kind: "keyfact"; statement: string; icon: IconName; chips: string[] };

export type Visual =
  | StepsVisual
  | CycleVisual
  | CompareVisual
  | EquationVisual
  | BreakdownVisual
  | TimelineVisual
  | QuantitiesVisual
  | KeyFactVisual;

export type Scene = { heading: string; narration: string; visual: Visual; sources: number[] };

export type Quiz = { question: string; options: string[]; answer: number; explanation: string };

export type Storyboard = { title: string; hook: string; scenes: Scene[]; takeaways: string[]; quiz: Quiz | null };

export type Explainer = {
  message_id: string;
  language: ChatLanguage;
  storyboard: Storyboard;
  created_at: string;
  charged: boolean;
  quota: UsageStatus | null;
};
