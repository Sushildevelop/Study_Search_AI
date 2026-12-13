"use client";

import { AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from "framer-motion";
import {
  BookOpen, Captions, CheckCircle2, ListVideo, Maximize2, Minimize2, Pause, Play, RotateCcw, SkipBack, SkipForward, Volume2, VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ChatLanguage, Citation } from "@/lib/chat/types";
import { INTRO_SECONDS, RECAP_SECONDS, sceneSeconds, wordCount } from "@/lib/explainer/timing";
import type { Scene, Storyboard } from "@/lib/explainer/types";
import { QuizCard } from "./quiz";
import { useNarration } from "./use-narration";
import { FS, SceneVisual } from "./visuals";

type Segment = { kind: "intro" } | { kind: "scene"; scene: Scene; number: number } | { kind: "recap" };

// Each scene gets its own colour pair, so moving between scenes is felt as well as seen.
const ACCENTS: [string, string][] = [
  ["#818cf8", "#22d3ee"],
  ["#34d399", "#a3e635"],
  ["#fbbf24", "#fb7185"],
  ["#38bdf8", "#a78bfa"],
  ["#e879f9", "#818cf8"],
  ["#2dd4bf", "#60a5fa"],
  ["#f472b6", "#fbbf24"],
];
const SPEEDS = [1, 1.25, 1.5, 0.75] as const;
const KIND_LABEL: Record<Scene["visual"]["kind"], string> = {
  steps: "Process", cycle: "Cycle", compare: "Comparison", equation: "Equation", breakdown: "Concept map",
  timeline: "Timeline", quantities: "By the numbers", keyfact: "Key idea",
};
const VOICE_KEY = "studysearch:explainer-voice";

function readVoicePreference(): boolean {
  try {
    return window.localStorage.getItem(VOICE_KEY) !== "off";
  } catch {
    return true;
  }
}

function segmentSeconds(segment: Segment, storyboard: Storyboard): number {
  if (segment.kind === "intro") return INTRO_SECONDS;
  if (segment.kind === "recap") return Math.max(RECAP_SECONDS * 0.6, 3 + storyboard.takeaways.length * 2.2);
  return sceneSeconds(segment.scene);
}

function spokenText(segment: Segment, storyboard: Storyboard): string {
  if (segment.kind === "intro") return `${storyboard.title}. ${storyboard.hook}`;
  if (segment.kind === "recap") return storyboard.takeaways.join(". ");
  return segment.scene.narration;
}

type Props = { storyboard: Storyboard; language: ChatLanguage; citations: Citation[] };

export function ExplainerPlayer({ storyboard, language, citations }: Props) {
  const segments = useMemo<Segment[]>(
    () => [{ kind: "intro" }, ...storyboard.scenes.map((scene, index) => ({ kind: "scene" as const, scene, number: index + 1 })), { kind: "recap" }],
    [storyboard],
  );
  const durations = useMemo(() => segments.map((segment) => segmentSeconds(segment, storyboard)), [segments, storyboard]);

  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [finished, setFinished] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  // The player mounts after a click, in the browser, so the stored preference is readable on first render.
  const [voiceOn, setVoiceOn] = useState(readVoicePreference);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [transcript, setTranscript] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [t, setT] = useState(0);
  const [spokenWord, setSpokenWord] = useState<number | null>(null);

  const wrapper = useRef<HTMLDivElement>(null);
  const clock = useRef(0);
  const narrating = useRef(false);
  const progress = useMotionValue(0);
  const narration = useNarration(language);
  const segment = segments[index];
  const duration = durations[index];
  const text = spokenText(segment, storyboard);
  const words = useMemo(() => text.split(/\s+/).filter(Boolean), [text]);

  // Depends only on stable callbacks: if goTo changed per render, the clock loop below would restart every
  // tick and lose time.
  const stopNarration = narration.stop;
  const goTo = useCallback((next: number) => {
    stopNarration();
    narrating.current = false;
    clock.current = 0;
    progress.set(0);
    setT(0);
    setSpokenWord(null);
    if (next >= segments.length) {
      setFinished(true);
      setIndex(segments.length - 1);
      progress.set(1);
      return;
    }
    setFinished(false);
    setIndex(Math.max(0, next));
  }, [stopNarration, progress, segments.length]);

  // The scene clock: advances in scene-seconds (scaled by speed), publishes ~20 updates a second to React
  // and every frame to the progress bar. With narration on, a scene waits for the voice to finish.
  useEffect(() => {
    if (!playing || finished) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const delta = Math.min(0.1, (now - last) / 1000) * speed;
      last = now;
      let next = clock.current + delta;
      if (next >= duration) {
        if (narrating.current) next = duration;
        else {
          goTo(index + 1);
          return;
        }
      }
      if (Math.floor(next * 20) !== Math.floor(clock.current * 20)) setT(next);
      clock.current = next;
      progress.set(next / duration);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, finished, speed, duration, index, goTo, progress]);

  // Narration follows the clock: it (re)starts from the current word on play, segment change or speed change.
  const timeWord = Math.min(words.length, Math.floor((words.length * t) / Math.max(1.5, Math.min(duration * 0.9, wordCount(text) / 2.4 + 0.6))));
  const resumeFrom = useRef(0);
  resumeFrom.current = spokenWord ?? timeWord;
  useEffect(() => {
    if (!playing || finished || !voiceOn || !narration.supported) {
      narration.stop();
      narrating.current = false;
      return;
    }
    const start = Math.min(resumeFrom.current, Math.max(0, words.length - 1));
    const remaining = words.slice(start);
    const offsets: number[] = [];
    remaining.reduce((position, word) => {
      offsets.push(position);
      return position + word.length + 1;
    }, 0);
    narrating.current = true;
    narration.speak(remaining.join(" "), {
      rate: speed,
      onWord: (charIndex) => {
        let word = 0;
        while (word + 1 < offsets.length && offsets[word + 1] <= charIndex) word += 1;
        setSpokenWord(start + word + 1);
      },
      onEnd: () => {
        narrating.current = false;
        setSpokenWord(words.length);
      },
    });
    return () => {
      narration.stop();
      narrating.current = false;
    };
    // `resumeFrom` is read, not tracked: narration must not restart on every caption word.
  }, [playing, finished, voiceOn, index, speed, narration.supported, narration.speak, narration.stop, words]);

  useEffect(() => {
    const onVisibility = () => document.hidden && setPlaying(false);
    const onFullscreen = () => setFullscreen(document.fullscreenElement === wrapper.current);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, []);

  const toggleVoice = () => {
    setVoiceOn((value) => {
      try {
        window.localStorage.setItem(VOICE_KEY, value ? "off" : "on");
      } catch {
        // Preference is a convenience only.
      }
      return !value;
    });
  };
  const togglePlay = () => {
    if (finished) {
      goTo(0);
      setPlaying(true);
      return;
    }
    setPlaying((value) => !value);
  };
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await wrapper.current?.requestFullscreen();
    } catch {
      // Fullscreen refused (iframe or browser policy): the inline player keeps working.
    }
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget && (event.target as HTMLElement).closest("button,[role=radio]")) {
      if (event.key === " " || event.key === "Enter") return;
    }
    const actions: Record<string, () => void> = {
      " ": togglePlay, k: togglePlay, ArrowRight: () => goTo(index + 1), ArrowLeft: () => goTo(index - 1),
      m: toggleVoice, c: () => setCaptionsOn((value) => !value), f: () => void toggleFullscreen(),
    };
    const action = actions[event.key] ?? actions[event.key.toLowerCase()];
    if (action) {
      event.preventDefault();
      action();
    }
  };

  const accentIndex = segment.kind === "scene" ? segment.number : segment.kind === "intro" ? 0 : 0;
  const [accentA, accentB] = ACCENTS[accentIndex % ACCENTS.length];
  const captionWord = voiceOn && narration.supported && spokenWord !== null ? spokenWord : timeWord;
  const sceneTotal = storyboard.scenes.length;

  return (
    <div
      ref={wrapper}
      tabIndex={0}
      onKeyDown={onKey}
      role="region"
      aria-roledescription="animated explainer"
      aria-label={storyboard.title}
      data-paused={!playing || finished}
      className={`explainer relative flex flex-col gap-2 rounded-[24px] outline-none focus-visible:ring-2 focus-visible:ring-accent-300/40 ${fullscreen ? "h-screen justify-center bg-black p-4 sm:p-8" : ""}`}
    >
      <div
        className={`@container relative mx-auto aspect-video overflow-hidden rounded-[20px] border border-white/10 bg-ink-950 shadow-2xl shadow-black/50 ${fullscreen ? "w-auto max-w-full" : "w-full"}`}
        style={{ ["--accent-a" as string]: accentA, ["--accent-b" as string]: accentB, ...(fullscreen ? { height: "calc(100vh - 7rem)" } : {}) }}
        onClick={(event) => event.target === event.currentTarget && togglePlay()}
      >
        <Backdrop index={index} accentA={accentA} accentB={accentB} />
        <ProgressSegments durations={durations} index={index} finished={finished} progress={progress} onSelect={goTo} />

        <AnimatePresence mode="wait">
          <motion.div
            key={index}
            className="absolute inset-0 flex flex-col px-[4cqw] pb-[3cqw] pt-[5.5cqw]"
            initial={{ opacity: 0, scale: 1.03, filter: "blur(10px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.98, filter: "blur(8px)" }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            {segment.kind === "intro" && <IntroView storyboard={storyboard} t={t} />}
            {segment.kind === "scene" && <SceneView segment={segment} total={sceneTotal} t={t} duration={duration} citations={citations} />}
            {segment.kind === "recap" && <RecapView takeaways={storyboard.takeaways} t={t} duration={duration} />}
            {captionsOn && segment.kind === "scene" && <CaptionLine words={words} upTo={captionWord} />}
          </motion.div>
        </AnimatePresence>

        <AnimatePresence>
          {(!playing || finished) && (
            <motion.button
              type="button"
              onClick={togglePlay}
              aria-label={finished ? "Replay" : "Play"}
              className="absolute left-1/2 top-1/2 z-20 grid h-[clamp(48px,10cqw,96px)] w-[clamp(48px,10cqw,96px)] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink-950 shadow-2xl shadow-black/60 backdrop-blur transition hover:scale-105"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
            >
              {finished ? <RotateCcw className="h-[42%] w-[42%]" /> : <Play className="ml-[6%] h-[42%] w-[42%] fill-current" />}
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <Controls
        playing={playing && !finished}
        finished={finished}
        label={segment.kind === "scene" ? `Scene ${segment.number} of ${sceneTotal} · ${segment.scene.heading}` : segment.kind === "intro" ? "Introduction" : "Recap"}
        speed={speed}
        voiceOn={voiceOn}
        voiceSupported={narration.supported}
        captionsOn={captionsOn}
        transcript={transcript}
        fullscreen={fullscreen}
        onPlay={togglePlay}
        onPrev={() => goTo(index - 1)}
        onNext={() => goTo(index + 1)}
        onSpeed={() => setSpeed((value) => SPEEDS[(SPEEDS.indexOf(value) + 1) % SPEEDS.length])}
        onVoice={toggleVoice}
        onCaptions={() => setCaptionsOn((value) => !value)}
        onTranscript={() => setTranscript((value) => !value)}
        onFullscreen={() => void toggleFullscreen()}
      />

      <AnimatePresence initial={false}>
        {transcript && !fullscreen && (
          <motion.ol
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02]"
            aria-label="Transcript"
          >
            {storyboard.scenes.map((scene, sceneIndex) => (
              <li key={sceneIndex}>
                <button
                  type="button"
                  onClick={() => {
                    goTo(sceneIndex + 1);
                    setPlaying(true);
                  }}
                  className={`flex w-full gap-3 border-b border-white/[0.05] px-4 py-3 text-left transition last:border-0 hover:bg-white/[0.03] ${index === sceneIndex + 1 ? "bg-accent-500/[0.08]" : ""}`}
                >
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white/[0.06] text-[11px] font-semibold text-slate-300">{sceneIndex + 1}</span>
                  <span>
                    <span className="block text-sm font-medium text-white">{scene.heading}</span>
                    <span className="mt-0.5 block text-[13px] leading-6 text-slate-400">{scene.narration}</span>
                  </span>
                </button>
              </li>
            ))}
          </motion.ol>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {finished && storyboard.quiz && !fullscreen && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-2xl border border-accent-300/15 bg-gradient-to-br from-accent-500/[0.10] via-white/[0.02] to-glow-300/[0.05] p-4 sm:p-5"
          >
            <QuizCard quiz={storyboard.quiz} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Backdrop({ index, accentA, accentB }: { index: number; accentA: string; accentB: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_120%,rgb(15_26_46),rgb(5_10_20)_70%)]" />
      <AnimatePresence>
        <motion.div key={index} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1 }}>
          <div className="explainer-blob absolute -left-[10%] -top-[25%] h-[70%] w-[55%] rounded-full opacity-[0.22] blur-[60px]" style={{ background: accentA }} />
          <div className="explainer-blob absolute -bottom-[30%] -right-[10%] h-[75%] w-[55%] rounded-full opacity-[0.16] blur-[70px] [animation-delay:-7s]" style={{ background: accentB }} />
        </motion.div>
      </AnimatePresence>
      <div className="absolute inset-0 bg-[linear-gradient(rgb(255_255_255/0.025)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.025)_1px,transparent_1px)] bg-[size:4cqw_4cqw] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
    </div>
  );
}

function ProgressSegments({ durations, index, finished, progress, onSelect }: {
  durations: number[];
  index: number;
  finished: boolean;
  progress: MotionValue<number>;
  onSelect: (index: number) => void;
}) {
  const width = useTransform(progress, (value) => `${Math.min(100, value * 100)}%`);
  return (
    <div className="absolute inset-x-[2cqw] top-[1.6cqw] z-10 flex gap-[0.6cqw]">
      {durations.map((seconds, segment) => (
        <button
          key={segment}
          type="button"
          onClick={() => onSelect(segment)}
          aria-label={segment === 0 ? "Introduction" : segment === durations.length - 1 ? "Recap" : `Scene ${segment}`}
          className="group relative h-[clamp(10px,1.6cqw,18px)] min-w-0 py-[clamp(3px,0.5cqw,6px)]"
          style={{ flexGrow: seconds }}
        >
          <span className="block h-full overflow-hidden rounded-full bg-white/20 transition group-hover:bg-white/30">
            {segment < index || finished ? (
              <span className="block h-full w-full bg-white" />
            ) : segment === index ? (
              <motion.span className="block h-full bg-white" style={{ width }} />
            ) : null}
          </span>
        </button>
      ))}
    </div>
  );
}

function SourceChips({ sources, citations }: { sources: number[]; citations: Citation[] }) {
  const found = sources
    .map((number) => citations.find((citation, position) => (citation.index || position + 1) === number))
    .filter((citation): citation is Citation => Boolean(citation));
  if (!found.length) return null;
  return (
    <div className="flex max-w-[45%] flex-wrap justify-end gap-[0.6cqw]">
      {found.slice(0, 2).map((citation) => (
        <span key={citation.chunk_id} className={`inline-flex max-w-full items-center gap-[0.5cqw] truncate rounded-full border border-white/10 bg-black/30 px-[1cqw] py-[0.3cqw] text-slate-300 backdrop-blur ${FS.xs}`}>
          <BookOpen className="h-[1.2em] w-[1.2em] shrink-0 text-[var(--accent-a)]" />
          <span className="truncate">
            {citation.chapter_name ?? citation.book_name}
            {citation.page_number ? ` · p. ${citation.page_number}` : ""}
          </span>
        </span>
      ))}
    </div>
  );
}

function SceneView({ segment, total, t, duration, citations }: {
  segment: Extract<Segment, { kind: "scene" }>;
  total: number;
  t: number;
  duration: number;
  citations: Citation[];
}) {
  const { scene, number } = segment;
  return (
    <>
      <div className="flex items-start justify-between gap-[2cqw]">
        <div className="min-w-0">
          <motion.div
            className={`inline-flex items-center gap-[0.6cqw] font-semibold uppercase tracking-[0.18em] text-[var(--accent-a)] ${FS.xs}`}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.1 }}
          >
            <span className="tabular-nums">{String(number).padStart(2, "0")} / {String(total).padStart(2, "0")}</span>
            <span className="h-[1px] w-[3cqw] bg-[var(--accent-a)]/60" />
            {KIND_LABEL[scene.visual.kind]}
          </motion.div>
          <motion.h3
            className={`mt-[0.6cqw] font-semibold leading-tight tracking-tight text-white ${FS.lg}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.18, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          >
            {scene.heading}
          </motion.h3>
        </div>
        <SourceChips sources={scene.sources} citations={citations} />
      </div>
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0 flex items-center justify-center py-[1.5cqw]">
          <SceneVisual visual={scene.visual} t={t} duration={duration} />
        </div>
      </div>
    </>
  );
}

function IntroView({ storyboard, t }: { storyboard: Storyboard; t: number }) {
  const reduce = useReducedMotion();
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <motion.div
        className={`mb-[1.6cqw] inline-flex items-center gap-[0.8cqw] rounded-full border border-white/10 bg-white/[0.05] px-[1.6cqw] py-[0.5cqw] text-slate-300 ${FS.xs}`}
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <span className="h-[0.8cqw] w-[0.8cqw] rounded-full bg-[var(--accent-b)] shadow-[0_0_1.2cqw_var(--accent-b)]" />
        Animated explainer · {storyboard.scenes.length} scenes
      </motion.div>
      <motion.h2
        className={`max-w-[80cqw] bg-gradient-to-r from-white via-[var(--accent-a)] to-[var(--accent-b)] bg-clip-text font-semibold leading-[1.1] tracking-[-0.03em] text-transparent text-[clamp(22px,5.2cqw,72px)]`}
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 20, filter: "blur(12px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
      >
        {storyboard.title}
      </motion.h2>
      <motion.p
        className={`mt-[1.8cqw] max-w-[64cqw] leading-relaxed text-slate-300 ${FS.md}`}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: t >= 0.8 ? 1 : 0, y: t >= 0.8 ? 0 : 10 }}
        transition={{ duration: 0.6 }}
      >
        {storyboard.hook}
      </motion.p>
      <div className="mt-[3cqw] flex max-w-[86cqw] flex-wrap justify-center gap-[0.8cqw]">
        {storyboard.scenes.map((scene, sceneIndex) => (
          <motion.span
            key={sceneIndex}
            className={`rounded-full border border-white/10 bg-black/25 px-[1.3cqw] py-[0.4cqw] text-slate-400 ${FS.xs}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: t >= 1.6 + sceneIndex * 0.25 ? 1 : 0, y: t >= 1.6 + sceneIndex * 0.25 ? 0 : 8 }}
          >
            {sceneIndex + 1}. {scene.heading}
          </motion.span>
        ))}
      </div>
    </div>
  );
}

function RecapView({ takeaways, t, duration }: { takeaways: string[]; t: number; duration: number }) {
  const step = Math.min(1.8, (duration * 0.6) / Math.max(1, takeaways.length));
  return (
    <div className="flex flex-1 flex-col items-center justify-center">
      <motion.div className={`font-semibold uppercase tracking-[0.2em] text-[var(--accent-a)] ${FS.xs}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        What to remember
      </motion.div>
      <ul className="mt-[2.4cqw] w-full max-w-[72cqw] space-y-[1.4cqw]">
        {takeaways.map((takeaway, takeawayIndex) => {
          const show = t >= 0.6 + takeawayIndex * step;
          return (
            <motion.li
              key={takeawayIndex}
              className={`flex items-start gap-[1.4cqw] rounded-[1.6cqw] border border-white/10 bg-white/[0.05] p-[1.6cqw] font-medium leading-snug text-white ${FS.md}`}
              initial={{ opacity: 0, x: -24 }}
              animate={{ opacity: show ? 1 : 0, x: show ? 0 : -24 }}
              transition={{ type: "spring", stiffness: 260, damping: 26 }}
            >
              <CheckCircle2 className="mt-[0.2em] h-[1.1em] w-[1.1em] shrink-0 text-emerald-300" />
              {takeaway}
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}

/** Karaoke captions: spoken words brighten as the narration (or the clock) reaches them. */
function CaptionLine({ words, upTo }: { words: string[]; upTo: number }) {
  return (
    <div className="mt-[1cqw] flex justify-center">
      <p className={`max-w-[86cqw] rounded-[1.2cqw] bg-black/45 px-[1.8cqw] py-[0.8cqw] text-center leading-relaxed backdrop-blur-md ${FS.sm}`} aria-hidden>
        {words.map((word, wordIndex) => (
          <span key={wordIndex} className={`transition-colors duration-200 ${wordIndex < upTo ? "text-white" : "text-white/35"}`}>
            {word}{wordIndex < words.length - 1 ? " " : ""}
          </span>
        ))}
      </p>
    </div>
  );
}

function ControlButton({ label, onClick, active, disabled, children }: { label: string; onClick: () => void; active?: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      className={`grid h-9 min-w-9 place-items-center rounded-xl px-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50 disabled:opacity-40 ${
        active ? "bg-accent-500/20 text-accent-200" : "text-slate-300 hover:bg-white/[0.07] hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

function Controls(props: {
  playing: boolean;
  finished: boolean;
  label: string;
  speed: number;
  voiceOn: boolean;
  voiceSupported: boolean;
  captionsOn: boolean;
  transcript: boolean;
  fullscreen: boolean;
  onPlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSpeed: () => void;
  onVoice: () => void;
  onCaptions: () => void;
  onTranscript: () => void;
  onFullscreen: () => void;
}) {
  return (
    <div className="mx-auto flex w-full items-center gap-1 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-1.5">
      <ControlButton label={props.finished ? "Replay (Space)" : props.playing ? "Pause (Space)" : "Play (Space)"} onClick={props.onPlay}>
        {props.finished ? <RotateCcw className="h-4 w-4" /> : props.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </ControlButton>
      <ControlButton label="Previous scene (←)" onClick={props.onPrev}>
        <SkipBack className="h-4 w-4" />
      </ControlButton>
      <ControlButton label="Next scene (→)" onClick={props.onNext} disabled={props.finished}>
        <SkipForward className="h-4 w-4" />
      </ControlButton>
      <span className="min-w-0 flex-1 truncate px-2 text-xs text-slate-400" aria-live="polite">{props.label}</span>
      <ControlButton label={`Speed ${props.speed}×`} onClick={props.onSpeed}>
        <span className="text-xs font-semibold tabular-nums">{props.speed}×</span>
      </ControlButton>
      <ControlButton label="Captions (C)" onClick={props.onCaptions} active={props.captionsOn}>
        <Captions className="h-4 w-4" />
      </ControlButton>
      {props.voiceSupported && (
        <ControlButton label={props.voiceOn ? "Mute narration (M)" : "Narrate aloud (M)"} onClick={props.onVoice} active={props.voiceOn}>
          {props.voiceOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </ControlButton>
      )}
      {!props.fullscreen && (
        <span className="hidden sm:contents">
          <ControlButton label="Transcript" onClick={props.onTranscript} active={props.transcript}>
            <ListVideo className="h-4 w-4" />
          </ControlButton>
        </span>
      )}
      <ControlButton label={props.fullscreen ? "Exit fullscreen (F)" : "Fullscreen (F)"} onClick={props.onFullscreen}>
        {props.fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
      </ControlButton>
    </div>
  );
}
