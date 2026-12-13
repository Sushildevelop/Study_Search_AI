"use client";

import Link from "next/link";
import { AnimatePresence, MotionConfig, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { ArrowRight, BrainCircuit, Check, ChevronDown, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { homeFor, ROUTES } from "@/lib/auth/routes";
import { BILLING_ROUTES } from "@/lib/billing/routes";
import { HeroDemo } from "./landing-demo";
import { EASE, Magnetic } from "./landing-motion";
import { Compare, Facts, Faq, Features, FinalCta, FloatChip, HERO_CHIPS, HowItWorks, SubjectMarquee } from "./landing-sections";

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#how", label: "How it works" },
  { href: "#faq", label: "FAQ" },
  { href: BILLING_ROUTES.pricing, label: "Pricing" },
];

function Logo() {
  return (
    <Link href="/" className="group flex items-center gap-2.5">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-400 text-white shadow-lg shadow-indigo-500/30 transition-transform duration-500 group-hover:rotate-[10deg] group-hover:scale-105">
        <BrainCircuit className="h-[18px] w-[18px]" />
      </span>
      <span className="font-semibold tracking-tight text-slate-950">StudySearch AI</span>
    </Link>
  );
}

function Nav({ workspaceHref }: { workspaceHref: string | null }) {
  const { scrollY, scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 28, mass: 0.3 });
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, "change", (latest) => setScrolled(latest > 24));

  return (
    <>
      <motion.div aria-hidden style={{ scaleX: progress }} className="fixed inset-x-0 top-0 z-50 h-[3px] origin-left bg-gradient-to-r from-indigo-500 via-fuchsia-500 to-cyan-400" />
      <motion.header
        initial={{ y: -80, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.9, ease: EASE }}
        className="fixed inset-x-0 top-0 z-40 px-3 pt-4 sm:px-6"
      >
        <nav
          className={`mx-auto flex max-w-6xl items-center justify-between rounded-2xl border px-3 py-2.5 backdrop-blur-xl transition-all duration-500 sm:px-4 ${
            scrolled ? "border-slate-900/[0.07] bg-white/80 shadow-[0_18px_50px_-24px_rgba(49,46,129,0.45)]" : "border-white/60 bg-white/45 shadow-none"
          }`}
        >
          <Logo />
          <div className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="landing-underline rounded-lg px-3.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-950">
                {link.label}
              </Link>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {workspaceHref ? (
              <Link href={workspaceHref} className="landing-shine relative inline-flex items-center gap-1.5 overflow-hidden rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white transition-transform duration-300 hover:-translate-y-0.5">
                Open workspace <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link href={ROUTES.login} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-950 sm:px-3.5">
                  Sign in
                </Link>
                <Link href={ROUTES.register} className="landing-shine relative inline-flex items-center overflow-hidden rounded-xl bg-slate-950 px-3.5 py-2 text-sm font-semibold text-white transition-transform duration-300 hover:-translate-y-0.5 sm:px-4">
                  Get started
                </Link>
              </>
            )}
          </div>
        </nav>
      </motion.header>
    </>
  );
}

/** Headline line whose words rise out of a clipped baseline one after another. */
function RisingWords({ text, delay, className = "" }: { text: string; delay: number; className?: string }) {
  return (
    <span className="block">
      {text.split(" ").map((word, i) => (
        <span key={word + i} className="-mx-[0.07em] -mt-[0.2em] inline-block overflow-hidden px-[0.2em] pb-[0.14em] pt-[0.2em] align-bottom">
          <motion.span
            initial={{ y: "115%", rotate: 6 }}
            animate={{ y: 0, rotate: 0 }}
            transition={{ duration: 1, delay: delay + i * 0.09, ease: EASE }}
            className={`-mx-[0.2em] -my-[0.2em] inline-block origin-bottom-left px-[0.2em] py-[0.2em] ${className}`}
          >
            {word}
          </motion.span>
          {" "}
        </span>
      ))}
    </span>
  );
}

function Hero({ startHref, startLabel }: { startHref: string; startLabel: string }) {
  const { scrollY } = useScroll();
  const copyY = useTransform(scrollY, [0, 600], [0, -50]);
  const copyOpacity = useTransform(scrollY, [0, 520], [1, 0.25]);
  const demoScale = useTransform(scrollY, [0, 500], [1, 1.04]);
  // The demo starts leaning back and stands upright as the visitor scrolls toward it.
  const reduceMotion = useReducedMotion();
  const demoTilt = useTransform(scrollY, [0, 460], [reduceMotion ? 0 : 16, 0]);

  return (
    <section className="relative pb-10 pt-32 text-center sm:pt-40">
      {HERO_CHIPS.map((chip) => (
        <FloatChip key={chip.label} {...chip} />
      ))}

      <motion.div style={{ y: copyY, opacity: copyOpacity }} className="relative mx-auto max-w-4xl">
        <motion.div initial={{ opacity: 0, y: 16, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.8, ease: EASE }}>
          <span className="landing-badge inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px] font-semibold text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" /> NCERT-grounded AI tutor · Classes 6–12
          </span>
        </motion.div>

        <h1 className="mt-7 font-display text-[3.3rem] font-medium leading-[0.98] tracking-[-0.04em] text-slate-950 sm:text-[5.2rem] lg:text-[6.6rem]">
          <RisingWords text="Search less." delay={0.15} />
          <span className="relative block">
            <RisingWords text="Understand more." delay={0.35} className="landing-gradient-text italic" />
            {/* Hand-drawn underline that inks itself in once the words have landed. */}
            <svg aria-hidden viewBox="0 0 600 24" fill="none" className="pointer-events-none absolute -bottom-2 left-1/2 w-[64%] -translate-x-1/2 sm:-bottom-3">
              <defs>
                <linearGradient id="hero-underline" x1="0" x2="1" y1="0" y2="0">
                  <stop offset="0" stopColor="#6366f1" />
                  <stop offset="0.5" stopColor="#d946ef" />
                  <stop offset="1" stopColor="#22d3ee" />
                </linearGradient>
              </defs>
              <motion.path
                d="M6 15 C 110 3, 230 22, 330 10 S 520 5, 594 13"
                stroke="url(#hero-underline)"
                strokeWidth="5"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 1.1, delay: 1.2, ease: EASE }}
              />
            </svg>
          </span>
        </h1>

        <motion.p
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.7, ease: EASE }}
          className="mx-auto mt-7 max-w-2xl text-lg leading-8 text-slate-600 sm:text-xl sm:leading-9"
        >
          Ask in English, हिंदी or Hinglish. Get answers backed by the exact NCERT passage — then watch them come alive as
          animated explainers, lesson videos and instant mistake checks.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.85, ease: EASE }}
          className="mt-9 flex flex-wrap items-center justify-center gap-3"
        >
          <Magnetic>
            <Link href={startHref} className="landing-shine landing-primary group relative inline-flex items-center gap-2 overflow-hidden rounded-2xl px-7 py-4 text-base font-semibold text-white transition-transform duration-300 hover:scale-[1.03] active:scale-[0.98]">
              {startLabel} <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
          </Magnetic>
          <a href="#how" className="group inline-flex items-center gap-2 rounded-2xl border border-slate-900/10 bg-white/70 px-6 py-4 text-base font-semibold text-slate-800 shadow-sm backdrop-blur transition hover:border-indigo-500/30 hover:bg-white">
            See how it works <ChevronDown className="h-4 w-4 text-indigo-500 transition-transform duration-300 group-hover:translate-y-0.5" />
          </a>
        </motion.div>

        <motion.ul
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1, delay: 1.1 }}
          className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-medium text-slate-600"
        >
          {["Free to start", "Answers cited from NCERT", "Made for Indian classrooms"].map((item) => (
            <li key={item} className="inline-flex items-center gap-1.5">
              <span className="grid h-4 w-4 place-items-center rounded-full bg-emerald-500 text-white"><Check className="h-2.5 w-2.5" strokeWidth={4} /></span>
              {item}
            </li>
          ))}
        </motion.ul>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 70, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 1.2, delay: 0.95, ease: EASE }}
        className="relative mt-16 px-1 [perspective:1600px]"
      >
        <motion.div style={{ scale: demoScale, rotateX: demoTilt, transformOrigin: "50% 0%" }}>
          <HeroDemo />
        </motion.div>
      </motion.div>
    </section>
  );
}

const GLOW_SIZE = 620;

function Aurora() {
  // A soft light that trails the mouse across the hero. `main` starts at the top of the page, so page coordinates map 1:1.
  const x = useMotionValue(-GLOW_SIZE);
  const y = useMotionValue(-GLOW_SIZE);
  const glowX = useSpring(x, { stiffness: 60, damping: 18, mass: 0.6 });
  const glowY = useSpring(y, { stiffness: 60, damping: 18, mass: 0.6 });
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      x.set(event.pageX - GLOW_SIZE / 2);
      y.set(event.pageY - GLOW_SIZE / 2);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [reduceMotion, x, y]);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[1180px] overflow-hidden">
      <div className="aurora-blob aurora-a" />
      <div className="aurora-blob aurora-b" />
      <div className="aurora-blob aurora-c" />
      <div className="aurora-blob aurora-d" />
      <motion.div
        style={{ x: glowX, y: glowY, width: GLOW_SIZE, height: GLOW_SIZE }}
        className="absolute left-0 top-0 rounded-full bg-[radial-gradient(circle,rgb(129_140_248/.42),rgb(34_211_238/.16)_40%,transparent_68%)]"
      />
      <div className="landing-grid absolute inset-0" />
      <div className="landing-grain absolute inset-0" />
      <div className="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-b from-transparent to-[#f6f6ff]" />
    </div>
  );
}

/** Call-to-action pill that slides up once the hero is out of view, and steps aside for the final CTA. */
function StickyDock({ href, label }: { href: string; label: string }) {
  const { scrollY, scrollYProgress } = useScroll();
  const [visible, setVisible] = useState(false);
  useMotionValueEvent(scrollY, "change", (latest) => setVisible(latest > 760 && scrollYProgress.get() < 0.84));

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ y: 90, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 90, opacity: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 26 }}
          className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"
        >
          <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/90 p-1.5 pl-4 text-white shadow-[0_24px_60px_-18px_rgba(49,46,129,0.75)] backdrop-blur-xl">
            <span className="relative flex h-2 w-2">
              <span className="live-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            <span className="hidden text-sm font-medium text-white/85 sm:inline">Your next doubt, answered from the textbook.</span>
            <span className="text-sm font-medium text-white/85 sm:hidden">Got a doubt?</span>
            <Link href={href} className="landing-shine group relative inline-flex items-center gap-1.5 overflow-hidden rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-400 px-4 py-2.5 text-sm font-semibold text-white transition-transform duration-300 hover:scale-[1.04] active:scale-[0.97]">
              {label} <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Footer() {
  return (
    <footer className="relative border-t border-slate-900/[0.07] py-10">
      <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
        <Logo />
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-medium text-slate-600">
          <Link href="#features" className="transition-colors hover:text-slate-950">Features</Link>
          <Link href="#how" className="transition-colors hover:text-slate-950">How it works</Link>
          <Link href="#faq" className="transition-colors hover:text-slate-950">FAQ</Link>
          <Link href={BILLING_ROUTES.pricing} className="transition-colors hover:text-slate-950">Pricing</Link>
          <Link href={ROUTES.login} className="transition-colors hover:text-slate-950">Sign in</Link>
        </div>
        <p className="text-xs text-slate-500">© {new Date().getFullYear()} StudySearch AI</p>
      </div>
    </footer>
  );
}

export function MarketingShell() {
  const { user } = useAuth();
  const startHref = user ? homeFor(user) : ROUTES.register;
  const startLabel = user ? "Open your workspace" : "Start learning free";

  return (
    <MotionConfig reducedMotion="user">
      <main className="landing relative min-h-screen overflow-x-clip bg-[#f6f6ff] text-slate-900">
        <Aurora />
        <Nav workspaceHref={user ? homeFor(user) : null} />
        <div className="relative mx-auto max-w-6xl px-5 sm:px-8">
          <Hero startHref={startHref} startLabel={startLabel} />
          <SubjectMarquee />
          <Compare />
          <Features />
          <HowItWorks />
          <Facts />
          <Faq />
          <FinalCta startHref={startHref} startLabel={startLabel} />
          <Footer />
        </div>
        <StickyDock href={startHref} label={startLabel} />
      </main>
    </MotionConfig>
  );
}
