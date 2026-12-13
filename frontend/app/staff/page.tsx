"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertTriangle, ArrowRight, BookOpen, CheckCircle2, ClipboardCheck, Gauge, Languages, MessageSquareText, RefreshCw, ShieldCheck, Timer, Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Donut } from "@/components/charts/donut";
import { StackedBars } from "@/components/charts/stacked-bars";
import { AnimatedNumber, ChangeBadge, Empty, Panel, rise, stagger } from "@/components/dashboard/primitives";
import { PageHeader } from "@/components/layout/page-header";
import { ReviewCard } from "@/components/staff/review-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { dayLabel, formatCompact, formatPercent, relativeTime } from "@/lib/admin/format";
import { errorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/auth-context";
import { staffApi } from "@/lib/staff/api";
import type { StaffOverview, StaffRange } from "@/lib/staff/types";

// Categorical slots 1–3 of the validated dark palette (fixed order).
const SERIES = [
  { key: "grounded", label: "Grounded in NCERT", color: "#3987e5" },
  { key: "ungrounded", label: "No evidence found", color: "#d95926" },
];
const LANGUAGE_COLORS = ["#3987e5", "#d95926", "#199e70", "#c98500"];
const LANGUAGE_LABEL: Record<string, string> = { en: "English", hi: "Hindi", hinglish: "Hinglish", auto: "Auto" };

function RateChange({ current, previous }: { current: number | null; previous: number | null }) {
  if (current === null || previous === null) return null;
  const points = Math.round((current - previous) * 1000) / 10;
  const tone = points > 0 ? "bg-emerald-400/10 text-emerald-300" : points < 0 ? "bg-rose-400/10 text-rose-300" : "bg-white/[0.05] text-slate-400";
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${tone}`}>{points > 0 ? "+" : ""}{points} pts</span>;
}

function Kpi({ icon, label, value, hint, badge, href }: { icon: ReactNode; label: string; value: ReactNode; hint: string; badge?: ReactNode; href?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[13px] text-slate-400">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/[0.05] text-slate-200 ring-1 ring-white/[0.06]">{icon}</span>
          {label}
        </span>
        {badge}
      </div>
      <div className="mt-4 text-[28px] font-semibold leading-none tracking-[-0.03em] text-white tabular-nums">{value}</div>
      <div className="mt-2 text-xs text-slate-500">{hint}</div>
    </>
  );
  const className = "block rounded-[20px] border border-white/[0.07] app-card bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5 transition hover:border-white/[0.12]";
  return (
    <motion.div variants={rise} whileHover={{ y: -3 }}>
      {href ? <Link href={href} className={className}>{body}</Link> : <div className={className}>{body}</div>}
    </motion.div>
  );
}

export default function StaffOverviewPage() {
  const { user } = useAuth();
  const [range, setRange] = useState<StaffRange>("7d");
  const [data, setData] = useState<StaffOverview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const result = await staffApi.overview(range);
      if (request === latest.current) {
        setData(result);
        setError("");
      }
    } catch (err) {
      if (request === latest.current) setError(errorMessage(err));
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    void load();
  }, [load]);

  const points = useMemo(
    () =>
      (data?.series ?? []).map((day) => ({
        key: day.date,
        label: dayLabel(day.date),
        detail: dayLabel(day.date, true),
        values: { grounded: day.grounded, ungrounded: Math.max(0, day.answers - day.grounded) },
      })),
    [data],
  );
  const failedJobs = data?.ingestion.jobs.failed ?? 0;

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Staff workspace"
        title={<>Hello, <span className="bg-gradient-to-r from-accent-300 to-glow-300 bg-clip-text text-transparent">{user?.full_name.split(" ")[0] ?? "there"}</span></>}
        description={data ? `How the AI tutor is serving learners since ${dayLabel(data.range_start)} (UTC days), and what needs a human look.` : "Tutor quality, learner activity and the review queue."}
        actions={
          <>
            <div role="radiogroup" aria-label="Date range" className="flex rounded-xl border border-white/[0.08] bg-white/[0.03] p-1">
              {(["7d", "30d"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={range === value}
                  onClick={() => setRange(value)}
                  className={`relative rounded-lg px-3 py-1.5 text-xs font-medium transition ${range === value ? "text-white" : "text-slate-400 hover:text-slate-200"}`}
                >
                  {range === value && <motion.span layoutId="staff-range" className="absolute inset-0 rounded-lg bg-accent-500/30 ring-1 ring-accent-300/30" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <span className="relative">{value === "7d" ? "7 days" : "30 days"}</span>
                </button>
              ))}
            </div>
            <Button variant="secondary" onClick={() => void load()} disabled={loading} aria-label="Refresh" className="!px-3">
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </>
        }
      />

      {error && <div className="mt-6"><Alert tone="error">{error}</Alert></div>}

      {!data && loading && (
        <div className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((item) => <div key={item} className="shimmer h-[124px] rounded-[20px]" />)}
        </div>
      )}

      {data && (
        <motion.div key={data.range} variants={stagger} initial="hidden" animate="show" className={`mt-7 space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Kpi icon={<MessageSquareText className="h-4 w-4" />} label="Questions asked" value={<AnimatedNumber value={data.questions.current} format={formatCompact} />} hint="counted against learners' quotas" badge={<ChangeBadge value={data.questions} />} />
            <Kpi icon={<Users className="h-4 w-4" />} label="Active learners" value={<AnimatedNumber value={data.learners.current} format={formatCompact} />} hint={`${data.learners_at_limit_today} hit their daily limit today`} badge={<ChangeBadge value={data.learners} />} />
            <Kpi icon={<ShieldCheck className="h-4 w-4" />} label="Grounded answers" value={formatPercent(data.grounded_rate.current)} hint="answered from cited NCERT passages" badge={<RateChange {...data.grounded_rate} />} />
            <Kpi
              icon={<ClipboardCheck className="h-4 w-4" />}
              label="Open reviews"
              value={<AnimatedNumber value={data.open_reviews} format={formatCompact} />}
              hint={`${data.resolved_reviews} reviewed in this range`}
              href="/staff/queue"
              badge={data.open_reviews > 0 ? <span className="rounded-full bg-rose-400/15 px-2 py-0.5 text-[11px] font-medium text-rose-200">Needs you</span> : <CheckCircle2 className="h-4 w-4 text-emerald-300" />}
            />
            <Kpi icon={<Timer className="h-4 w-4" />} label="Avg. answer time" value={data.avg_latency_ms === null ? "—" : `${(data.avg_latency_ms / 1000).toFixed(1)}s`} hint="question to finished, cited answer" />
            <Kpi
              icon={<BookOpen className="h-4 w-4" />}
              label="Ingestion"
              value={`${data.ingestion.jobs.completed}`}
              hint={failedJobs ? `${failedJobs} failed · ${data.ingestion.jobs.processing + data.ingestion.jobs.pending} in progress` : `${data.ingestion.jobs.processing + data.ingestion.jobs.pending} in progress · none failed`}
              badge={failedJobs ? <AlertTriangle className="h-4 w-4 text-amber-300" aria-label="Failed jobs" /> : undefined}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
            <Panel eyebrow="Answer quality" title="Answers per day, by evidence">
              <StackedBars points={points} series={SERIES} />
            </Panel>
            <Panel eyebrow="Languages" title="How learners ask">
              {data.languages.length === 0 ? (
                <Empty icon={<Languages className="h-5 w-5" />} title="No answers in this range" />
              ) : (
                <Donut
                  centerLabel="answers"
                  formatValue={formatCompact}
                  segments={data.languages.slice(0, 4).map((item, index) => ({ key: item.language, label: LANGUAGE_LABEL[item.language] ?? item.language, value: item.answers, color: LANGUAGE_COLORS[index] }))}
                />
              )}
            </Panel>
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
            <Panel
              eyebrow="Review queue"
              title="Answers learners marked unhelpful"
              action={
                <Link href="/staff/queue" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-white/[0.05] hover:text-white">
                  Open queue <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {data.review_preview.length === 0 ? (
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-300/10 bg-emerald-300/[0.04] p-4">
                  <CheckCircle2 className="h-5 w-5 text-emerald-300" />
                  <div className="text-sm text-emerald-100">Queue is clear. Every unhelpful rating has been reviewed.</div>
                </div>
              ) : (
                <div className="space-y-2">
                  {data.review_preview.map((item) => <ReviewCard key={item.id} item={item} />)}
                </div>
              )}
            </Panel>

            <div className="space-y-4">
              <Panel eyebrow="Demand" title="Most-asked chapters">
                {data.topics.length === 0 ? (
                  <Empty icon={<BookOpen className="h-5 w-5" />} title="No cited answers in this range" />
                ) : (
                  <ol className="space-y-3">
                    {data.topics.map((topic, index) => {
                      const max = data.topics[0].questions || 1;
                      return (
                        <li key={`${topic.book}-${topic.chapter}`}>
                          <div className="flex items-baseline justify-between gap-3 text-sm">
                            <span className="min-w-0 truncate text-slate-200">{topic.chapter ?? topic.book} <span className="text-xs text-slate-500">· {topic.book}</span></span>
                            <span className="shrink-0 text-xs tabular-nums text-slate-400">{topic.questions}</span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sky-400/10">
                            <motion.div className="h-full rounded-full bg-[#3987e5]" initial={{ width: 0 }} animate={{ width: `${(topic.questions / max) * 100}%` }} transition={{ duration: 0.8, delay: 0.2 + index * 0.06 }} />
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </Panel>

              <Panel eyebrow="Knowledge base" title="Recent ingestion failures">
                {data.ingestion.recent_failures.length === 0 ? (
                  <div className="flex items-center gap-2 text-sm text-slate-400"><Gauge className="h-4 w-4 text-emerald-300" /> No failed ingestion jobs.</div>
                ) : (
                  <ul className="space-y-2">
                    {data.ingestion.recent_failures.map((job) => (
                      <li key={job.id} className="rounded-xl border border-amber-300/10 bg-amber-300/[0.04] p-3">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate text-slate-200">{job.book_name ?? "Unknown book"}</span>
                          <span className="shrink-0 text-[11px] text-slate-500">{relativeTime(job.updated_at)}</span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-amber-100/80">{job.error ?? "No error recorded"} · {job.attempts} attempt{job.attempts === 1 ? "" : "s"}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
