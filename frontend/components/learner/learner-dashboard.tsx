"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight, ArrowUpRight, BookOpen, Clapperboard, Flame, Languages, MessageSquare, MessageSquareText, ScanSearch, ShieldCheck, Sparkles, Target,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { UsageRing } from "@/components/billing/usage-ring";
import { ActivityHeatmap } from "@/components/charts/activity-heatmap";
import { TrendChart } from "@/components/charts/trend-chart";
import { AnimatedNumber, ChangeBadge, Empty, Panel, rise, stagger } from "@/components/dashboard/primitives";
import { Alert } from "@/components/ui/alert";
import { dayLabel, formatCompact, formatPercent, relativeTime } from "@/lib/admin/format";
import { errorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/auth-context";
import { usageApi } from "@/lib/usage/api";
import type { LearningInsights, UsageStatus } from "@/lib/usage/types";

const SUGGESTIONS = ["Explain photosynthesis", "Solve a quadratic equation", "What is Newton's second law?", "Causes of the French Revolution"];
const LANGUAGE_LABEL: Record<string, string> = { en: "English", hi: "Hindi", hinglish: "Hinglish", auto: "Auto" };

function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function streakLine(streak: LearningInsights["streak"]): string {
  if (streak.current === 0) return streak.longest > 0 ? `Your best run is ${streak.longest} days. Start a new streak today.` : "Ask your first question to start a learning streak.";
  if (!streak.active_today) return `${streak.current}-day streak. Ask one question today to keep it alive.`;
  return streak.current >= streak.longest && streak.current > 1 ? `${streak.current}-day streak — your best yet.` : `${streak.current}-day streak. Keep going!`;
}

function Composer() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("auto");
  // Hands the question to the AI tutor, which sends it once and opens the new conversation.
  const ask = (event?: FormEvent) => {
    event?.preventDefault();
    const question = query.trim();
    if (question) router.push(`/chat?q=${encodeURIComponent(question)}&lang=${language}`);
  };
  return (
    <div className="app-card rounded-[24px] border border-white/10 bg-white/[0.04] p-2 shadow-2xl shadow-indigo-950/30 backdrop-blur-xl">
      <form onSubmit={ask} className="rounded-[18px] border border-white/[0.07] bg-ink-900/90 p-3 sm:p-4">
        <textarea
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              ask();
            }
          }}
          aria-label="Your question"
          rows={2}
          placeholder="Ask anything from your NCERT books…"
          className="min-h-16 w-full resize-none bg-transparent px-1 text-[15px] leading-7 text-white outline-none placeholder:text-slate-500"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <Languages className="h-3.5 w-3.5" />
            <span className="sr-only">Answer language</span>
            <select value={language} onChange={(event) => setLanguage(event.target.value)} className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-slate-200 outline-none">
              <option value="auto">Auto</option>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="hinglish">Hinglish</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={!query.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-accent-400 to-glow-300 px-4 py-2 text-sm font-semibold text-ink-950 shadow-lg shadow-indigo-900/40 transition hover:brightness-110 disabled:opacity-40"
          >
            Ask tutor <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>
      </form>
      <div className="flex flex-wrap gap-1.5 px-2 pb-1 pt-2.5">
        {SUGGESTIONS.map((item) => (
          <button key={item} type="button" onClick={() => setQuery(item)} className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs text-slate-400 transition hover:border-accent-300/30 hover:text-accent-200">
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}

function Tile({ icon, label, value, hint, accent, extra }: { icon: ReactNode; label: string; value: ReactNode; hint: string; accent: string; extra?: ReactNode }) {
  return (
    <motion.div variants={rise} whileHover={{ y: -3 }} className="group relative overflow-hidden rounded-[20px] border border-white/[0.07] app-card bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5">
      <div aria-hidden className="absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-40 blur-2xl transition duration-500 group-hover:opacity-80" style={{ background: accent }} />
      <div className="relative flex items-center justify-between">
        <span className="flex items-center gap-2 text-[13px] text-slate-400">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/[0.05] text-slate-200 ring-1 ring-white/[0.06]">{icon}</span>
          {label}
        </span>
        {extra}
      </div>
      <div className="relative mt-4 text-[30px] font-semibold leading-none tracking-[-0.03em] text-white tabular-nums">{value}</div>
      <div className="relative mt-2 text-xs text-slate-500">{hint}</div>
    </motion.div>
  );
}

function StreakFlame({ lit }: { lit: boolean }) {
  const reduce = useReducedMotion();
  return (
    <motion.span
      className={lit ? "text-amber-300" : "text-slate-500"}
      animate={lit && !reduce ? { scale: [1, 1.15, 0.95, 1.08, 1], rotate: [0, -6, 4, -2, 0] } : {}}
      transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
    >
      <Flame className={`h-4 w-4 ${lit ? "fill-amber-400/60" : ""}`} />
    </motion.span>
  );
}

/**
 * Read-only data for an admin viewing a learner's workspace. `hero` replaces the greeting and the ask box (an admin
 * must not ask questions as the learner), and links into the learner's own chats are shown as plain rows.
 */
export type LearnerDashboardPreview = { insights: LearningInsights; usage: UsageStatus; hero: ReactNode };

export function LearnerDashboard({ preview }: { preview?: LearnerDashboardPreview } = {}) {
  const { user } = useAuth();
  const [ownInsights, setInsights] = useState<LearningInsights | null>(null);
  const [ownUsage, setUsage] = useState<UsageStatus | null>(null);
  const [error, setError] = useState("");
  const readOnly = Boolean(preview);
  const insights = preview ? preview.insights : ownInsights;
  const usage = preview ? preview.usage : ownUsage;
  // A previewed learner is always a customer, whoever is looking.
  const isCustomer = readOnly || user?.role === "CUSTOMER";

  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    usageApi.insights().then(
      (result) => !cancelled && setInsights(result),
      (err) => !cancelled && setError(errorMessage(err)),
    );
    // Quota lives in Redis; a hiccup there should not blank the rest of the dashboard.
    usageApi.me().then((result) => !cancelled && setUsage(result), () => undefined);
    return () => {
      cancelled = true;
    };
  }, [preview]);

  const lastTwoWeeks = useMemo(
    () => (insights?.activity.slice(-14) ?? []).map((day) => ({ key: day.date, label: dayLabel(day.date), detail: dayLabel(day.date, true), value: day.questions })),
    [insights],
  );
  const firstName = user?.full_name.split(" ")[0] ?? "there";
  const maxTopic = Math.max(1, ...(insights?.topics.map((topic) => topic.questions) ?? [1]));

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-4">
      <section className="grid gap-5 pb-2 pt-6 lg:grid-cols-[1.35fr_.65fr] lg:items-end">
        {preview ? (
          <motion.div variants={rise} className="h-full">{preview.hero}</motion.div>
        ) : (
        <motion.div variants={rise}>
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
          </div>
          <h1 className="mt-2 text-[34px] font-semibold leading-[1.1] tracking-[-0.035em] sm:text-5xl">
            {greeting(new Date().getHours())},{" "}
            <span className="bg-gradient-to-r from-accent-300 via-indigo-200 to-glow-300 bg-clip-text text-transparent">{firstName}</span>.
          </h1>
          <p className="mt-3 flex items-center gap-2 text-sm text-slate-400">
            {insights ? <><StreakFlame lit={insights.streak.current > 0} /> {streakLine(insights.streak)}</> : "Your NCERT tutor, with the source behind every answer."}
          </p>
          <div className="mt-6">
            <Composer />
          </div>
        </motion.div>
        )}

        <motion.div variants={rise} className="app-elev rounded-[24px] border border-white/[0.08] bg-gradient-to-br from-accent-500/[0.12] via-white/[0.03] to-glow-300/[0.06] p-5">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Today</span>
            {isCustomer && !readOnly && (
              <Link href="/billing" className="text-xs text-accent-300 transition hover:text-accent-200">Plan & limits</Link>
            )}
          </div>
          {usage && usage.limit > 0 ? (
            <UsageRing usage={usage} />
          ) : (
            <p className="text-sm leading-6 text-slate-400">{isCustomer ? "Loading today's questions…" : "Staff accounts have no daily question limit."}</p>
          )}
          {readOnly ? (
            <p className="mt-5 flex items-start gap-2 rounded-xl border border-white/[0.08] bg-black/20 px-3.5 py-2.5 text-xs leading-5 text-slate-400">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-300" />
              Read-only view. Questions and checks here would count as yours, not the learner&apos;s.
            </p>
          ) : (
          <>
          <Link href="/chat" className="mt-5 flex items-center justify-between rounded-xl border border-white/[0.08] bg-black/20 px-3.5 py-2.5 text-sm text-slate-200 transition hover:border-accent-300/30">
            <span className="flex items-center gap-2"><MessageSquareText className="h-4 w-4 text-accent-300" /> Open the AI tutor</span>
            <ArrowRight className="h-4 w-4 text-slate-500" />
          </Link>
          <Link href="/check" className="group mt-2 flex items-center justify-between rounded-xl border border-glow-300/15 bg-gradient-to-r from-glow-300/[0.08] to-accent-500/[0.08] px-3.5 py-2.5 text-sm text-slate-100 transition hover:border-glow-300/35">
            <span className="flex items-center gap-2"><ScanSearch className="h-4 w-4 text-glow-300" /> Check my written answer</span>
            <span className="rounded-full bg-glow-300/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-100">New</span>
          </Link>
          </>
          )}
        </motion.div>
      </section>

      {error && <Alert tone="error">{error}</Alert>}

      {!insights && !error && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
          {[0, 1, 2, 3].map((item) => <div key={item} className="shimmer h-[128px] rounded-[20px]" />)}
        </div>
      )}

      {insights && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
              icon={<Flame className="h-4 w-4" />}
              label="Day streak"
              value={<AnimatedNumber value={insights.streak.current} format={formatCompact} />}
              hint={`Best: ${insights.streak.longest} day${insights.streak.longest === 1 ? "" : "s"}`}
              accent="rgb(251 191 36 / 0.25)"
            />
            <Tile
              icon={<Target className="h-4 w-4" />}
              label="This week"
              value={<AnimatedNumber value={insights.week.current} format={formatCompact} />}
              hint={`${formatCompact(insights.questions_total)} questions all time`}
              accent="rgb(129 140 248 / 0.3)"
              extra={<ChangeBadge value={insights.week} />}
            />
            <Tile
              icon={<Clapperboard className="h-4 w-4" />}
              label="Animations made"
              value={<AnimatedNumber value={insights.explainers_total} format={formatCompact} />}
              hint="Tap “Explain with animation” on any answer"
              accent="rgb(232 121 249 / 0.25)"
            />
            <Tile
              icon={<ShieldCheck className="h-4 w-4" />}
              label="Answers from NCERT"
              value={formatPercent(insights.grounded_rate, 0)}
              hint="grounded in your textbooks (30 days)"
              accent="rgb(52 211 153 / 0.25)"
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
            <Panel eyebrow="Consistency" title="Your learning activity">
              <ActivityHeatmap days={insights.activity} />
            </Panel>
            <Panel eyebrow="Last 14 days" title="Questions per day">
              <TrendChart points={lastTwoWeeks} kind="bar" color="#6366f1" name="Questions" formatValue={formatCompact} formatTick={formatCompact} height={210} />
            </Panel>
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
            <Panel eyebrow="Last 90 days" title="Chapters you explored">
              {insights.topics.length === 0 ? (
                <Empty icon={<BookOpen className="h-5 w-5" />} title="Your learning map starts here" detail="Chapters behind your answers will appear here as you ask questions." />
              ) : (
                <ol className="space-y-3.5">
                  {insights.topics.map((topic, index) => (
                    <li key={`${topic.book}-${topic.chapter}`} className="group">
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-100">{topic.chapter ?? topic.book}</span>
                          <span className="block truncate text-[11px] text-slate-500">{topic.book}</span>
                        </div>
                        {!readOnly && (
                          <Link
                            href={`/chat?q=${encodeURIComponent(`Give me a quick revision of ${topic.chapter ?? topic.book}`)}`}
                            className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-medium text-accent-300 opacity-100 transition hover:bg-accent-500/10 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                          >
                            Revise <ArrowRight className="inline h-3 w-3" />
                          </Link>
                        )}
                        <span className="shrink-0 text-xs tabular-nums text-slate-400">{topic.questions}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-indigo-400/10">
                        <motion.div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-glow-300"
                          initial={{ width: 0 }}
                          animate={{ width: `${(topic.questions / maxTopic) * 100}%` }}
                          transition={{ duration: 0.9, delay: 0.2 + index * 0.08, ease: [0.16, 1, 0.3, 1] }}
                        />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {insights.languages.length > 0 && (
                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4 text-xs text-slate-500">
                  <Languages className="h-3.5 w-3.5" /> You learn in
                  {insights.languages.map((item) => (
                    <span key={item.language} className="rounded-full bg-white/[0.05] px-2.5 py-1 text-slate-300">
                      {LANGUAGE_LABEL[item.language] ?? item.language} <span className="tabular-nums text-slate-500">· {item.answers}</span>
                    </span>
                  ))}
                </div>
              )}
            </Panel>

            <Panel
              eyebrow="Pick up where you left off"
              title="Recent chats"
              action={
                readOnly ? undefined : (
                  <Link href="/chat" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-white/[0.05] hover:text-white">
                    All chats <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )
              }
            >
              {insights.recent_sessions.length === 0 ? (
                <Empty icon={<MessageSquare className="h-5 w-5" />} title="No conversations yet" detail="Ask a question above to start your first one." />
              ) : (
                <ul className="-my-1">
                  {insights.recent_sessions.map((session) => {
                    const row = (
                      <>
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-500/15 text-accent-300">
                          <MessageSquareText className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-slate-100">{session.title}</span>
                          <span className="block text-[11px] text-slate-500">{relativeTime(session.last_message_at)}</span>
                        </span>
                      </>
                    );
                    return (
                      <li key={session.id}>
                        {readOnly ? (
                          // The chat belongs to the learner; an admin sees its title, not its messages.
                          <div className="flex items-center gap-3 rounded-xl px-2 py-2.5">{row}</div>
                        ) : (
                          <Link href={`/chat?c=${encodeURIComponent(session.id)}`} className="group flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-white/[0.04]">
                            {row}
                            <ArrowRight className="h-4 w-4 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-slate-300" />
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {!readOnly && (
              <div className="mt-4 flex items-start gap-3 rounded-2xl border border-fuchsia-300/15 bg-gradient-to-r from-fuchsia-400/[0.08] to-accent-500/[0.06] p-3.5">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-fuchsia-300" />
                <p className="text-xs leading-5 text-slate-300">
                  <span className="font-semibold text-white">New: animated explanations.</span> Under any answer with NCERT sources, tap{" "}
                  <span className="text-fuchsia-200">Explain with animation</span> for a narrated, scene-by-scene walkthrough with a quick quiz.
                </p>
              </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </motion.div>
  );
}
