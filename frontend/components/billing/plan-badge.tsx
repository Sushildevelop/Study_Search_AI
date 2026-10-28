"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Crown, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { billingApi } from "@/lib/billing/api";
import { BILLING_ROUTES } from "@/lib/billing/routes";
import type { BillingStatus } from "@/lib/billing/types";

/** Header pill for customers: "Pro" / "Trial" when subscribed, an upgrade nudge otherwise. */
export function PlanBadge() {
  const { user } = useAuth();
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const isCustomer = user?.role === "CUSTOMER";

  useEffect(() => {
    if (!isCustomer) return;
    let cancelled = false;
    billingApi.me().then(
      (result) => !cancelled && setStatus(result),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [isCustomer]);

  if (!isCustomer || !status) return null;

  if (status.plan.code === "pro") {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
        <Link
          href={BILLING_ROUTES.billing}
          className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-300/25 bg-gradient-to-r from-cyan-300/15 to-indigo-300/10 px-3 py-2 text-xs font-semibold text-cyan-100 transition hover:border-cyan-300/40"
        >
          <Crown className="h-3.5 w-3.5" /> {status.is_trial ? "Pro trial" : "Pro"}
        </Link>
      </motion.div>
    );
  }

  if (!status.billing_enabled || !status.can_checkout) return null;
  return (
    <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
      <Link
        href={BILLING_ROUTES.pricing}
        className="group relative inline-flex items-center gap-1.5 overflow-hidden rounded-xl bg-cyan-300 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-200"
      >
        <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/50 to-transparent transition-transform duration-700 group-hover:translate-x-full" aria-hidden />
        <Sparkles className="relative h-3.5 w-3.5" />
        <span className="relative">{status.trial_eligible ? "Try Pro free" : "Upgrade"}</span>
      </Link>
    </motion.div>
  );
}
