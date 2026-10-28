"use client";

import { motion } from "framer-motion";
import { Check, Crown, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { formatMoney, INTERVAL_LABEL } from "@/lib/billing/format";
import type { Plan } from "@/lib/billing/types";

type PlanCardProps = {
  plan: Plan;
  featured?: boolean;
  current?: boolean;
  /** Show the trial offer; only when the signed-in customer (or a guest) can still use it. */
  showTrial?: boolean;
  index?: number;
  cta: ReactNode;
  footnote?: ReactNode;
};

export function PlanCard({ plan, featured = false, current = false, showTrial = false, index = 0, cta, footnote }: PlanCardProps) {
  const paid = plan.amount_paise > 0;
  const trial = showTrial && paid && plan.trial_days > 0;

  return (
    <motion.article
      initial={{ opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.08 + index * 0.1, type: "spring", stiffness: 210, damping: 26 }}
      whileHover={{ y: -6 }}
      className={`relative flex h-full flex-col rounded-[28px] p-6 sm:p-7 ${
        featured
          ? "glow-border bg-gradient-to-b from-cyan-300/[0.09] via-[#0a1828] to-[#08131f] shadow-2xl shadow-cyan-900/20"
          : "border border-white/10 bg-white/[0.03]"
      }`}
    >
      {featured && (
        <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-64 -translate-x-1/2 rounded-full bg-cyan-300/15 blur-3xl" aria-hidden />
      )}
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`grid h-11 w-11 place-items-center rounded-2xl ring-1 ${featured ? "bg-cyan-300/15 text-cyan-200 ring-cyan-300/25" : "bg-white/[0.05] text-slate-300 ring-white/10"}`}>
            {featured ? <Crown className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
          </span>
          <div>
            <h3 className="text-lg font-semibold tracking-tight">{plan.name}</h3>
            <p className="text-xs text-slate-500">{plan.daily_ai_question_limit} AI questions / day</p>
          </div>
        </div>
        {current ? (
          <span className="rounded-full bg-emerald-300/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-300/20">Current plan</span>
        ) : trial ? (
          <motion.span
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.4 + index * 0.1, type: "spring" }}
            className="rounded-full bg-gradient-to-r from-cyan-300 to-indigo-300 px-2.5 py-1 text-[11px] font-semibold text-slate-950"
          >
            {plan.trial_days}-day free trial
          </motion.span>
        ) : null}
      </div>

      <p className="relative mt-5 min-h-[40px] text-sm leading-5 text-slate-400">{plan.description}</p>

      <div className="relative mt-6 flex items-end gap-1.5">
        <span className="text-5xl font-semibold tracking-[-0.05em]">{formatMoney(plan.amount_paise, plan.currency)}</span>
        <span className="pb-1.5 text-sm text-slate-500">{plan.interval ? `/ ${INTERVAL_LABEL[plan.interval] ?? plan.interval}` : "forever"}</span>
      </div>
      <p className="relative mt-1 h-5 text-xs text-slate-500">
        {trial ? `Free for ${plan.trial_days} days, then ${formatMoney(plan.amount_paise, plan.currency)} every ${plan.interval ?? "month"}` : paid ? "Billed monthly · cancel any time" : "No card needed"}
      </p>

      <div className="relative mt-6">{cta}</div>

      <ul className="relative mt-7 space-y-3 border-t border-white/[0.07] pt-6">
        {plan.features.map((feature, featureIndex) => (
          <motion.li
            key={feature}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.25 + index * 0.1 + featureIndex * 0.05 }}
            className="flex items-start gap-3 text-sm text-slate-300"
          >
            <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${featured ? "bg-cyan-300/15 text-cyan-200" : "bg-white/[0.06] text-slate-400"}`}>
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
            {feature}
          </motion.li>
        ))}
      </ul>
      {footnote && <div className="relative mt-auto pt-6 text-xs leading-5 text-slate-500">{footnote}</div>}
    </motion.article>
  );
}

export function PlanCardSkeleton() {
  return (
    <div className="rounded-[28px] border border-white/10 bg-white/[0.03] p-7">
      <div className="flex items-center gap-3">
        <div className="shimmer h-11 w-11 rounded-2xl" />
        <div className="space-y-2">
          <div className="shimmer h-4 w-20 rounded" />
          <div className="shimmer h-3 w-32 rounded" />
        </div>
      </div>
      <div className="shimmer mt-6 h-10 w-full rounded-lg" />
      <div className="shimmer mt-6 h-12 w-36 rounded-lg" />
      <div className="shimmer mt-6 h-11 w-full rounded-xl" />
      <div className="mt-7 space-y-3">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="shimmer h-4 w-4/5 rounded" />
        ))}
      </div>
    </div>
  );
}
