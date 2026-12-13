"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MotionConfig, motion, useMotionValue, useReducedMotion, useSpring, type Variants } from "framer-motion";
import { ArrowLeft, BookOpenCheck, BrainCircuit, Check, CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { useEffect, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ROUTES } from "@/lib/auth/routes";

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

const HIGHLIGHTS = [
  "Answers grounded in NCERT with citations",
  "Learn in English, Hindi or Hinglish",
  "Visual explanations and curated videos",
];

/** Parent/child variants for content that should arrive one piece after another. */
const STAGGER: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.08, delayChildren: 0.12 } } };
const HIGHLIGHT_STAGGER: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.1, delayChildren: 0.5 } } };
const ITEM: Variants = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } } };

export function AuthStagger({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div variants={STAGGER} initial="hidden" animate="show" className={className}>
      {children}
    </motion.div>
  );
}

/** One step of an `AuthStagger`. Outside a stagger it simply renders its children. */
export function AuthItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div variants={ITEM} className={className}>
      {children}
    </motion.div>
  );
}

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="group inline-flex items-center gap-3">
      <span className={`grid place-items-center rounded-xl bg-cyan-300/10 ring-1 ring-cyan-300/20 transition-transform duration-500 group-hover:rotate-[10deg] group-hover:scale-105 ${compact ? "h-10 w-10" : "h-11 w-11"}`}>
        <BrainCircuit className="h-5 w-5 text-cyan-200" />
      </span>
      <span className={`font-semibold tracking-tight ${compact ? "" : "text-lg"}`}>StudySearch AI</span>
    </Link>
  );
}

/** Returns to the landing page from any auth screen. */
function BackToHome() {
  return (
    <Link
      href="/"
      className="group inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] px-3.5 py-1.5 text-sm font-medium text-slate-300 ring-1 ring-white/10 transition-colors duration-300 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50 lg:ml-auto"
    >
      <ArrowLeft className="h-4 w-4 transition-transform duration-300 group-hover:-translate-x-0.5" aria-hidden />
      Back to home
    </Link>
  );
}

function RisingLine({ text, delay, className = "" }: { text: string; delay: number; className?: string }) {
  return (
    <span className="block overflow-hidden pb-[0.12em]">
      <motion.span
        initial={{ y: "110%" }}
        animate={{ y: 0 }}
        transition={{ duration: 1, delay, ease: EASE }}
        className={`inline-block ${className}`}
      >
        {text}
      </motion.span>
    </span>
  );
}

const PREVIEW_STEPS = ["Searching NCERT", "Verifying answer"];
const PREVIEW_TICKS = 9;

/** A small looping glimpse of the product: a doubt goes in, the textbook is checked, a cited answer comes out. */
function Preview() {
  const reduceMotion = useReducedMotion();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (reduceMotion) {
      setTick(PREVIEW_TICKS - 1);
      return;
    }
    const id = window.setInterval(() => setTick((current) => (current + 1) % PREVIEW_TICKS), 850);
    return () => window.clearInterval(id);
  }, [reduceMotion]);
  const answered = tick >= 3;

  return (
    <motion.div
      initial={{ opacity: 0, y: 30, rotate: -3 }}
      animate={{ opacity: 1, y: 0, rotate: -1.5 }}
      transition={{ duration: 1.1, delay: 0.7, ease: EASE }}
      className="relative mt-12 max-w-md"
      aria-hidden
    >
      <div className="absolute -inset-6 rounded-[40px] bg-gradient-to-r from-cyan-400/20 via-indigo-500/20 to-fuchsia-500/20 blur-3xl" />
      <div className="landing-float relative rounded-3xl border border-white/10 bg-white/[0.05] p-5 shadow-2xl shadow-black/40 backdrop-blur-xl">
        <div className="flex justify-end">
          <span className="rounded-2xl rounded-br-md bg-gradient-to-br from-indigo-500 to-violet-500 px-3.5 py-2 text-[13.5px] font-medium text-white shadow-lg shadow-indigo-950/50">
            Photosynthesis kya hota hai?
          </span>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {PREVIEW_STEPS.map((label, i) => {
            const done = tick > i + 1;
            const active = tick === i + 1;
            return (
              <span
                key={label}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 transition-colors duration-300 ${
                  done ? "bg-emerald-400/10 text-emerald-200 ring-emerald-300/25" : active ? "bg-cyan-300/10 text-cyan-100 ring-cyan-300/30" : "bg-white/[0.03] text-slate-500 ring-white/10"
                }`}
              >
                {done ? <Check className="h-3 w-3" /> : active ? <Loader2 className="h-3 w-3 animate-spin" /> : <span className="h-1.5 w-1.5 rounded-full bg-current opacity-50" />}
                {label}
              </span>
            );
          })}
        </div>
        <div className={`mt-4 flex gap-3 transition-all duration-500 ${answered ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`}>
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 text-white">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-[13.5px] leading-6 text-slate-200">
              Hare paudhe sunlight, paani aur carbon dioxide se apna khana banate hain, aur oxygen chhodte hain.
            </p>
            <span className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-300/10 px-2 py-1 text-[11px] font-medium text-amber-200 ring-1 ring-amber-300/20">
              <BookOpenCheck className="h-3 w-3" /> Class 10 · Science — Life Processes
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function Backdrop() {
  // Soft light that follows the mouse (viewport coordinates, since the backdrop is fixed).
  const x = useMotionValue(-600);
  const y = useMotionValue(-600);
  const glowX = useSpring(x, { stiffness: 60, damping: 18, mass: 0.6 });
  const glowY = useSpring(y, { stiffness: 60, damping: 18, mass: 0.6 });
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      x.set(event.clientX - 260);
      y.set(event.clientY - 260);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [reduceMotion, x, y]);

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
      <div className="auth-blob auth-blob-a" />
      <div className="auth-blob auth-blob-b" />
      <div className="auth-blob auth-blob-c" />
      <div className="auth-grid absolute inset-0" />
      <div className="absolute inset-0 opacity-[0.12]"><div className="landing-stars absolute inset-0" /></div>
      <motion.div
        style={{ x: glowX, y: glowY }}
        className="absolute left-0 top-0 h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgb(103_232_249/.13),rgb(129_140_248/.07)_45%,transparent_70%)]"
      />
    </div>
  );
}

const SWITCH_TABS = [
  { href: ROUTES.login, label: "Sign in" },
  { href: ROUTES.register, label: "Create account" },
];

/** Sign in / Create account toggle. The shell outlives route changes, so the pill glides between the two. */
function AuthSwitch({ pathname }: { pathname: string }) {
  if (!SWITCH_TABS.some((tab) => tab.href === pathname)) return null;
  return (
    <nav aria-label="Account" className="relative z-10 mb-7 grid grid-cols-2 rounded-2xl bg-black/30 p-1 ring-1 ring-white/10">
      {SWITCH_TABS.map((tab) => {
        const active = tab.href === pathname;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className="relative rounded-xl py-2 text-center text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50"
          >
            {active && (
              <motion.span
                layoutId="auth-switch-pill"
                className="absolute inset-0 rounded-xl bg-gradient-to-r from-cyan-300/20 to-indigo-400/20 shadow-[0_8px_24px_-10px_rgba(103,232,249,0.6)] ring-1 ring-cyan-300/30"
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
              />
            )}
            <span className={`relative transition-colors duration-300 ${active ? "text-white" : "text-slate-400 hover:text-slate-200"}`}>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Split-screen frame shared by every sign-in, sign-up and recovery screen. */
export function AuthShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const onCardMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
  };

  return (
    <MotionConfig reducedMotion="user">
      <main className="relative min-h-screen overflow-hidden bg-[#040b14] text-white">
        <Backdrop />
        <div className="relative mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_440px]">
          <section className="hidden lg:block">
            <motion.div initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE }}>
              <Logo />
            </motion.div>
            <h1 className="mt-10 max-w-lg text-5xl font-semibold leading-[1.08] tracking-[-0.045em]">
              <RisingLine text="Search less." delay={0.1} />
              <RisingLine text="Understand more." delay={0.24} className="auth-gradient-text" />
            </h1>
            <motion.ul variants={HIGHLIGHT_STAGGER} initial="hidden" animate="show" className="mt-8 space-y-3 text-slate-400">
              {HIGHLIGHTS.map((item) => (
                <motion.li key={item} variants={ITEM} className="flex items-center gap-3">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-cyan-300" /> {item}
                </motion.li>
              ))}
            </motion.ul>
            <Preview />
          </section>

          <section className="w-full">
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: EASE }}
              className="mb-6 flex items-center justify-between gap-4 lg:mb-5"
            >
              <span className="lg:hidden">
                <Logo compact />
              </span>
              <BackToHome />
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 36, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.9, delay: 0.1, ease: EASE }}
              className="glow-border rounded-[26px] shadow-2xl shadow-cyan-950/40"
            >
              <div onPointerMove={onCardMove} className="spotlight relative rounded-[26px] bg-[#0a1322]/85 p-6 backdrop-blur-xl sm:p-8">
                <AuthSwitch pathname={pathname} />
                {/* Re-keyed per route so each auth screen eases in when you move between them. */}
                <motion.div
                  key={pathname}
                  initial={{ opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.55, ease: EASE }}
                  className="relative z-10"
                >
                  {children}
                </motion.div>
              </div>
            </motion.div>
          </section>
        </div>
      </main>
    </MotionConfig>
  );
}

export function AuthHeader({ title, description, icon }: { title: string; description?: ReactNode; icon?: ReactNode }) {
  return (
    <header className="mb-6">
      {icon && (
        <motion.span
          initial={{ scale: 0, rotate: -35 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 240, damping: 14, delay: 0.15 }}
          className="relative mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-cyan-300 to-indigo-400 text-slate-950 shadow-lg shadow-cyan-500/30 [&>svg]:relative [&>svg]:h-5 [&>svg]:w-5"
        >
          <span className="core-breathe absolute -inset-2 rounded-3xl bg-cyan-300/30 blur-lg" aria-hidden />
          {icon}
        </motion.span>
      )}
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {description && <p className="mt-2 text-sm leading-6 text-slate-400">{description}</p>}
    </header>
  );
}
