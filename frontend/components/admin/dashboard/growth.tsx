"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, PieChart } from "lucide-react";
import { useMemo, useState } from "react";
import { dayLabel, formatCompact, formatCount, formatMoneyCompact } from "@/lib/admin/format";
import type { AdminDashboard, DailyPoint } from "@/lib/admin/types";
import { formatMoney } from "@/lib/billing/format";
import { Donut, type DonutSegment } from "@/components/charts/donut";
import { TrendChart } from "@/components/charts/trend-chart";
import { SERIES_COLORS } from "./headline";
import { Empty, Panel } from "@/components/dashboard/primitives";

type Metric = "revenue" | "questions" | "signups" | "learners";

const METRICS: Record<Metric, { label: string; kind: "area" | "bar"; pick: (point: DailyPoint) => number; money?: boolean; summary: string }> = {
  revenue: { label: "Revenue", kind: "area", pick: (point) => point.revenue_paise, money: true, summary: "collected" },
  questions: { label: "AI questions", kind: "bar", pick: (point) => point.questions, summary: "questions asked" },
  signups: { label: "Sign-ups", kind: "bar", pick: (point) => point.signups, summary: "new accounts" },
  learners: { label: "Active learners", kind: "area", pick: (point) => point.learners, summary: "peak learners in a day" },
};

export function GrowthPanel({ data }: { data: AdminDashboard }) {
  const [metric, setMetric] = useState<Metric>("revenue");
  const config = METRICS[metric];
  const currency = data.revenue.currency;
  const points = useMemo(
    () =>
      data.series.map((point) => ({
        key: point.date,
        label: dayLabel(point.date),
        detail: dayLabel(point.date, true),
        value: config.pick(point),
      })),
    [data.series, config],
  );
  const values = points.map((point) => point.value);
  const headline = metric === "learners" ? Math.max(0, ...values) : values.reduce((sum, value) => sum + value, 0);
  const format = (value: number) => (config.money ? formatMoney(value, currency) : formatCount(value));

  return (
    <Panel
      eyebrow="Growth"
      title={
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-2xl font-semibold tracking-tight tabular-nums">{config.money ? formatMoneyCompact(headline, currency) : formatCompact(headline)}</span>
          <span className="text-sm font-normal text-slate-400">{config.summary}</span>
        </span>
      }
      action={
        <div role="tablist" aria-label="Metric" className="flex flex-wrap rounded-xl border border-white/[0.07] bg-black/20 p-1">
          {(Object.keys(METRICS) as Metric[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={metric === key}
              onClick={() => setMetric(key)}
              className={`relative rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${metric === key ? "text-white" : "text-slate-500 hover:text-slate-300"}`}
            >
              {metric === key && <motion.span layoutId="growth-metric" className="absolute inset-0 rounded-lg bg-white/[0.08] ring-1 ring-white/10" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
              <span className="relative flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: SERIES_COLORS[key] }} aria-hidden />
                {METRICS[key].label}
              </span>
            </button>
          ))}
        </div>
      }
    >
      <TrendChart
        key={metric}
        points={points}
        kind={config.kind}
        color={SERIES_COLORS[metric]}
        name={config.label}
        formatValue={format}
        formatTick={(value) => (config.money ? formatMoneyCompact(value, currency) : formatCompact(value))}
      />
    </Panel>
  );
}

// Categorical slots 1–4 of the validated dark palette, in fixed order.
const MIX_COLORS = ["#3987e5", "#d95926", "#199e70", "#c98500"] as const;

export function SubscriptionMix({ data }: { data: AdminDashboard }) {
  const { revenue } = data;
  const segments: DonutSegment[] = [
    { key: "paying", label: "Paying (renewing)", value: revenue.paying - revenue.cancelling, color: MIX_COLORS[0] },
    { key: "trialing", label: "Trial or scheduled", value: revenue.trialing, color: MIX_COLORS[1] },
    { key: "cancelling", label: "Cancels at period end", value: revenue.cancelling, color: MIX_COLORS[2] },
    { key: "at_risk", label: "Renewal failing", value: revenue.at_risk, color: MIX_COLORS[3] },
  ];
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);

  return (
    <Panel
      eyebrow="Subscriptions"
      title="Subscriber mix"
      action={
        <Link href="/admin/billing" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-white/[0.05] hover:text-white">
          Manage <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      {total === 0 ? (
        <Empty icon={<PieChart className="h-5 w-5" />} title="No open subscriptions yet" detail="Paying, trial and at-risk subscribers will appear here." />
      ) : (
        <Donut segments={segments} centerLabel="open subscriptions" formatValue={formatCompact} />
      )}
      <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-4 text-center">
        {[
          ["New", revenue.new_subscriptions.current],
          ["Cancelled", revenue.cancellations],
          ["At risk", revenue.at_risk],
        ].map(([label, value]) => (
          <div key={label}>
            <div className="text-lg font-semibold text-white tabular-nums">{formatCompact(value as number)}</div>
            <div className="text-[11px] text-slate-500">{label}</div>
          </div>
        ))}
      </div>
    </Panel>
  );
}
