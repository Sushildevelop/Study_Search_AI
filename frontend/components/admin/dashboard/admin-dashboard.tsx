"use client";

import { motion } from "framer-motion";
import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { dayLabel, relativeTime } from "@/lib/admin/format";
import type { DashboardRange } from "@/lib/admin/types";
import { useDashboard } from "@/lib/admin/use-dashboard";
import { useAuth } from "@/lib/auth/auth-context";
import { GrowthPanel, SubscriptionMix } from "./growth";
import { LiveBadge, RevenueHero, StatTiles } from "./headline";
import { AttentionQueue, RecentActivity, RecentPayments, RecentSubscriptions, TopLearners } from "./lists";
import { AnswerQuality, KnowledgeBase, SystemHealth } from "./operations";
import { stagger } from "@/components/dashboard/primitives";

const RANGES: { value: DashboardRange; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function RangePicker({ value, onChange }: { value: DashboardRange; onChange: (value: DashboardRange) => void }) {
  return (
    <div role="radiogroup" aria-label="Date range" className="flex rounded-xl border border-white/[0.08] bg-white/[0.03] p-1">
      {RANGES.map((range) => (
        <button
          key={range.value}
          type="button"
          role="radio"
          aria-checked={value === range.value}
          onClick={() => onChange(range.value)}
          className={`relative rounded-lg px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50 ${value === range.value ? "text-white" : "text-slate-400 hover:text-slate-200"}`}
        >
          {value === range.value && <motion.span layoutId="dashboard-range" className="absolute inset-0 rounded-lg bg-gradient-to-b from-accent-500/40 to-accent-500/20 ring-1 ring-accent-300/30" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          <span className="relative">{range.label}</span>
        </button>
      ))}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mt-7 space-y-4" aria-busy="true" aria-label="Loading dashboard">
      <div className="shimmer h-[260px] rounded-[26px]" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => <div key={item} className="shimmer h-[132px] rounded-[20px]" />)}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
        <div className="shimmer h-[360px] rounded-[22px]" />
        <div className="shimmer h-[360px] rounded-[22px]" />
      </div>
    </div>
  );
}

/** Re-renders every 30s so "Updated 2m ago" stays truthful between refreshes. */
function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function AdminDashboardView() {
  const { user } = useAuth();
  const [range, setRange] = useState<DashboardRange>("30d");
  const { data, error, loading, refreshing, refresh } = useDashboard(range);
  const now = useNow();
  const firstName = user?.full_name.split(" ")[0] ?? "there";

  return (
    <div className="mx-auto max-w-[1480px] px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Control center"
        title={
          <>
            {greeting(new Date(now).getHours())}, <span className="bg-gradient-to-r from-accent-300 via-indigo-200 to-glow-300 bg-clip-text text-transparent">{firstName}</span>
          </>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <LiveBadge refreshing={refreshing} />
            {data ? (
              <span>
                {dayLabel(data.range_start)} – today (UTC) · updated {relativeTime(data.generated_at, now)}
              </span>
            ) : (
              <span>Revenue, learners and platform health at a glance.</span>
            )}
          </span>
        }
        actions={
          <>
            <RangePicker value={range} onChange={setRange} />
            <Button variant="secondary" onClick={() => void refresh()} disabled={refreshing || loading} aria-label="Refresh dashboard" className="!px-3">
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            </Button>
          </>
        }
      />

      {error && (
        <div className="mt-6">
          <Alert tone="error">
            {error}{" "}
            <button type="button" onClick={() => void refresh()} className="font-semibold underline underline-offset-2">
              Try again
            </button>
          </Alert>
        </div>
      )}

      {!data && loading && <Skeleton />}

      {data && (
        <motion.div
          key={data.range}
          variants={stagger}
          initial="hidden"
          animate="show"
          className={`mt-7 space-y-4 transition-opacity duration-300 ${loading ? "opacity-50" : ""}`}
        >
          <RevenueHero data={data} />
          <StatTiles data={data} />
          <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
            <GrowthPanel data={data} />
            <SubscriptionMix data={data} />
          </div>
          <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
            <RecentSubscriptions data={data} />
            <RecentPayments data={data} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            <TopLearners data={data} />
            <AnswerQuality data={data} />
            <KnowledgeBase data={data} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            <AttentionQueue data={data} />
            <RecentActivity data={data} />
            <SystemHealth data={data} />
          </div>
        </motion.div>
      )}
    </div>
  );
}
