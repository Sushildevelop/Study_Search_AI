"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserMenu } from "@/components/auth/user-menu";
import { Activity, AlertTriangle, BookOpen, ChevronDown, CreditCard, Database, FileText, LayoutDashboard, Search, ShieldCheck, Sparkles, Users, ArrowUpRight } from "lucide-react";
import { motion } from "framer-motion";

const nav=[["Overview",LayoutDashboard],["Users",Users],["NCERT Library",BookOpen],["AI Usage",Activity],["Billing",CreditCard],["Audit Logs",ShieldCheck],["System",Database]] as const;
const navRoutes:Record<string,string>={Users:"/admin/users",Billing:"/admin/billing"};

export default function AdminDashboard(){
 const [active,setActive]=useState("Overview");
 const router=useRouter();
 return <main className="min-h-screen bg-[#050912] text-slate-100">
  <div className="fixed inset-0 -z-0 bg-[radial-gradient(circle_at_80%_0%,rgba(56,189,248,.09),transparent_28%),radial-gradient(circle_at_10%_80%,rgba(129,140,248,.08),transparent_24%)]"/>
  <div className="relative flex min-h-screen">
   <aside className="hidden w-72 border-r border-white/8 bg-black/15 px-4 py-5 lg:block">
    <div className="mb-8 flex items-center gap-3 px-2"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-cyan-300/10 ring-1 ring-cyan-200/15"><Sparkles className="h-5 w-5 text-cyan-200"/></div><div><div className="font-semibold">StudySearch AI</div><div className="text-xs text-slate-500">Admin control center</div></div></div>
    <nav className="space-y-1">{nav.map(([label,Icon])=><button key={label} onClick={()=>navRoutes[label]?router.push(navRoutes[label]):setActive(label)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm transition ${active===label?"bg-cyan-300/10 text-cyan-100 ring-1 ring-cyan-300/10":"text-slate-500 hover:bg-white/[0.04] hover:text-slate-200"}`}><Icon className="h-4.5 w-4.5"/>{label}</button>)}</nav>
    <div className="mt-8 rounded-2xl border border-amber-300/10 bg-amber-300/[0.035] p-4"><div className="flex items-center gap-2 text-xs font-medium text-amber-200"><AlertTriangle className="h-4 w-4"/> Attention</div><p className="mt-2 text-xs leading-5 text-slate-500">Review failed NCERT ingestion jobs and suspended users from the operations queue.</p></div>
   </aside>
   <section className="min-w-0 flex-1">
    <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/8 bg-[#050912]/85 px-4 py-4 backdrop-blur-xl sm:px-7">
      <div><div className="text-xs uppercase tracking-[0.18em] text-slate-600">Control center</div><h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{active}</h1></div>
      <div className="flex items-center gap-2"><button className="hidden rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 text-sm text-slate-300 sm:flex sm:items-center sm:gap-2"><Search className="h-4 w-4"/> Search</button><UserMenu/></div>
    </header>
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-7">
      <section className="rounded-[28px] border border-white/10 bg-white/[0.035] p-5 shadow-2xl shadow-cyan-950/10 sm:p-7">
       <div className="flex flex-col justify-between gap-6 xl:flex-row xl:items-end"><div><div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/10 bg-emerald-300/5 px-3 py-1.5 text-xs text-emerald-200"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300"/> All core systems nominal</div><h2 className="mt-4 max-w-3xl text-3xl font-semibold tracking-[-0.04em] sm:text-5xl">Operate the learning platform with <span className="text-cyan-300">clarity.</span></h2><p className="mt-4 max-w-2xl text-sm leading-6 text-slate-500 sm:text-base">Users, knowledge, AI usage, ingestion and security signals in one operational surface.</p></div><button className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-slate-950 transition hover:-translate-y-0.5">View operations queue <ArrowUpRight className="h-4 w-4"/></button></div>
      </section>
      <section className="grid gap-3 py-5 sm:grid-cols-2 xl:grid-cols-4">
       <Kpi icon={<Users/>} label="Total users" value="12,480" delta="+8.4%" positive/><Kpi icon={<Sparkles/>} label="AI questions today" value="31,204" delta="+12.1%" positive/><Kpi icon={<BookOpen/>} label="NCERT books" value="184" delta="+6 this week" positive/><Kpi icon={<Activity/>} label="Active sessions" value="2,184" delta="99.2% healthy" positive/>
      </section>
      <section className="grid gap-4 xl:grid-cols-[1.4fr_.6fr]">
       <Panel title="Platform pulse" eyebrow="Last 24 hours"><div className="grid gap-3 md:grid-cols-3"><Signal title="API availability" value="99.98%" note="within target" good/><Signal title="RAG grounded answers" value="94.6%" note="verified evidence" good/><Signal title="Failed ingestion" value="7" note="needs review" danger/></div><div className="mt-5 rounded-2xl border border-white/8 bg-black/15 p-4"><div className="flex items-center justify-between text-xs text-slate-500"><span>AI questions</span><span>24h trend</span></div><div className="mt-5 flex h-28 items-end gap-2">{[36,48,44,62,58,74,68,82,79,91,85,96].map((v,i)=><div key={i} className="flex-1 rounded-t-md bg-cyan-300/55 transition hover:bg-cyan-200" style={{height:`${v}%`}}/>)}</div></div></Panel>
       <Panel title="Attention queue" eyebrow="Actionable"><Queue label="7" title="NCERT ingestion failures" tone="amber"/><Queue label="3" title="Suspended accounts" tone="rose"/><Queue label="2" title="Audit events requiring review" tone="violet"/></Panel>
      </section>
      <section className="grid gap-4 py-5 xl:grid-cols-2"><Panel title="Recent admin activity" eyebrow="Audit"><Audit action="User status changed" actor="Admin" target="customer • 4c29" time="2m ago"/><Audit action="NCERT book activated" actor="Admin" target="Class 10 Science" time="18m ago"/><Audit action="Session revoked" actor="Admin" target="staff • 8de1" time="41m ago"/><Audit action="Ingestion retry triggered" actor="Admin" target="Physics • v2" time="1h ago"/></Panel><Panel title="Knowledge base" eyebrow="NCERT"><div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><MiniMetric label="Books" value="184"/><MiniMetric label="Chapters" value="2,416"/><MiniMetric label="Chunks" value="92.4K"/><MiniMetric label="Embeddings" value="92.4K"/></div><div className="mt-4 rounded-2xl border border-cyan-300/10 bg-cyan-300/[0.035] p-4"><div className="flex items-center gap-2 text-sm font-medium text-cyan-100"><FileText className="h-4 w-4"/> Knowledge freshness</div><p className="mt-2 text-xs leading-5 text-slate-500">Current-version books are indexed and available for grounded retrieval.</p></div></Panel></section>
    </div>
   </section>
  </div>
 </main>
}
function Kpi({icon,label,value,delta,positive}:{icon:React.ReactNode;label:string;value:string;delta:string;positive?:boolean}){return <motion.div whileHover={{y:-3}} className="rounded-2xl border border-white/8 bg-white/[0.035] p-4"><div className="flex items-center justify-between"><div className="text-slate-500">{icon}</div><span className={`rounded-full px-2 py-1 text-[11px] ${positive?"bg-emerald-300/8 text-emerald-300":"bg-white/5 text-slate-400"}`}>{delta}</span></div><div className="mt-5 text-xs text-slate-500">{label}</div><div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div></motion.div>}
function Panel({title,eyebrow,children}:{title:string;eyebrow:string;children:React.ReactNode}){return <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-5 sm:p-6"><div className="mb-5"><div className="text-[10px] uppercase tracking-[0.18em] text-slate-600">{eyebrow}</div><h3 className="mt-1 text-base font-semibold">{title}</h3></div>{children}</div>}
function Signal({title,value,note,good,danger}:{title:string;value:string;note:string;good?:boolean;danger?:boolean}){return <div className="rounded-2xl border border-white/7 bg-black/10 p-4"><div className="flex items-center justify-between text-xs text-slate-500"><span>{title}</span><span className={danger?"text-amber-300":"text-emerald-300"}>●</span></div><div className="mt-3 text-xl font-semibold">{value}</div><div className="mt-1 text-xs text-slate-600">{note}</div></div>}
function Queue({label,title,tone}:{label:string;title:string;tone:"amber"|"rose"|"violet"}){const c={amber:"text-amber-200 bg-amber-300/8",rose:"text-rose-200 bg-rose-300/8",violet:"text-violet-200 bg-violet-300/8"}[tone];return <div className="flex items-center gap-3 border-b border-white/7 py-3 last:border-0"><span className={`grid h-8 w-8 place-items-center rounded-lg text-xs font-semibold ${c}`}>{label}</span><span className="flex-1 text-sm text-slate-300">{title}</span><ChevronDown className="h-4 w-4 -rotate-90 text-slate-600"/></div>}
function Audit({action,actor,target,time}:{action:string;actor:string;target:string;time:string}){return <div className="flex gap-3 border-b border-white/7 py-3 last:border-0"><div className="mt-1 h-2 w-2 rounded-full bg-cyan-300"/><div className="min-w-0 flex-1"><div className="text-sm text-slate-300">{action}</div><div className="mt-1 text-xs text-slate-600">{actor} • {target}</div></div><div className="text-xs text-slate-600">{time}</div></div>}
function MiniMetric({label,value}:{label:string;value:string}){return <div className="rounded-xl border border-white/7 bg-black/10 p-3"><div className="text-xs text-slate-600">{label}</div><div className="mt-1 font-semibold">{value}</div></div>}
