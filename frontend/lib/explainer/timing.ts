import type { Scene, Visual } from "./types";

/** Comfortable narration pace for students (words per second at 1×). */
const WORDS_PER_SECOND = 2.4;
export const INTRO_SECONDS = 4.5;
export const RECAP_SECONDS = 9;

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function parts(visual: Visual): number {
  switch (visual.kind) {
    case "steps":
    case "cycle":
      return visual.items.length;
    case "breakdown":
      return visual.branches.length + 1;
    case "timeline":
      return visual.events.length;
    case "quantities":
      return visual.bars.length;
    case "compare":
      return visual.left.points.length + visual.right.points.length + 2;
    case "equation":
      return visual.left.length + visual.right.length + 1;
    case "keyfact":
      return 1 + visual.chips.length;
  }
}

/** Seconds a scene stays on screen at 1×: long enough to read the narration and watch every part appear. */
export function sceneSeconds(scene: Scene): number {
  const reading = wordCount(scene.narration) / WORDS_PER_SECOND + 2;
  const watching = 2.2 + parts(scene.visual) * 0.75;
  return Math.min(18, Math.max(6.5, reading, watching));
}

/**
 * When part `index` of `count` appears, in scene seconds. Parts are spread over the first ~55% of the
 * scene, so the visual is complete while the narration is still explaining it.
 */
export function revealAt(index: number, count: number, duration: number, lead = 0.45): number {
  const span = Math.max(0.6, duration * 0.55 - lead);
  return lead + (count <= 1 ? 0 : (span * index) / (count - 1));
}
