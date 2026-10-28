import Link from "next/link";
import { BrainCircuit, CheckCircle2 } from "lucide-react";
import type { ReactNode } from "react";

const HIGHLIGHTS = [
  "Answers grounded in NCERT with citations",
  "Learn in English, Hindi or Hinglish",
  "Visual explanations and curated videos",
];

/** Split-screen frame shared by every sign-in, sign-up and recovery screen. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#040b14] text-white">
      <div className="pointer-events-none fixed inset-0" aria-hidden>
        <div className="absolute left-1/2 top-[-30%] h-[640px] w-[860px] -translate-x-1/2 rounded-full bg-cyan-400/10 blur-[120px]" />
        <div className="absolute bottom-[-25%] left-[-10%] h-[480px] w-[480px] rounded-full bg-indigo-500/10 blur-[120px]" />
      </div>
      <div className="relative mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_440px]">
        <section className="hidden lg:block">
          <Link href="/" className="inline-flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-cyan-300/10 ring-1 ring-cyan-300/20">
              <BrainCircuit className="h-5 w-5 text-cyan-200" />
            </span>
            <span className="text-lg font-semibold tracking-tight">StudySearch AI</span>
          </Link>
          <h1 className="mt-10 max-w-lg text-5xl font-semibold tracking-[-0.045em]">
            Search less. <span className="text-cyan-300">Understand more.</span>
          </h1>
          <ul className="mt-8 space-y-3 text-slate-400">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-center gap-3">
                <CheckCircle2 className="h-4 w-4 text-cyan-300" /> {item}
              </li>
            ))}
          </ul>
        </section>
        <section className="w-full">
          <Link href="/" className="mb-8 inline-flex items-center gap-3 lg:hidden">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-300/10 ring-1 ring-cyan-300/20">
              <BrainCircuit className="h-5 w-5 text-cyan-200" />
            </span>
            <span className="font-semibold tracking-tight">StudySearch AI</span>
          </Link>
          <div className="rounded-[26px] border border-white/10 bg-white/[0.04] p-6 shadow-2xl shadow-cyan-950/20 backdrop-blur-xl sm:p-8">
            {children}
          </div>
        </section>
      </div>
    </main>
  );
}

export function AuthHeader({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <header className="mb-6">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {description && <p className="mt-2 text-sm leading-6 text-slate-400">{description}</p>}
    </header>
  );
}
