"use client";

import Link from "next/link";
import { AnimatePresence, motion, useInView, useReducedMotion, useScroll, useSpring, type Variants } from "framer-motion";
import {
  ArrowRight, Atom, BookOpen, BookOpenCheck, Camera, Check, Clapperboard, Dna, Flame, FlaskConical, Globe, Landmark, Languages,
  MessageCircle, Microscope, Play, Plus, Scale, ScanLine, Search, ShieldCheck, Sigma, Sparkles, TrendingUp, Volume2, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CLASS_LEVELS, SUBJECTS } from "@/components/chat/welcome";
import { BILLING_ROUTES } from "@/lib/billing/routes";
import { CATEGORIES } from "@/lib/mistakes/meta";
import { CountUp, EASE, Magnetic, Reveal, SpotlightCard } from "./landing-motion";

/* ------------------------------------------------------------------ shared */

function SectionHeading({ eyebrow, title, accent, text }: { eyebrow: string; title: string; accent: string; text: string }) {
  return (
    <Reveal className="mx-auto max-w-2xl text-center">
      <span className="inline-flex items-center gap-2 rounded-full border border-indigo-500/15 bg-white/70 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600 shadow-sm backdrop-blur">
        <Sparkles className="h-3.5 w-3.5" /> {eyebrow}
      </span>
      <h2 className="mt-5 font-display text-4xl font-medium leading-[1.05] tracking-[-0.03em] text-slate-950 sm:text-[3.4rem]">
        {title} <span className="landing-gradient-text italic">{accent}</span>
      </h2>
      <p className="mt-5 text-[17px] leading-8 text-slate-600">{text}</p>
    </Reveal>
  );
}

/* ----------------------------------------------------------------- marquee */

const SUBJECT_ICONS: Record<string, LucideIcon> = {
  Science: Microscope, Mathematics: Sigma, Physics: Atom, Chemistry: FlaskConical, Biology: Dna, History: Landmark,
  Geography: Globe, "Political Science": Scale, Economics: TrendingUp, English: BookOpen, Hindi: Languages,
};
const SUBJECT_TINTS = ["text-indigo-600", "text-cyan-600", "text-fuchsia-600", "text-amber-600", "text-emerald-600", "text-rose-600"];

// Illustrative doubts, in the three languages the tutor understands.
const SAMPLE_QUESTIONS: { text: string; lang: string }[] = [
  { text: "Why does the sky appear blue?", lang: "en" },
  { text: "प्रकाश संश्लेषण क्या है?", lang: "hi" },
  { text: "Newton ka second law samjhao", lang: "en" },
  { text: "How do I balance a chemical equation?", lang: "en" },
  { text: "अम्ल और क्षार में क्या अंतर है?", lang: "hi" },
  { text: "Compare mitosis and meiosis in a table", lang: "en" },
  { text: "French Revolution ke main causes kya the?", lang: "en" },
  { text: "Explain the Pythagoras theorem with an example", lang: "en" },
];

export function SubjectMarquee() {
  const subjects = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center gap-3 pr-3">
      {SUBJECTS.map((subject, i) => {
        const Icon = SUBJECT_ICONS[subject] ?? BookOpen;
        return (
          <li key={subject} className="inline-flex items-center gap-2.5 whitespace-nowrap rounded-full border border-slate-900/[0.06] bg-white/80 px-5 py-2.5 text-[15px] font-semibold text-slate-800 shadow-sm backdrop-blur">
            <Icon className={`h-4 w-4 ${SUBJECT_TINTS[i % SUBJECT_TINTS.length]}`} /> {subject}
          </li>
        );
      })}
    </ul>
  );
  const questions = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center gap-3 pr-3">
      {SAMPLE_QUESTIONS.map((question) => (
        <li key={question.text} lang={question.lang} className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-indigo-500/10 bg-indigo-50/70 px-4 py-2 text-sm font-medium text-slate-600 backdrop-blur">
          <MessageCircle className="h-3.5 w-3.5 text-indigo-400" /> {question.text}
        </li>
      ))}
    </ul>
  );
  return (
    <section className="relative py-10">
      <p className="text-center text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
        Built around the NCERT syllabus · Classes {CLASS_LEVELS[0]}–{CLASS_LEVELS[CLASS_LEVELS.length - 1]}
      </p>
      <div className="landing-marquee-mask mt-6 space-y-3 overflow-hidden">
        <div className="landing-marquee flex w-max">
          {subjects(false)}
          {subjects(true)}
        </div>
        <div className="landing-marquee landing-marquee-reverse flex w-max">
          {questions(false)}
          {questions(true)}
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- compare */

const LIST_STAGGER: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.11, delayChildren: 0.25 } } };
const LIST_ITEM: Variants = { hidden: { opacity: 0, x: -14 }, show: { opacity: 1, x: 0, transition: { duration: 0.6, ease: EASE } } };

const OLD_TABS: { label: string; left: string; top: string; rotate: string }[] = [
  { label: "sky blue reason class 10 notes", left: "2%", top: "6%", rotate: "-5deg" },
  { label: "scattering of light.pdf", left: "46%", top: "0%", rotate: "4deg" },
  { label: "45-minute lecture video", left: "10%", top: "40%", rotate: "3deg" },
  { label: "doubt forum · 43 replies", left: "50%", top: "38%", rotate: "-4deg" },
  { label: "is this even in the syllabus?", left: "24%", top: "72%", rotate: "-2deg" },
];
const OLD_WAY = ["A dozen tabs open, none of them your textbook", "Answers that don't match your syllabus", "A long video for a two-line doubt", "Nobody to check your written work"];
const NEW_WAY = ["One question, one clear answer", "Built from your own NCERT chapter, passage attached", "A short animated explainer when reading isn't enough", "Your written answer checked, slip by slip"];

export function Compare() {
  return (
    <section className="relative py-20 sm:py-28">
      <SectionHeading
        eyebrow="The difference"
        title="Studying shouldn't feel like"
        accent="detective work."
        text="You already know the feeling: one small doubt, and the evening disappears into tabs. Here is the same doubt, both ways."
      />
      <div className="relative mt-14 grid gap-5 lg:grid-cols-2">
        <Reveal>
          <div className="relative h-full overflow-hidden rounded-[28px] border border-dashed border-slate-900/15 bg-slate-100/70 p-6 sm:p-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/[0.06] px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">The usual way</span>
            <div className="relative mt-6 h-40" aria-hidden>
              {OLD_TABS.map((tab, i) => (
                <span
                  key={tab.label}
                  className="landing-wobble absolute inline-flex items-center gap-2 whitespace-nowrap rounded-b-md rounded-t-xl border border-slate-900/10 bg-white px-3 py-2 text-[12px] font-medium text-slate-500 shadow-md shadow-slate-900/[0.06]"
                  style={{ left: tab.left, top: tab.top, "--r": tab.rotate, animationDelay: `${i * -0.9}s` } as CSSProperties}
                >
                  <span className="h-2 w-2 rounded-full bg-slate-300" /> {tab.label} <X className="h-3 w-3 text-slate-300" />
                </span>
              ))}
            </div>
            <motion.ul variants={LIST_STAGGER} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-80px" }} className="mt-6 space-y-3">
              {OLD_WAY.map((item) => (
                <motion.li key={item} variants={LIST_ITEM} className="flex items-start gap-3 text-[15px] leading-6 text-slate-500">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-rose-100 text-rose-500"><X className="h-3 w-3" strokeWidth={3} /></span>
                  {item}
                </motion.li>
              ))}
            </motion.ul>
          </div>
        </Reveal>

        <Reveal delay={0.12}>
          <div className="landing-demo-frame h-full rounded-[28px] p-[1.5px] shadow-[0_40px_90px_-40px_rgba(79,70,229,0.7)] transition-transform duration-500 hover:-translate-y-1.5">
            <div className="landing-new-way relative h-full overflow-hidden rounded-[26.5px] p-6 text-white sm:p-8">
              <div className="landing-stars absolute inset-0 opacity-30" aria-hidden />
              <span className="relative inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-cyan-200 ring-1 ring-white/15">
                <Sparkles className="h-3.5 w-3.5" /> With StudySearch AI
              </span>
              <div className="relative mt-6 flex h-40 flex-col justify-center gap-3" aria-hidden>
                <motion.div
                  initial={{ opacity: 0, x: 30 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-80px" }}
                  transition={{ duration: 0.7, delay: 0.3, ease: EASE }}
                  className="self-end rounded-2xl rounded-br-md bg-gradient-to-br from-indigo-500 to-violet-500 px-4 py-2 text-[14px] font-medium shadow-lg shadow-indigo-950/40"
                >
                  Why does the sky appear blue?
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, x: -30 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-80px" }}
                  transition={{ duration: 0.7, delay: 0.75, ease: EASE }}
                  className="max-w-[92%] rounded-2xl rounded-bl-md bg-white/10 px-4 py-3 ring-1 ring-white/15 backdrop-blur"
                >
                  <p className="text-[13.5px] leading-6 text-white/90">Air molecules scatter blue light the most, so it reaches your eyes from every direction.</p>
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-300/15 px-2 py-1 text-[11px] font-medium text-amber-200 ring-1 ring-amber-300/25">
                    <BookOpenCheck className="h-3 w-3" /> Class 10 · Science — NCERT passage
                  </span>
                </motion.div>
              </div>
              <motion.ul variants={LIST_STAGGER} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-80px" }} className="relative mt-6 space-y-3">
                {NEW_WAY.map((item) => (
                  <motion.li key={item} variants={LIST_ITEM} className="flex items-start gap-3 text-[15px] font-medium leading-6 text-white/95">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-400 text-emerald-950"><Check className="h-3 w-3" strokeWidth={3.5} /></span>
                    {item}
                  </motion.li>
                ))}
              </motion.ul>
            </div>
          </div>
        </Reveal>

        <motion.span
          aria-hidden
          initial={{ scale: 0, rotate: -90 }}
          whileInView={{ scale: 1, rotate: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ type: "spring", stiffness: 220, damping: 14, delay: 0.4 }}
          className="pointer-events-none absolute left-1/2 top-1/2 z-10 -ml-7 -mt-7 hidden h-14 w-14 place-items-center rounded-full bg-white text-slate-950 shadow-xl shadow-indigo-900/20 ring-1 ring-slate-900/10 lg:grid"
        >
          <ArrowRight className="h-5 w-5" />
        </motion.span>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- features */

function FeatureText({ icon: Icon, tint, title, text }: { icon: LucideIcon; tint: string; title: string; text: string }) {
  return (
    <div>
      <span className={`grid h-11 w-11 place-items-center rounded-2xl ${tint} transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110`}>
        <Icon className="h-5 w-5" />
      </span>
      <h3 className="mt-5 text-xl font-semibold tracking-tight text-slate-950">{title}</h3>
      <p className="mt-2 text-[15px] leading-7 text-slate-600">{text}</p>
    </div>
  );
}

function EvidenceVisual() {
  return (
    <div className="relative grid gap-4 sm:grid-cols-[1fr_1fr] sm:items-center">
      <div className="relative rotate-[-1.5deg] rounded-2xl border border-amber-900/10 bg-[#fffdf5] p-4 shadow-lg shadow-amber-900/10 transition-transform duration-500 group-hover:rotate-0">
        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-800/70">
          <span>NCERT · Science</span>
          <span>Class 10</span>
        </div>
        <div className="mt-3 h-1.5 w-11/12 rounded-full bg-slate-900/10" />
        <div className="mt-2 h-1.5 w-4/5 rounded-full bg-slate-900/10" />
        <p className="mt-3 font-display text-[13.5px] leading-6 text-slate-800">
          <motion.span
            initial={{ backgroundSize: "0% 100%" }}
            whileInView={{ backgroundSize: "100% 100%" }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 1.4, delay: 0.5, ease: EASE }}
            style={{ backgroundImage: "linear-gradient(rgb(253 224 71 / .7), rgb(253 224 71 / .7))", backgroundRepeat: "no-repeat" }}
            className="box-decoration-clone px-0.5"
          >
            Fine particles in the air scatter blue light far more strongly than red.
          </motion.span>
        </p>
        <div className="mt-3 h-1.5 w-10/12 rounded-full bg-slate-900/10" />
        <div className="mt-2 h-1.5 w-3/5 rounded-full bg-slate-900/10" />
      </div>
      <motion.div
        initial={{ opacity: 0, x: 24 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.8, delay: 1.2, ease: EASE }}
        className="rounded-2xl border border-indigo-500/15 bg-white p-4 shadow-lg shadow-indigo-900/10"
      >
        <div className="flex items-center gap-2 text-[11px] font-semibold text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" /> Verified against the source
        </div>
        <p className="mt-2 text-[13.5px] leading-6 text-slate-700">
          The sky looks blue because air molecules scatter blue light the most
          <sup className="ml-0.5 rounded bg-indigo-100 px-1 py-px text-[10px] font-bold text-indigo-700">1</sup>
        </p>
        <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900 ring-1 ring-amber-500/20">
          <BookOpenCheck className="h-3 w-3 text-amber-600" /> 1 · NCERT passage
        </div>
      </motion.div>
    </div>
  );
}

const LANGUAGE_SAMPLES = [
  { label: "English", lang: "en", text: "What is photosynthesis?" },
  { label: "हिंदी", lang: "hi", text: "प्रकाश संश्लेषण क्या है?" },
  { label: "Hinglish", lang: "en", text: "Photosynthesis kya hota hai?" },
];

function LanguageVisual() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setActive((current) => (current + 1) % LANGUAGE_SAMPLES.length), 2400);
    return () => window.clearInterval(id);
  }, []);
  const sample = LANGUAGE_SAMPLES[active];
  return (
    <div className="rounded-2xl border border-slate-900/[0.06] bg-gradient-to-br from-indigo-50 via-white to-cyan-50 p-4">
      <div className="flex gap-1 rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-900/[0.06]">
        {LANGUAGE_SAMPLES.map((item, i) => (
          <button key={item.label} type="button" onClick={() => setActive(i)} className="relative flex-1 rounded-full px-2 py-1.5 text-[12px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
            {i === active && <motion.span layoutId="landing-language-pill" className="absolute inset-0 rounded-full bg-slate-900" transition={{ type: "spring", stiffness: 380, damping: 30 }} />}
            <span className={`relative transition-colors ${i === active ? "text-white" : "text-slate-500"}`}>{item.label}</span>
          </button>
        ))}
      </div>
      <div className="flex h-24 items-center justify-center px-2 text-center">
        <AnimatePresence mode="wait">
          <motion.p
            key={sample.label}
            lang={sample.lang}
            initial={{ opacity: 0, y: 14, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -14, filter: "blur(6px)" }}
            transition={{ duration: 0.35, ease: EASE }}
            className="font-display text-[1.45rem] font-medium leading-snug tracking-tight text-slate-900"
          >
            {sample.text}
          </motion.p>
        </AnimatePresence>
      </div>
    </div>
  );
}

function ExplainerVisual() {
  return (
    <div className="relative h-44 overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500">
      <div className="landing-stars absolute inset-0 opacity-60" aria-hidden />
      <div className="absolute left-1/2 top-[44%] h-28 w-28 -translate-x-1/2 -translate-y-1/2">
        <div className="orbit-spin absolute inset-0 rounded-full border border-dashed border-white/40" style={{ "--orbit-duration": "9s" } as CSSProperties}>
          <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-cyan-200 shadow-[0_0_12px_2px_rgba(165,243,252,0.9)]" />
        </div>
        <div className="orbit-spin absolute inset-5 rounded-full border border-white/25" style={{ "--orbit-duration": "5s" } as CSSProperties}>
          <span className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-pink-200" />
        </div>
        <span className="core-breathe absolute left-1/2 top-1/2 -ml-4 -mt-4 h-8 w-8 rounded-full bg-gradient-to-br from-amber-200 to-amber-400 shadow-[0_0_30px_6px_rgba(252,211,77,0.7)]" />
      </div>
      <div className="absolute inset-x-3 bottom-3 flex items-center gap-2.5 rounded-xl bg-white/15 px-2.5 py-2 backdrop-blur-md">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-white text-indigo-600"><Play className="ml-0.5 h-3 w-3 fill-current" /></span>
        <span className="relative h-1 flex-1 overflow-hidden rounded-full bg-white/25"><span className="landing-progress absolute inset-y-0 left-0 rounded-full bg-white" /></span>
        <Volume2 className="h-3.5 w-3.5 text-white/90" />
      </div>
    </div>
  );
}

function MistakeVisual() {
  return (
    <div className="landing-paper relative h-44 overflow-hidden rounded-2xl border border-slate-900/[0.07] px-5 pt-4">
      <div className="landing-scan" aria-hidden />
      <p className="font-display text-[17px] italic leading-8 text-slate-700">2x + 6 = 14</p>
      <p className="relative inline-block font-display text-[17px] italic leading-8 text-slate-700">
        2x = 14 + 6
        <span className="landing-mark absolute -inset-x-2 inset-y-0.5 rounded-[50%] border-2 border-rose-500" aria-hidden />
      </p>
      <p className="font-display text-[17px] italic leading-8 text-slate-400 line-through decoration-rose-400/70">x = 10</p>
      <motion.div
        initial={{ opacity: 0, scale: 0.8, y: 8 }}
        whileInView={{ opacity: 1, scale: 1, y: 0 }}
        viewport={{ once: true, margin: "-60px" }}
        transition={{ delay: 0.9, type: "spring", stiffness: 260, damping: 18 }}
        className="absolute bottom-3 right-3 rounded-xl bg-white px-3 py-2 shadow-lg shadow-rose-900/10 ring-1 ring-rose-500/20"
      >
        <span className="block text-[11px] font-bold uppercase tracking-wider text-rose-600">{CATEGORIES.sign.label}</span>
        <span className="block text-[12px] text-slate-600">+6 should become −6</span>
      </motion.div>
    </div>
  );
}

function VideoVisual() {
  const cards = [
    "from-rose-400 to-orange-300 -rotate-6 -translate-x-8 group-hover:-rotate-12 group-hover:-translate-x-14",
    "from-indigo-400 to-cyan-300 rotate-6 translate-x-8 group-hover:rotate-12 group-hover:translate-x-14",
    "from-violet-500 to-fuchsia-400 group-hover:-translate-y-2 group-hover:scale-105",
  ];
  return (
    <div className="relative grid h-44 place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-rose-50 via-white to-violet-50">
      {cards.map((card, i) => (
        <div key={card} className={`absolute grid h-24 w-40 place-items-center rounded-2xl bg-gradient-to-br shadow-xl shadow-slate-900/15 transition-transform duration-500 ease-out ${card}`}>
          {i === cards.length - 1 && (
            <span className="relative grid h-11 w-11 place-items-center rounded-full bg-white text-violet-600 shadow-lg">
              <span className="live-ping absolute inset-0 rounded-full bg-white/70" aria-hidden />
              <Play className="relative ml-0.5 h-4 w-4 fill-current" />
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

const HEAT_COLORS = ["bg-slate-900/[0.05]", "bg-indigo-200", "bg-indigo-300", "bg-indigo-500", "bg-violet-600"];
const HEAT_COLUMNS = 26;
const HEAT_ROWS = 5;

function ProgressVisual() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });
  return (
    <div ref={ref} className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="flex shrink-0 items-center gap-3 rounded-2xl bg-gradient-to-br from-amber-400 to-rose-500 px-4 py-3 text-white shadow-lg shadow-rose-500/25">
        <Flame className="landing-flame h-7 w-7" />
        <span>
          <span className="block text-2xl font-bold leading-none tabular-nums"><CountUp value={12} /></span>
          <span className="block text-[11px] font-medium text-white/85">day streak</span>
        </span>
      </div>
      <div className="grid min-w-0 flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${HEAT_COLUMNS}, minmax(0, 1fr))` }} data-inview={inView} aria-hidden>
        {Array.from({ length: HEAT_COLUMNS * HEAT_ROWS }, (_, i) => {
          const column = i % HEAT_COLUMNS;
          // Deterministic pattern (no randomness, so server and client render the same cells).
          const level = Math.min(4, Math.floor((((i * 37 + column * 11) % 9) * (0.35 + column / HEAT_COLUMNS)) / 1.6));
          return <span key={i} className={`landing-cell aspect-square rounded-[3px] ${HEAT_COLORS[level]}`} style={{ animationDelay: `${column * 28 + (i % 5) * 18}ms` }} />;
        })}
      </div>
    </div>
  );
}

export function Features() {
  return (
    <section id="features" className="relative scroll-mt-24 py-20 sm:py-28">
      <SectionHeading
        eyebrow="Everything in one place"
        title="One question."
        accent="Five ways to understand it."
        text="Read the grounded answer, watch it animate, find a lesson video, check your own written work, and track how far you've come."
      />
      <div className="mt-14 grid gap-5 lg:grid-cols-6">
        <Reveal className="lg:col-span-4">
          <SpotlightCard className="h-full p-6 sm:p-8">
            <div className="grid h-full gap-8 md:grid-cols-[0.8fr_1.2fr] md:items-center">
              <FeatureText icon={ShieldCheck} tint="bg-emerald-100 text-emerald-600" title="Answers you can trust" text="Every explanation is built from your NCERT textbook and checked against it, with the source passage attached. No guesswork, no random internet." />
              <EvidenceVisual />
            </div>
          </SpotlightCard>
        </Reveal>
        <Reveal delay={0.08} className="lg:col-span-2">
          <SpotlightCard className="flex h-full flex-col justify-between gap-6 p-6 sm:p-8">
            <FeatureText icon={Languages} tint="bg-indigo-100 text-indigo-600" title="Speaks your language" text="Ask in English, हिंदी or Hinglish — and get the answer back the same way." />
            <LanguageVisual />
          </SpotlightCard>
        </Reveal>
        <Reveal className="lg:col-span-2">
          <SpotlightCard className="flex h-full flex-col justify-between gap-6 p-6 sm:p-8">
            <FeatureText icon={Clapperboard} tint="bg-violet-100 text-violet-600" title="Animated explainers" text="Turn any answer into a narrated, step-by-step animation — with a quick quiz to check you got it." />
            <ExplainerVisual />
          </SpotlightCard>
        </Reveal>
        <Reveal delay={0.08} className="lg:col-span-2">
          <SpotlightCard className="flex h-full flex-col justify-between gap-6 p-6 sm:p-8">
            <FeatureText icon={ScanLine} tint="bg-rose-100 text-rose-600" title="Mistake checker" text="Snap a photo of your written answer. Every slip gets marked — sign errors, missing steps, wrong units." />
            <MistakeVisual />
          </SpotlightCard>
        </Reveal>
        <Reveal delay={0.16} className="lg:col-span-2">
          <SpotlightCard className="flex h-full flex-col justify-between gap-6 p-6 sm:p-8">
            <FeatureText icon={Play} tint="bg-amber-100 text-amber-600" title="Lesson videos" text="Educational videos matched to the exact concept you're studying, right beside the answer." />
            <VideoVisual />
          </SpotlightCard>
        </Reveal>
        <Reveal className="lg:col-span-6">
          <SpotlightCard className="p-6 sm:p-8">
            <div className="grid gap-8 md:grid-cols-[0.7fr_1.3fr] md:items-center">
              <FeatureText icon={TrendingUp} tint="bg-cyan-100 text-cyan-700" title="Watch yourself improve" text="Daily streaks and an activity map turn steady study into a habit you can see." />
              <ProgressVisual />
            </div>
          </SpotlightCard>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ how it works */

const STEPS: { icon: LucideIcon; title: string; text: string; tint: string }[] = [
  { icon: MessageCircle, title: "Ask your doubt", text: "Type it the way you'd say it to a friend — in English, हिंदी or Hinglish. Pick a class and subject if you like.", tint: "from-indigo-500 to-violet-500" },
  { icon: Search, title: "We open the textbook", text: "The tutor finds the right NCERT passage, weighs the evidence and verifies the answer before you see it.", tint: "from-violet-500 to-fuchsia-500" },
  { icon: Sparkles, title: "Understand it your way", text: "Read the cited answer, play the animated explainer, watch a lesson — then check your own written work.", tint: "from-fuchsia-500 to-cyan-500" },
];

export function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 80%", "end 60%"] });
  const progress = useSpring(scrollYProgress, { stiffness: 90, damping: 24, mass: 0.4 });

  return (
    <section id="how" className="relative scroll-mt-24 py-20 sm:py-28">
      <SectionHeading eyebrow="How it works" title="From doubt to" accent="“oh, now I get it.”" text="Three steps, a few seconds. No hunting through chapters, tabs and videos." />
      <div ref={ref} className="relative mt-16">
        {/* Progress rail: vertical on phones, horizontal on desktop. Drawn as you scroll. */}
        <div aria-hidden className="absolute bottom-6 left-7 top-6 w-0.5 rounded-full bg-slate-900/[0.07] lg:hidden">
          <motion.div style={{ scaleY: progress }} className="h-full w-full origin-top rounded-full bg-gradient-to-b from-indigo-500 via-fuchsia-500 to-cyan-500" />
        </div>
        <div aria-hidden className="absolute left-[16.66%] right-[16.66%] top-7 hidden h-0.5 rounded-full bg-slate-900/[0.07] lg:block">
          <motion.div style={{ scaleX: progress }} className="h-full w-full origin-left rounded-full bg-gradient-to-r from-indigo-500 via-fuchsia-500 to-cyan-500" />
        </div>

        <ol className="relative grid gap-10 lg:grid-cols-3 lg:gap-8">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <Reveal delay={i * 0.14} className="flex gap-5 lg:flex-col lg:items-center lg:text-center">
                <motion.span
                  whileHover={{ scale: 1.1, rotate: 6 }}
                  transition={{ type: "spring", stiffness: 300, damping: 14 }}
                  className={`relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-xl shadow-indigo-500/30 ring-4 ring-[#f6f6ff] ${step.tint}`}
                >
                  <step.icon className="h-6 w-6" />
                  <span className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-white text-[11px] font-bold text-slate-900 shadow ring-1 ring-slate-900/10">{i + 1}</span>
                </motion.span>
                <div>
                  <h3 className="text-xl font-semibold tracking-tight text-slate-950 lg:mt-4">{step.title}</h3>
                  <p className="mt-2 max-w-sm text-[15px] leading-7 text-slate-600">{step.text}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------- facts */

export function Facts() {
  const facts = [
    { value: CLASS_LEVELS.length, label: "class levels", hint: `Class ${CLASS_LEVELS[0]} to ${CLASS_LEVELS[CLASS_LEVELS.length - 1]}` },
    { value: SUBJECTS.length, label: "subjects", hint: "Science to Hindi" },
    { value: 3, label: "languages", hint: "English · हिंदी · Hinglish" },
    { value: Object.keys(CATEGORIES).length, label: "kinds of mistakes caught", hint: "Concept, sign, units and more" },
  ];
  return (
    <section className="relative py-6">
      <Reveal>
        <dl className="grid gap-px overflow-hidden rounded-[32px] border border-white bg-slate-900/[0.06] shadow-[0_30px_80px_-40px_rgba(49,46,129,0.35)] sm:grid-cols-2 lg:grid-cols-4">
          {facts.map((fact) => (
            <div key={fact.label} className="group relative bg-white/85 px-6 py-8 text-center backdrop-blur-xl transition-colors hover:bg-white">
              <dd className="landing-gradient-text font-display text-6xl font-medium tracking-[-0.04em] tabular-nums transition-transform duration-500 group-hover:scale-110">
                <CountUp value={fact.value} />
              </dd>
              <dt className="mt-2 text-sm font-semibold text-slate-900">{fact.label}</dt>
              <dd className="mt-1 text-xs text-slate-500">{fact.hint}</dd>
            </div>
          ))}
        </dl>
      </Reveal>
    </section>
  );
}

/* --------------------------------------------------------------------- faq */

const FAQS: { q: string; a: string }[] = [
  { q: "Is StudySearch AI free to use?", a: "Yes. The Free plan is open to everyone and lets you learn every day. If you want a higher daily limit later, the Pro plan is on the pricing page." },
  { q: "Which classes and subjects does it cover?", a: `NCERT Classes ${CLASS_LEVELS[0]} to ${CLASS_LEVELS[CLASS_LEVELS.length - 1]}, across ${SUBJECTS.join(", ")}.` },
  { q: "Where do the answers come from?", a: "From your NCERT textbooks. The tutor finds the relevant passage, builds the explanation from it, checks the answer against it, and attaches the source so you can read it yourself." },
  { q: "Can I ask in Hindi or Hinglish?", a: "Yes. Type the way you naturally speak — English, हिंदी or Hinglish — and the answer comes back the same way." },
  { q: "What does the mistake checker do?", a: `Take a photo of your written answer and it marks each slip on the page — ${Object.keys(CATEGORIES).length} kinds of mistakes, from concept and sign errors to missing steps and wrong units.` },
  { q: "Do I need to install anything?", a: "No. It runs in the browser on your phone, tablet or laptop. Create an account and ask your first doubt." },
];

export function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" className="relative scroll-mt-24 py-20 sm:py-28">
      <SectionHeading eyebrow="Questions" title="Good questions," accent="straight answers." text="The things students and parents ask before they start." />
      <div className="mx-auto mt-12 max-w-3xl space-y-3">
        {FAQS.map((faq, i) => {
          const expanded = open === i;
          return (
            <Reveal key={faq.q} delay={i * 0.05} y={18}>
              <div className={`overflow-hidden rounded-2xl border bg-white/80 backdrop-blur transition-[border-color,box-shadow] duration-500 ${expanded ? "border-indigo-500/30 shadow-[0_24px_60px_-34px_rgba(79,70,229,0.5)]" : "border-slate-900/[0.07] hover:border-indigo-500/20"}`}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={`landing-faq-${i}`}
                    onClick={() => setOpen(expanded ? -1 : i)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[16px] font-semibold tracking-tight text-slate-950 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400 sm:px-6 sm:py-5"
                  >
                    {faq.q}
                    <motion.span
                      animate={{ rotate: expanded ? 45 : 0 }}
                      transition={{ type: "spring", stiffness: 300, damping: 20 }}
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors duration-300 ${expanded ? "bg-slate-950 text-white" : "bg-indigo-50 text-indigo-600"}`}
                    >
                      <Plus className="h-4 w-4" />
                    </motion.span>
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div
                      id={`landing-faq-${i}`}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.45, ease: EASE }}
                    >
                      <p className="px-5 pb-5 text-[15px] leading-7 text-slate-600 sm:px-6 sm:pb-6">{faq.a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- final CTA */

const CTA_PROMPTS = ["Why does the sky appear blue?", "Newton ka second law samjhao", "How do I balance a chemical equation?", "Explain the Pythagoras theorem"];

/** Types each prompt out, holds it, erases it and moves on — only while it is on screen. */
function TypedPrompt({ prompts }: { prompts: string[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref);
  const reduceMotion = useReducedMotion();
  const [text, setText] = useState(prompts[0]);

  useEffect(() => {
    if (!inView || reduceMotion) return;
    let cancelled = false;
    let timer = 0;
    const sleep = (ms: number) => new Promise<void>((resolve) => { timer = window.setTimeout(resolve, ms); });

    void (async () => {
      for (let i = 0; !cancelled; i++) {
        const prompt = prompts[i % prompts.length];
        for (let n = 0; n <= prompt.length; n++) {
          setText(prompt.slice(0, n));
          await sleep(42);
        }
        await sleep(1700);
        for (let n = prompt.length; n >= 0; n -= 2) {
          setText(prompt.slice(0, n));
          await sleep(16);
        }
        await sleep(250);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [inView, reduceMotion, prompts]);

  return <span ref={ref}>{text}</span>;
}


export function FinalCta({ startHref, startLabel }: { startHref: string; startLabel: string }) {
  return (
    <section className="relative py-20 sm:py-28">
      <Reveal>
        <div className="landing-cta relative isolate overflow-hidden rounded-[40px] px-6 py-16 text-center text-white shadow-[0_50px_120px_-40px_rgba(79,70,229,0.7)] sm:px-12 sm:py-24">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="landing-cta-ring absolute left-1/2 top-1/2 h-[520px] w-[520px] rounded-full border border-white/25" />
            <div className="landing-cta-ring landing-cta-ring-2 absolute left-1/2 top-1/2 h-[520px] w-[520px] rounded-full border border-white/25" />
            <div className="landing-cta-ring landing-cta-ring-3 absolute left-1/2 top-1/2 h-[520px] w-[520px] rounded-full border border-white/25" />
            <div className="landing-stars absolute inset-0 opacity-70" />
          </div>
          <motion.span
            initial={{ scale: 0, rotate: -30 }}
            whileInView={{ scale: 1, rotate: 0 }}
            viewport={{ once: true }}
            transition={{ type: "spring", stiffness: 200, damping: 12, delay: 0.2 }}
            className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur"
          >
            <Sparkles className="h-6 w-6" />
          </motion.span>
          <h2 className="mx-auto mt-6 max-w-3xl font-display text-[2.6rem] font-medium leading-[1.02] tracking-[-0.035em] sm:text-7xl">
            Stop searching. <span className="italic text-cyan-200">Start understanding.</span>
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-[17px] leading-8 text-white/85">
            Your NCERT textbooks, a patient tutor and a visual explainer — together in one workspace. Learn free, every day.
          </p>
          <div className="mt-10">
            <Magnetic strength={0.1} className="w-full max-w-xl">
              <Link
                href={startHref}
                aria-label={startLabel}
                className="landing-shine group relative flex items-center gap-3 overflow-hidden rounded-2xl bg-white p-2 pl-4 text-left shadow-2xl shadow-indigo-950/40 transition-transform duration-300 hover:scale-[1.02] active:scale-[0.99] sm:pl-5"
              >
                <Search className="h-5 w-5 shrink-0 text-indigo-500" />
                <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-slate-700" aria-hidden>
                  <TypedPrompt prompts={CTA_PROMPTS} />
                  <span className="landing-caret landing-caret-ink" />
                </span>
                <span className="landing-primary inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-3 text-sm font-semibold text-white sm:px-5">
                  <span className="hidden sm:inline">{startLabel}</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                </span>
              </Link>
            </Magnetic>
            <p className="mt-4 text-sm text-white/80">
              or{" "}
              <Link href={BILLING_ROUTES.pricing} className="font-semibold text-white underline decoration-white/40 underline-offset-4 transition hover:decoration-white">
                see pricing
              </Link>
            </p>
          </div>
          <ul className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-white/85">
            {["Free plan for everyone", "Cited NCERT answers", "English · हिंदी · Hinglish"].map((item) => (
              <li key={item} className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-cyan-200" /> {item}</li>
            ))}
          </ul>
        </div>
      </Reveal>
    </section>
  );
}

/** Small floating subject chip used around the hero. */
export function FloatChip({ icon: Icon, label, className, tint, delay = 0 }: { icon: LucideIcon; label: string; className: string; tint: string; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 0.9 + delay, type: "spring", stiffness: 180, damping: 14 }}
      className={`pointer-events-none absolute hidden xl:block ${className}`}
      aria-hidden
    >
      <div className="landing-float inline-flex items-center gap-2 rounded-2xl border border-white bg-white/85 px-3.5 py-2 text-[13px] font-semibold text-slate-800 shadow-xl shadow-indigo-900/10 backdrop-blur" style={{ animationDelay: `${-delay * 4}s` }}>
        <span className={`grid h-7 w-7 place-items-center rounded-lg ${tint}`}><Icon className="h-4 w-4" /></span>
        {label}
      </div>
    </motion.div>
  );
}

export const HERO_CHIPS: { icon: LucideIcon; label: string; className: string; tint: string; delay: number }[] = [
  { icon: Atom, label: "Physics", className: "left-[-4%] top-[150px] -rotate-6", tint: "bg-sky-100 text-sky-600", delay: 0 },
  { icon: Dna, label: "Biology", className: "right-[-4%] top-[130px] rotate-6", tint: "bg-emerald-100 text-emerald-600", delay: 0.15 },
  { icon: Sigma, label: "Mathematics", className: "left-[-3%] top-[360px] rotate-3", tint: "bg-violet-100 text-violet-600", delay: 0.3 },
  { icon: FlaskConical, label: "Chemistry", className: "right-[-3%] top-[350px] -rotate-3", tint: "bg-pink-100 text-pink-600", delay: 0.45 },
  { icon: Landmark, label: "History", className: "left-[-5%] top-[560px] -rotate-3", tint: "bg-amber-100 text-amber-600", delay: 0.6 },
  { icon: Camera, label: "Check my answer", className: "right-[-5%] top-[570px] rotate-3", tint: "bg-rose-100 text-rose-600", delay: 0.75 },
];
