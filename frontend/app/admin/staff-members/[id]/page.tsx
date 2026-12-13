"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, CheckCircle2, ClipboardCheck, Eye, Flame, History, Inbox, KeyRound, LogIn, Mail,
  RefreshCw, ShieldCheck, Timer, UserX, XCircle,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityHeatmap } from "@/components/charts/activity-heatmap";
import { AnimatedNumber, Avatar, ChangeBadge, Empty, Panel, rise, stagger } from "@/components/dashboard/primitives";
import { ReviewCard } from "@/components/staff/review-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { adminDashboardApi } from "@/lib/admin/api";
import { describeAction, formatCompact, relativeTime } from "@/lib/admin/format";
import type { StaffWorkspace } from "@/lib/admin/types";
import { ApiError, errorMessage } from "@/lib/api/errors";
import { formatDate } from "@/lib/billing/format";

const STATUS_LABEL: Record<string, string> = { active: "Active", pending_verification: "Unverified", suspended: "Suspended", inactive: "Inactive" };

function formatHours(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)} h`;
  return `${Math.round(hours / 24)} days`;
}

export default function AdminStaffWorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<StaffWorkspace | null>(null);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const result = await adminDashboardApi.staffWorkspace(id);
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
          href="/admin/staff-members"
          className="group inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm font-medium text-slate-400 transition hover:bg-white/[0.05] hover:text-white"
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" /> All staff
        </Link>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/20 bg-sky-400/10 px-3 py-1.5 text-xs font-medium text-sky-200">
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
          <h1 className="mt-4 text-xl font-semibold text-white">Staff member not found</h1>
          <p className="mt-2 text-sm text-slate-400">This account doesn&apos;t exist, or it isn&apos;t a staff account.</p>
          <Link href="/admin/staff-members" className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-accent-300 hover:text-accent-200">
            <ArrowLeft className="h-4 w-4" /> Back to all staff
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
            <div className="shimmer h-[280px] rounded-[24px]" />
            <div className="shimmer h-[280px] rounded-[24px]" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((item) => <div key={item} className="shimmer h-[128px] rounded-[20px]" />)}
          </div>
        </div>
      )}

      {data && (
        <div className={`transition-opacity ${loading ? "opacity-70" : ""}`}>
          {error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}
          <Workspace key={data.member.user_id} data={data} />
        </div>
      )}
    </div>
  );
}

function Workspace({ data }: { data: StaffWorkspace }) {
  const { member, stats } = data;
  const firstName = member.name.split(" ")[0] || member.name;
  const resolvedShare = stats.reviews_total ? stats.resolved_total / stats.reviews_total : 0;

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-4">
      <section className="grid gap-5 pt-6 lg:grid-cols-[1.35fr_.65fr]">
        <motion.div variants={rise} className="h-full">
          <ProfileHero data={data} />
        </motion.div>

        <motion.div variants={rise} className="app-elev flex flex-col rounded-[24px] border border-white/[0.08] bg-gradient-to-br from-sky-400/[0.12] via-white/[0.03] to-violet-400/[0.08] p-5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Review outcomes</span>
          <div className="mt-4 flex items-end gap-2">
            <span className="text-[40px] font-semibold leading-none tracking-[-0.03em] text-white tabular-nums">
              <AnimatedNumber value={stats.reviews_total} format={formatCompact} />
            </span>
            <span className="pb-1 text-sm text-slate-400">reviews all time</span>
          </div>

          <div className="mt-5 flex h-2.5 overflow-hidden rounded-full bg-white/[0.06]" role="img" aria-label={`${stats.resolved_total} resolved, ${stats.dismissed_total} dismissed`}>
            <motion.div className="h-full bg-gradient-to-r from-emerald-400 to-teal-400" initial={{ width: 0 }} animate={{ width: `${resolvedShare * 100}%` }} transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.2 }} />
            <motion.div className="h-full bg-gradient-to-r from-slate-400 to-slate-500" initial={{ width: 0 }} animate={{ width: stats.reviews_total ? `${(1 - resolvedShare) * 100}%` : 0 }} transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.3 }} />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <span className="flex items-center gap-2 text-slate-300"><CheckCircle2 className="h-4 w-4 text-emerald-300" /> {stats.resolved_total} resolved</span>
            <span className="flex items-center gap-2 text-slate-300"><XCircle className="h-4 w-4 text-slate-400" /> {stats.dismissed_total} dismissed</span>
          </div>

          <Link
            href="/staff/queue"
            className="mt-auto flex items-center justify-between rounded-xl border border-white/[0.08] bg-black/20 px-3.5 py-2.5 text-sm text-slate-200 transition hover:border-sky-300/30"
          >
            <span className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-sky-300" /> Team queue: <span className="font-semibold tabular-nums">{stats.open_queue}</span> open
            </span>
            <ArrowRight className="h-4 w-4 text-slate-500" />
          </Link>
        </motion.div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile icon={<ClipboardCheck className="h-4 w-4" />} label="This week" value={<AnimatedNumber value={stats.week.current} format={formatCompact} />} hint={`${stats.week.previous} the week before`} accent="rgb(56 189 248 / 0.28)" extra={<ChangeBadge value={stats.week} />} />
        <Tile icon={<Timer className="h-4 w-4" />} label="Avg. response" value={formatHours(stats.avg_review_hours)} hint="rating to review, last 30 days" accent="rgb(129 140 248 / 0.3)" />
        <Tile icon={<Flame className="h-4 w-4" />} label="Review streak" value={<AnimatedNumber value={stats.streak.current} format={formatCompact} />} hint={`Best: ${stats.streak.longest} day${stats.streak.longest === 1 ? "" : "s"}`} accent="rgb(251 191 36 / 0.25)" />
        <Tile icon={<History className="h-4 w-4" />} label="Last review" value={stats.last_review_at ? relativeTime(stats.last_review_at) : "—"} hint={stats.last_review_at ? formatDate(stats.last_review_at) : "No reviews yet"} accent="rgb(52 211 153 / 0.25)" small />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Panel eyebrow="Consistency" title={`${firstName}'s review activity`}>
          <ActivityHeatmap days={data.activity} unit="review" />
        </Panel>
        <Panel eyebrow="Audit log" title="Recent actions" action={
          <Link href="/admin/audit" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-white/[0.05] hover:text-white">
            Audit log <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }>
          {data.recent_actions.length === 0 ? (
            <Empty icon={<History className="h-5 w-5" />} title="No recorded actions yet" />
          ) : (
            <ol className="relative space-y-1 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-white/[0.08]">
              {data.recent_actions.map((entry) => {
                const { area, label } = describeAction(entry.action);
                return (
                  <li key={entry.id} className="relative flex items-start gap-3 rounded-xl px-1 py-2">
                    <span className="relative grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-sky-400/15 text-sky-300 ring-4 ring-ink-950">
                      <ShieldCheck className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm text-slate-100">{label}</div>
                      <div className="text-[11px] text-slate-500">
                        <span className="uppercase tracking-wider">{area}</span> · {relativeTime(entry.created_at)}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>
      </div>

      <Panel eyebrow="Their latest work" title="Recent reviews" action={
        <Link href="/staff/queue" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-white/[0.05] hover:text-white">
          Review queue <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      }>
        {data.recent_reviews.length === 0 ? (
          <Empty icon={<ClipboardCheck className="h-5 w-5" />} title={`${firstName} hasn't reviewed anything yet`} detail="Reviews appear here once they resolve or dismiss an unhelpful rating." />
        ) : (
          <div className="space-y-2">
            {data.recent_reviews.map((item) => <ReviewCard key={item.id} item={item} />)}
          </div>
        )}
      </Panel>
    </motion.div>
  );
}

function ProfileHero({ data }: { data: StaffWorkspace }) {
  const { member } = data;

  return (
    <section className="app-elev relative h-full overflow-hidden rounded-[24px] border border-white/[0.08] bg-gradient-to-br from-sky-400/[0.14] via-white/[0.03] to-violet-400/[0.08] p-6 sm:p-7">
      <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-sky-400/20 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-24 left-10 h-56 w-56 rounded-full bg-violet-400/15 blur-3xl" />

      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
        <motion.span
          initial={{ scale: 0.7, rotate: -8, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 240, damping: 16 }}
          className="w-fit rounded-full bg-gradient-to-br from-sky-300 via-accent-400 to-violet-400 p-[3px] shadow-xl shadow-sky-500/20"
        >
          <span className="block rounded-full bg-ink-900 p-[3px]">
            <Avatar name={member.name} email={member.email} id={member.user_id} size={76} />
          </span>
        </motion.span>

        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Viewing workspace of</div>
          <h1 className="mt-1 truncate text-[30px] font-semibold leading-tight tracking-[-0.03em] sm:text-[38px]">
            <span className="bg-gradient-to-r from-sky-300 via-accent-300 to-violet-300 bg-clip-text text-transparent">{member.name}</span>
          </h1>
          <a href={`mailto:${member.email}`} className="mt-1 inline-flex max-w-full items-center gap-1.5 truncate text-sm text-slate-400 transition hover:text-accent-300">
            <Mail className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{member.email}</span>
          </a>
        </div>
      </div>

      <div className="relative mt-6 flex flex-wrap gap-2">
        <Chip className="bg-gradient-to-r from-sky-500 to-indigo-500 text-[#fff] ring-0">
          <ShieldCheck className="h-3.5 w-3.5" /> Staff
        </Chip>
        <Chip className={member.status === "active" ? "bg-emerald-400/10 text-emerald-300 ring-emerald-300/20" : "bg-amber-400/10 text-amber-300 ring-amber-300/20"}>
          {STATUS_LABEL[member.status] ?? member.status}
        </Chip>
        {member.email_verified && (
          <Chip className="bg-sky-400/10 text-sky-300 ring-sky-300/20">
            <BadgeCheck className="h-3.5 w-3.5" /> Verified
          </Chip>
        )}
        {member.must_change_password && (
          <Chip className="bg-amber-400/10 text-amber-300 ring-amber-300/20">
            <KeyRound className="h-3.5 w-3.5" /> Temporary password
          </Chip>
        )}
      </div>

      <dl className="relative mt-5 grid gap-2 sm:grid-cols-3">
        <Fact icon={<ClipboardCheck className="h-4 w-4 text-sky-300" />} label="Reviews" value={formatCompact(data.stats.reviews_total)} />
        <Fact icon={<CalendarDays className="h-4 w-4 text-accent-300" />} label="Joined" value={formatDate(member.joined_at)} />
        <Fact icon={<LogIn className="h-4 w-4 text-glow-300" />} label="Last sign-in" value={member.last_login_at ? relativeTime(member.last_login_at) : "Never"} />
      </dl>
    </section>
  );
}

function Tile({ icon, label, value, hint, accent, extra, small = false }: { icon: ReactNode; label: string; value: ReactNode; hint: string; accent: string; extra?: ReactNode; small?: boolean }) {
  return (
    <motion.div variants={rise} whileHover={{ y: -3 }} className="app-card group relative overflow-hidden rounded-[20px] border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5">
      <div aria-hidden className="absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-40 blur-2xl transition duration-500 group-hover:opacity-80" style={{ background: accent }} />
      <div className="relative flex items-center justify-between">
        <span className="flex items-center gap-2 text-[13px] text-slate-400">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/[0.05] text-slate-200 ring-1 ring-white/[0.06]">{icon}</span>
          {label}
        </span>
        {extra}
      </div>
      <div className={`relative mt-4 font-semibold leading-none tracking-[-0.03em] text-white tabular-nums ${small ? "text-[22px]" : "text-[30px]"}`}>{value}</div>
      <div className="relative mt-2 text-xs text-slate-500">{hint}</div>
    </motion.div>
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
