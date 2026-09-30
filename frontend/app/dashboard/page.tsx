"use client";
import { useState } from "react";
import { ArrowUpRight, BookOpen, BrainCircuit, Languages, PlayCircle, Sparkles, Target, Zap } from "lucide-react";
import { motion } from "framer-motion";

const suggestions = ["Explain photosynthesis", "Solve a quadratic equation", "What is Newton's second law?", "Explain the French Revolution"];

export default function DashboardPage() {
  const [query,setQuery]=useState("");
  const [language,setLanguage]=useState("auto");
  return <main className="min-h-screen overflow-hidden bg-[#06111f] text-slate-100">
    <div className="pointer-events-none fixed inset-0 -z-0 bg-[radial-gradient(circle_at_80%_10%,rgba(34,211,238,.16),transparent_32%),radial-gradient(circle_at_15%_45%,rgba(99,102,241,.12),transparent_28%)]"/>
    <div className="relative mx-auto max-w-7xl px-5 py-5 sm:px-8">
      <header className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur-xl">
        <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-400/15 ring-1 ring-cyan-300/25"><BrainCircuit className="h-5 w-5 text-cyan-300"/></div><div><div className="font-semibold tracking-tight">StudySearch AI</div><div className="text-xs text-slate-400">Your NCERT learning copilot</div></div></div>
        <div className="flex items-center gap-2"><button className="hidden rounded-xl px-3 py-2 text-sm text-slate-300 transition hover:bg-white/5 sm:block">Dashboard</button><button className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200">Profile</button></div>
      </header>

      <section className="grid gap-7 pb-10 pt-10 lg:grid-cols-[1.15fr_.85fr] lg:items-end">
        <div><div className="mb-3 inline-flex items-center gap-2 rounded-full border border-cyan-300/15 bg-cyan-300/5 px-3 py-1 text-xs font-medium text-cyan-200"><Sparkles className="h-3.5 w-3.5"/> NCERT-grounded • bilingual • student-first</div>
          <motion.h1 initial={{opacity:0,y:16}} animate={{opacity:1,y:0}} className="max-w-4xl text-4xl font-semibold tracking-[-0.04em] sm:text-6xl">Ask anything you are learning.<span className="text-cyan-300"> Get the source with it.</span></motion.h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-slate-400 sm:text-lg">Understand concepts in English, Hindi, or Hinglish with NCERT-grounded answers, citations, visual explainers, and learning videos.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4"><Stat icon={<Target/>} label="Daily AI" value="50" sub="questions"/><Stat icon={<BookOpen/>} label="Knowledge" value="NCERT" sub="grounded"/><Stat icon={<Languages/>} label="Language" value="3" sub="modes"/><Stat icon={<Zap/>} label="Mode" value="Live" sub="focused"/></div>
      </section>

      <section className="rounded-[28px] border border-white/10 bg-white/[0.045] p-3 shadow-2xl shadow-cyan-950/20 backdrop-blur-xl sm:p-4">
        <div className="rounded-[22px] border border-white/10 bg-[#091522] p-4 sm:p-6"><div className="flex items-center justify-between gap-3"><div><p className="text-sm font-medium text-slate-200">Start a focused study session</p><p className="mt-1 text-xs text-slate-500">Answers stay grounded in your selected context.</p></div><select value={language} onChange={e=>setLanguage(e.target.value)} className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-200 outline-none"><option value="auto">Auto</option><option value="en">English</option><option value="hi">Hindi</option><option value="hinglish">Hinglish</option></select></div><div className="mt-5 flex gap-3 rounded-2xl border border-white/10 bg-black/10 p-2"><textarea value={query} onChange={e=>setQuery(e.target.value)} rows={2} placeholder="e.g. Explain photosynthesis step by step…" className="min-h-20 flex-1 resize-none bg-transparent px-3 py-2 text-base text-white outline-none placeholder:text-slate-600"/><button className="self-end rounded-2xl bg-cyan-300 px-4 py-3 font-semibold text-slate-950 transition hover:-translate-y-0.5 hover:bg-cyan-200"><ArrowUpRight className="h-5 w-5"/></button></div><div className="mt-4 flex flex-wrap gap-2">{suggestions.map(item=><button key={item} onClick={()=>setQuery(item)} className="rounded-full border border-white/8 bg-white/[0.035] px-3 py-2 text-xs text-slate-400 transition hover:border-cyan-300/25 hover:text-cyan-200">{item}</button>)}</div></div>
      </section>

      <section className="grid gap-4 py-8 md:grid-cols-3"><Feature icon={<BookOpen/>} title="Source-backed answers" body="See the NCERT chapter, section, page, and evidence behind the explanation."/><Feature icon={<PlayCircle/>} title="Learn with video" body="Get focused educational video recommendations alongside the concept."/><Feature icon={<Sparkles/>} title="Visual explanations" body="Turn hard ideas into structured animation scenes built for learning." light/></section>
    </div>
  </main>
}
function Stat({icon,label,value,sub}:{icon:React.ReactNode;label:string;value:string;sub:string}){return <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4"><div className="mb-3 text-slate-500">{icon}</div><div className="text-xs text-slate-500">{label}</div><div className="mt-1 text-xl font-semibold">{value}</div><div className="text-xs text-slate-500">{sub}</div></div>}
function Feature({icon,title,body,light}:{icon:React.ReactNode;title:string;body:string;light?:boolean}){return <motion.div whileHover={{y:-4}} className="rounded-2xl border border-white/8 bg-white/[0.035] p-5"><div className={`mb-4 grid h-10 w-10 place-items-center rounded-xl ${light?"bg-violet-400/10 text-violet-300":"bg-cyan-300/10 text-cyan-300"}`}>{icon}</div><h3 className="font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-500">{body}</p></motion.div>}
