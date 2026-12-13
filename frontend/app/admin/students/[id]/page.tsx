"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowLeft, BadgeCheck, CalendarDays, Crown, Eye, Flame, Languages, LogIn, Mail, RefreshCw, UserX } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar } from "@/components/dashboard/primitives";
import { LearnerDashboard } from "@/components/learner/learner-dashboard";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { adminDashboardApi } from "@/lib/admin/api";
import { relativeTime } from "@/lib/admin/format";
import type { LearnerWorkspace } from "@/lib/admin/types";
import { ApiError, errorMessage } from "@/lib/api/errors";
import { formatDate } from "@/lib/billing/format";

const LANGUAGE_LABEL: Record<string, string> = { en: "English", hi: "Hindi", hinglish: "Hinglish", auto: "Auto-detect" };
const STATUS_LABEL: Record<string, string> = { active: "Active", pending_verification: "Unverified", suspended: "Suspended", inactive: "Inactive" };

export default function AdminStudentWorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<LearnerWorkspace | null>(null);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const result = await adminDashboardApi.learnerWorkspace(id);
      if (request !== latest.current) return;
      setData(result);
      setError("");
      setNotFound(false);
    } catch (err) {
      if (request !== latest.current) return;
      if (err instanceof ApiError && err.status === 404) setNotFound(true);
      else setError(errorMessage(err));
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto max-w-[1400px] px-4 pb-12 pt-6 sm:px-8 sm:pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/students"
          className="group inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm font-medium text-slate-400 transition hover:bg-white/[0.05] hover:text-white"
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" /> All students
        </Link>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-300/20 bg-accent-500/10 px-3 py-1.5 text-xs font-medium text-accent-200">
            <Eye className="h-3.5 w-3.5" /> Admin view · read-only
          </span>
          {data && (
            <Button variant="secondary" onClick={() => void load()} disabled={loading} aria-label="Refresh" className="!px-3">
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          )}
        </div>
      </div>

      {notFound && (
        <div className="app-card mx-auto mt-16 max-w-md rounded-[24px] border border-white/[0.08] bg-white/[0.03] p-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-400/10 text-rose-300">
            <UserX className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-xl font-semibold text-white">Student not found</h1>
          <p className="mt-2 text-sm text-slate-400">This account doesn&apos;t exist, or it isn&apos;t a learner account.</p>
          <Link href="/admin/students" className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-accent-300 hover:text-accent-200">
            <ArrowLeft className="h-4 w-4" /> Back to all students
          </Link>
        </div>
      )}

      {error && !data && (
        <div className="mt-6 space-y-3">
          <Alert tone="error">{error}</Alert>
          <Button variant="secondary" onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        </div>
      )}

      {!data && loading && !notFound && (
        <div className="mt-6 space-y-4" aria-busy="true">
          <div className="grid gap-5 lg:grid-cols-[1.35fr_.65fr]">
            <div className="shimmer h-[260px] rounded-[24px]" />
            <div className="shimmer h-[260px] rounded-[24px]" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((item) => <div key={item} className="shimmer h-[128px] rounded-[20px]" />)}
          </div>
        </div>
      )}

      {data && (
        <div className={`transition-opacity ${loading ? "opacity-70" : ""}`}>
          {error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}
          {/* Re-keyed per learner so the entrance animation replays when moving between students. */}
          <LearnerDashboard key={data.learner.user_id} preview={{ insights: data.insights, usage: data.usage, hero: <ProfileHero data={data} /> }} />
        </div>
      )}
    </div>
  );
}

function ProfileHero({ data }: { data: LearnerWorkspace }) {
  const { learner, insights } = data;
  const pro = learner.plan === "pro";
  const firstName = learner.name.split(" ")[0] || learner.name;

  return (
    <section className="app-elev relative h-full overflow-hidden rounded-[24px] border border-white/[0.08] bg-gradient-to-br from-accent-500/[0.14] via-white/[0.03] to-glow-300/[0.08] p-6 sm:p-7">
      <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-violet-400/20 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-24 left-10 h-56 w-56 rounded-full bg-glow-300/15 blur-3xl" />

      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
        <motion.span
          initial={{ scale: 0.7, rotate: -8, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 240, damping: 16 }}
          className={`w-fit rounded-full p-[3px] shadow-xl ${pro ? "bg-gradient-to-br from-amber-300 via-orange-400 to-fuchsia-500 shadow-amber-500/20" : "bg-gradient-to-br from-accent-300 via-violet-400 to-glow-300 shadow-indigo-500/20"}`}
        >
          <span className="block rounded-full bg-ink-900 p-[3px]">
            <Avatar name={learner.name} email={learner.email} id={learner.user_id} size={76} />
          </span>
        </motion.span>

        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Viewing workspace of</div>
          <h1 className="mt-1 truncate text-[30px] font-semibold leading-tight tracking-[-0.03em] sm:text-[38px]">
            <span className="bg-gradient-to-r from-accent-300 via-violet-300 to-glow-300 bg-clip-text text-transparent">{learner.name}</span>
          </h1>
          <a href={`mailto:${learner.email}`} className="mt-1 inline-flex max-w-full items-center gap-1.5 truncate text-sm text-slate-400 transition hover:text-accent-300">
            <Mail className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{learner.email}</span>
          </a>
        </div>
      </div>

      <div className="relative mt-6 flex flex-wrap gap-2">
        {pro ? (
          <Chip className="bg-gradient-to-r from-amber-400 to-orange-500 text-[#fff] ring-0">
            <Crown className="h-3.5 w-3.5" /> Pro plan
          </Chip>
        ) : (
          <Chip>Free plan</Chip>
        )}
        <Chip className={learner.status === "active" ? "bg-emerald-400/10 text-emerald-300 ring-emerald-300/20" : "bg-amber-400/10 text-amber-300 ring-amber-300/20"}>
          {STATUS_LABEL[learner.status] ?? learner.status}
        </Chip>
        {learner.email_verified && (
          <Chip className="bg-sky-400/10 text-sky-300 ring-sky-300/20">
            <BadgeCheck className="h-3.5 w-3.5" /> Verified
          </Chip>
        )}
        <Chip>
          <Languages className="h-3.5 w-3.5" /> {LANGUAGE_LABEL[learner.language] ?? learner.language}
        </Chip>
      </div>

      <dl className="relative mt-5 grid gap-2 sm:grid-cols-3">
        <Fact icon={<Flame className="h-4 w-4 text-amber-300" />} label="Streak" value={`${insights.streak.current} day${insights.streak.current === 1 ? "" : "s"}`} />
        <Fact icon={<CalendarDays className="h-4 w-4 text-accent-300" />} label="Joined" value={formatDate(learner.joined_at)} />
        <Fact icon={<LogIn className="h-4 w-4 text-glow-300" />} label="Last sign-in" value={learner.last_login_at ? relativeTime(learner.last_login_at) : "Never"} />
      </dl>

      <p className="relative mt-4 text-xs text-slate-500">
        Everything below is {firstName}&apos;s own dashboard. Chat titles are shown; conversations stay private.
      </p>
    </section>
  );
}

function Chip({ children, className = "bg-white/[0.05] text-slate-300 ring-white/10" }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${className}`}>{children}</span>;
}

function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-black/10 px-3.5 py-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white/[0.06]">{icon}</span>
      <div className="min-w-0">
        <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt>
        <dd className="truncate text-sm font-semibold text-white">{value}</dd>
      </div>
    </div>
  );
}
