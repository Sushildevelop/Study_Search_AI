"use client";

import { motion } from "framer-motion";
import { CreditCard, IndianRupee, MessageSquareText, Sparkles, UserPlus, Users } from "lucide-react";
import type { ReactNode } from "react";
import { formatCompact, formatMoneyCompact, formatPercent } from "@/lib/admin/format";
import type { AdminDashboard, Comparison } from "@/lib/admin/types";
import { Sparkline } from "@/components/charts/sparkline";
import { AnimatedNumber, ChangeBadge, rise } from "@/components/dashboard/primitives";

export const SERIES_COLORS = {
  revenue: "#10b981",
  questions: "#6366f1",
  signups: "#06b6d4",
  learners: "#d946ef",
  subscriptions: "#f59e0b",
} as const;

const RANGE_LABEL = { "7d": "vs previous 7 days", "30d": "vs previous 30 days", "90d": "vs previous 90 days" } as const;

/** The one number the dashboard leads with (MRR), with the range's revenue and the subscriber base. */
export function RevenueHero({ data }: { data: AdminDashboard }) {
  const { revenue, series } = data;
  const currency = revenue.currency;
  const stats: [string, ReactNode, string][] = [
    ["Paying subscribers", <AnimatedNumber key="p" value={revenue.paying} format={formatCompact} />, `${formatCompact(revenue.trialing)} in trial`],
    ["Conversion", formatPercent(revenue.conversion_rate), "of customer accounts pay"],
    ["ARPU", revenue.arpu_paise === null ? "—" : formatMoneyCompact(revenue.arpu_paise, currency), "per paying subscriber / month"],
    ["Refunds", formatMoneyCompact(revenue.refunds_paise, currency), "in this range"],
  ];

  return (
    <motion.section
      variants={rise}
      className="app-elev relative overflow-hidden rounded-[26px] border border-white/[0.08] bg-[radial-gradient(120%_140%_at_0%_0%,rgb(99_102_241/0.22),transparent_55%),radial-gradient(90%_120%_at_100%_100%,rgb(52_211_153/0.12),transparent_60%)] bg-ink-900 p-6 shadow-2xl shadow-indigo-950/30 sm:p-8"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_30%,rgb(255_255_255/0.04)_45%,transparent_60%)] bg-[length:250%_100%] [animation:gradient-pan_9s_ease-in-out_infinite] motion-reduce:[animation:none]" />
      <div className="relative grid gap-8 xl:grid-cols-[1.25fr_1fr] xl:items-end">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-200/80">
            <IndianRupee className="h-3.5 w-3.5" /> Monthly recurring revenue
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-2">
            <span className="text-[52px] font-semibold leading-none tracking-[-0.045em] text-white tabular-nums sm:text-[64px]">
              <AnimatedNumber value={revenue.mrr_paise} format={(value) => formatMoneyCompact(value, currency)} />
            </span>
            <span className="pb-2 text-sm text-slate-400">
              ARR run-rate <span className="font-medium text-slate-200">{formatMoneyCompact(revenue.mrr_paise * 12, currency)}</span>
            </span>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
            <div>
              <div className="text-xs text-slate-400">Collected in range (net of refunds)</div>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-xl font-semibold text-white tabular-nums">{formatMoneyCompact(revenue.revenue.current, currency)}</span>
                <ChangeBadge value={revenue.revenue} suffix={RANGE_LABEL[data.range]} />
              </div>
            </div>
            <Sparkline values={series.map((point) => point.revenue_paise)} color={SERIES_COLORS.revenue} width={180} height={44} />
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-2.5">
          {stats.map(([label, value, hint]) => (
            <div key={label} className="rounded-2xl border border-white/[0.07] bg-black/20 p-4 backdrop-blur-sm">
              <dt className="text-[11px] text-slate-400">{label}</dt>
              <dd className="mt-1.5 text-xl font-semibold tracking-tight text-white tabular-nums">{value}</dd>
              <dd className="mt-0.5 text-[11px] leading-4 text-slate-500">{hint}</dd>
            </div>
          ))}
        </dl>
      </div>
    </motion.section>
  );
}

type Tile = {
  label: string;
  value: number;
  comparison: Comparison;
  icon: ReactNode;
  color: string;
  trend: number[];
  hint: string;
};

export function StatTiles({ data }: { data: AdminDashboard }) {
  const { users, engagement, revenue, series } = data;
  const tiles: Tile[] = [
    {
      label: "New sign-ups",
      value: users.new.current,
      comparison: users.new,
      icon: <UserPlus className="h-4 w-4" />,
      color: SERIES_COLORS.signups,
      trend: series.map((point) => point.signups),
      hint: `${formatCompact(users.total)} accounts in total`,
    },
    {
      label: "AI questions",
      value: engagement.questions.current,
      comparison: engagement.questions,
      icon: <MessageSquareText className="h-4 w-4" />,
      color: SERIES_COLORS.questions,
      trend: series.map((point) => point.questions),
      hint: `${formatCompact(engagement.chat_sessions)} new chats`,
    },
    {
      label: "Active learners",
      value: engagement.learners.current,
      comparison: engagement.learners,
      icon: <Users className="h-4 w-4" />,
      color: SERIES_COLORS.learners,
      trend: series.map((point) => point.learners),
      hint: "asked at least one question",
    },
    {
      label: "New subscriptions",
      value: revenue.new_subscriptions.current,
      comparison: revenue.new_subscriptions,
      icon: <CreditCard className="h-4 w-4" />,
      color: SERIES_COLORS.subscriptions,
      trend: series.map((point) => point.new_subscriptions),
      hint: `${formatCompact(revenue.cancellations)} cancelled in range`,
    },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map((tile) => (
        <motion.div
          key={tile.label}
          variants={rise}
          whileHover={{ y: -3 }}
          transition={{ type: "spring", stiffness: 400, damping: 30 }}
          className="group relative overflow-hidden rounded-[20px] border border-white/[0.07] app-card bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5"
        >
          <div aria-hidden className="absolute -right-10 -top-10 h-28 w-28 rounded-full opacity-0 blur-2xl transition duration-500 group-hover:opacity-100" style={{ background: `${tile.color}22` }} />
          <div className="relative flex items-center justify-between">
            <span className="flex items-center gap-2 text-[13px] text-slate-400">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/[0.05] text-slate-300 ring-1 ring-white/[0.06]">{tile.icon}</span>
              {tile.label}
            </span>
            <ChangeBadge value={tile.comparison} />
          </div>
          <div className="relative mt-4 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[30px] font-semibold leading-none tracking-[-0.03em] text-white tabular-nums">
                <AnimatedNumber value={tile.value} format={formatCompact} />
              </div>
              <div className="mt-2 truncate text-xs text-slate-500">{tile.hint}</div>
            </div>
            <Sparkline values={tile.trend} color={tile.color} width={96} height={38} />
          </div>
        </motion.div>
      ))}
    </div>
  );
}

export function LiveBadge({ refreshing }: { refreshing: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/15 bg-emerald-300/[0.06] px-2.5 py-1 text-[11px] font-medium text-emerald-200">
      <span className="relative flex h-1.5 w-1.5">
        <span className="live-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300" />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-300" />
      </span>
      {refreshing ? "Refreshing…" : "Live"}
      <Sparkles className="h-3 w-3 opacity-70" />
    </span>
  );
}
