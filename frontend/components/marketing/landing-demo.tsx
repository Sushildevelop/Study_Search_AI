"use client";

import { AnimatePresence, motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { BookOpenCheck, BrainCircuit, Check, Clapperboard, Loader2, PlayCircle, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";

type Scenario = { lang: string; language: string; question: string; answer: string; source: string };

// Illustrative questions in the three languages the tutor understands.
const SCENARIOS: Scenario[] = [
  {
    lang: "en",
    language: "English",
    question: "Why does the sky appear blue?",
    answer:
      "Sunlight is scattered by the tiny molecules of air in the atmosphere. Blue light has a shorter wavelength, so it is scattered far more strongly than red — and reaches your eyes from every direction.",
    source: "Class 10 · Science — The Human Eye and the Colourful World",
  },
  {
    lang: "hi",
    language: "हिंदी",
    question: "प्रकाश संश्लेषण क्या है?",
    answer:
      "प्रकाश संश्लेषण वह प्रक्रिया है जिसमें हरे पौधे सूर्य के प्रकाश, जल और कार्बन डाइऑक्साइड की सहायता से अपना भोजन बनाते हैं और ऑक्सीजन छोड़ते हैं।",
    source: "Class 10 · Science — Life Processes",
  },
  {
    lang: "en",
    language: "Hinglish",
    question: "Newton ka second law simple words mein samjhao",
    answer:
      "Kisi object par lagne wala force uske mass aur acceleration ke product ke barabar hota hai — F = m × a. Jitna zyada force lagega, utni zyada acceleration milegi.",
    source: "Class 9 · Science — Force and Laws of Motion",
  },
];

const STEPS = ["Searching NCERT", "Grading evidence", "Verifying answer"];

type Phase = "typing" | "thinking" | "answering" | "done";
type DemoState = { index: number; phase: Phase; question: string; step: number; words: number };

const finished = (index: number): DemoState => ({
  index,
  phase: "done",
  question: SCENARIOS[index].question,
  step: STEPS.length,
  words: SCENARIOS[index].answer.split(" ").length,
});

type SegmenterCtor = new (locale?: string, options?: { granularity: "grapheme" }) => { segment(text: string): Iterable<{ segment: string }> };

/** Splits text into user-perceived characters so Devanagari matras never appear detached while typing. */
function graphemes(text: string): string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;
  if (!Segmenter) return Array.from(text);
  return Array.from(new Segmenter(undefined, { granularity: "grapheme" }).segment(text), (part) => part.segment);
}

/** Self-playing product demo: a question is typed, evidence is checked, and a cited answer streams in. */
export function HeroDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-12% 0px" });
  const reduceMotion = useReducedMotion();
  const nextIndex = useRef(0);
  const [state, setState] = useState<DemoState>({ index: 0, phase: "typing", question: "", step: 0, words: 0 });
  // Bumped when a visitor picks a language, which restarts the loop on that scenario.
  const [run, setRun] = useState(0);
  const play = (index: number) => {
    nextIndex.current = index;
    setRun((current) => current + 1);
  };

  useEffect(() => {
    if (reduceMotion) {
      setState(finished(nextIndex.current));
      return;
    }
    if (!inView) return;

    let cancelled = false;
    let timer = 0;
    const sleep = (ms: number) => new Promise<void>((resolve) => { timer = window.setTimeout(resolve, ms); });

    void (async () => {
      while (!cancelled) {
        const index = nextIndex.current;
        const scenario = SCENARIOS[index];
        const chars = graphemes(scenario.question);
        const total = scenario.answer.split(" ").length;

        setState({ index, phase: "typing", question: "", step: 0, words: 0 });
        await sleep(550);
        for (let i = 1; i <= chars.length; i++) {
          setState((prev) => ({ ...prev, question: chars.slice(0, i).join("") }));
          await sleep(32 + Math.random() * 42);
        }
        await sleep(380);
        for (let step = 0; step < STEPS.length; step++) {
          setState((prev) => ({ ...prev, phase: "thinking", step }));
          await sleep(640);
        }
        for (let words = 1; words <= total; words++) {
          setState((prev) => ({ ...prev, phase: "answering", step: STEPS.length, words }));
          await sleep(58);
        }
        setState((prev) => ({ ...prev, phase: "done" }));
        nextIndex.current = (index + 1) % SCENARIOS.length;
        await sleep(4200);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [inView, reduceMotion, run]);

  // Pointer-driven 3D tilt.
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const rotateX = useSpring(useTransform(pointerY, [-0.5, 0.5], [6, -6]), { stiffness: 140, damping: 18 });
  const rotateY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-8, 8]), { stiffness: 140, damping: 18 });

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || reduceMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    pointerX.set((event.clientX - rect.left) / rect.width - 0.5);
    pointerY.set((event.clientY - rect.top) / rect.height - 0.5);
  };
  const onLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  const scenario = SCENARIOS[state.index];
  const answer = scenario.answer.split(" ").slice(0, state.words).join(" ");
  const answered = state.phase === "answering" || state.phase === "done";

  return (
    <div ref={ref} onPointerMove={onMove} onPointerLeave={onLeave} className="relative mx-auto w-full max-w-3xl [perspective:1400px]">
      {/* Glow under the card */}
      <div aria-hidden className="absolute inset-x-10 -bottom-8 top-16 rounded-[48px] bg-gradient-to-r from-indigo-400/50 via-fuchsia-400/40 to-cyan-400/50 blur-3xl" />

      <motion.div style={{ rotateX, rotateY, transformStyle: "preserve-3d" }} className="relative">
        <div className="landing-demo-frame relative rounded-[30px] p-[1.5px]">
          <div className="relative overflow-hidden rounded-[28.5px] bg-white/90 shadow-[0_40px_100px_-40px_rgba(49,46,129,0.55)] backdrop-blur-xl">
            {/* Window bar */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-900/[0.06] bg-white/70 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-400 text-white shadow-md shadow-indigo-500/30">
                  <BrainCircuit className="h-4 w-4" />
                </span>
                <span className="text-sm font-semibold tracking-tight text-slate-900">AI Tutor</span>
                <span className="relative ml-1 flex h-2 w-2">
                  <span className="live-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div role="tablist" aria-label="Demo language" className="flex rounded-full bg-slate-900/[0.05] p-0.5">
                  {SCENARIOS.map((item, i) => {
                    const selected = i === state.index;
                    return (
                      <button
                        key={item.language}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => play(i)}
                        className="relative rounded-full px-2.5 py-1 text-[11px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                      >
                        {selected && (
                          <motion.span
                            layoutId="landing-demo-language"
                            className="absolute inset-0 rounded-full bg-white shadow-sm ring-1 ring-indigo-500/15"
                            transition={{ type: "spring", stiffness: 380, damping: 30 }}
                          />
                        )}
                        <span className={`relative transition-colors ${selected ? "text-indigo-600" : "text-slate-500 hover:text-slate-800"}`}>{item.language}</span>
                      </button>
                    );
                  })}
                </div>
                <span className="hidden items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-500/20 sm:inline-flex">
                  <ShieldCheck className="h-3 w-3" /> Grounded
                </span>
              </div>
            </div>

            {/* Conversation */}
            <div className="flex min-h-[388px] flex-col gap-4 px-4 py-5 text-left sm:min-h-[340px] sm:px-6">
              <div className="flex justify-end">
                <div lang={scenario.lang} className="max-w-[88%] rounded-2xl rounded-br-md bg-gradient-to-br from-indigo-600 to-violet-600 px-4 py-2.5 text-[15px] font-medium leading-6 text-white shadow-lg shadow-indigo-500/25">
                  {state.question || <span className="text-white/60">Ask anything from your NCERT books…</span>}
                  {state.phase === "typing" && <span className="landing-caret" aria-hidden />}
                </div>
              </div>

              <div className={`flex flex-wrap gap-1.5 transition-opacity duration-300 ${state.phase === "typing" ? "opacity-0" : "opacity-100"}`}>
                {STEPS.map((label, i) => {
                  const done = i < state.step;
                  const active = state.phase === "thinking" && i === state.step;
                  return (
                    <span
                      key={label}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ring-1 transition-colors duration-300 ${
                        done ? "bg-emerald-50 text-emerald-700 ring-emerald-500/20" : active ? "bg-indigo-50 text-indigo-700 ring-indigo-500/25" : "bg-slate-50 text-slate-400 ring-slate-900/[0.06]"
                      }`}
                    >
                      {done ? <Check className="h-3 w-3" /> : active ? <Loader2 className="h-3 w-3 animate-spin" /> : <span className="h-1.5 w-1.5 rounded-full bg-current opacity-50" />}
                      {label}
                    </span>
                  );
                })}
              </div>

              <div className={`flex gap-3 transition-opacity duration-300 ${answered ? "opacity-100" : "opacity-0"}`}>
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 text-white">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p lang={scenario.lang} className="text-[15px] leading-7 text-slate-700">
                    {answer}
                    {state.phase === "answering" && <span className="landing-caret landing-caret-ink" aria-hidden />}
                  </p>
                  <AnimatePresence>
                    {state.phase === "done" && (
                      <motion.div
                        key={state.index}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                        className="mt-3 space-y-2.5"
                      >
                        <div className="inline-flex max-w-full items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-50 px-3 py-1.5 text-[12px] font-medium text-amber-900">
                          <BookOpenCheck className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span className="truncate">{scenario.source}</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1.5 text-[12px] font-semibold text-white">
                            <Clapperboard className="h-3.5 w-3.5 text-cyan-300" /> Animate this
                          </span>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-700 ring-1 ring-slate-900/10">
                            <PlayCircle className="h-3.5 w-3.5 text-rose-500" /> Watch a lesson
                          </span>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Floating callouts, lifted off the card in 3D */}
        <motion.div style={{ z: 70 }} className="landing-float absolute -left-44 top-20 hidden items-center gap-2.5 rounded-2xl border border-white bg-white/90 px-3.5 py-2.5 shadow-xl shadow-indigo-900/15 backdrop-blur xl:flex">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-100 text-emerald-600"><ShieldCheck className="h-4 w-4" /></span>
          <span className="text-left">
            <span className="block text-[12px] font-semibold text-slate-900">Cited from NCERT</span>
            <span className="block text-[11px] text-slate-500">Source passage attached</span>
          </span>
        </motion.div>
        <motion.div style={{ z: 90 }} className="landing-float landing-float-late absolute -right-40 bottom-14 hidden items-center gap-2.5 rounded-2xl border border-white bg-white/90 px-3.5 py-2.5 shadow-xl shadow-indigo-900/15 backdrop-blur xl:flex">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-violet-100 text-violet-600"><Clapperboard className="h-4 w-4" /></span>
          <span className="text-left">
            <span className="block text-[12px] font-semibold text-slate-900">Animated explainer</span>
            <span className="block text-[11px] text-slate-500">Narration + quick quiz</span>
          </span>
        </motion.div>
      </motion.div>
    </div>
  );
}
