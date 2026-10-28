"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, CalendarClock, Crown, Gauge, Hash, LockKeyhole, RefreshCw, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { CancelDialog } from "@/components/billing/cancel-dialog";
import { CheckoutOverlay } from "@/components/billing/checkout-overlay";
import { PaymentHistory } from "@/components/billing/payment-history";
import { PlanCard } from "@/components/billing/plan-card";
import { StatusPill } from "@/components/billing/status-pill";
import { UsageRing } from "@/components/billing/usage-ring";
import { AppHeader } from "@/components/layout/app-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api/errors";
import { billingApi } from "@/lib/billing/api";
import { formatDate, formatMoney, isFuture, parseDate, SUBSCRIPTION_STATUS, summarizeBilling } from "@/lib/billing/format";
import { BILLING_ROUTES } from "@/lib/billing/routes";
import type { BillingStatus, Plan } from "@/lib/billing/types";
import { usageApi } from "@/lib/usage/api";
import type { UsageStatus } from "@/lib/usage/types";
import { useCheckout } from "@/lib/billing/use-checkout";

export default function BillingPage() {
  return (
    <Suspense>
      <BillingView />
    </Suspense>
  );
}

function BillingView() {
  const router = useRouter();
  const params = useSearchParams();
  const wantsUpgrade = params.get("upgrade") === "1";

  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [usage, setUsage] = useState<UsageStatus | null>(null);
  const [proPlan, setProPlan] = useState<Plan | null>(null);
  const [loadError, setLoadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [highlightUpgrade, setHighlightUpgrade] = useState(false);
  const upgradeRef = useRef<HTMLDivElement>(null);

  const refreshUsage = useCallback(() => {
    usageApi.me().then(setUsage, () => undefined);
  }, []);

  const applyStatus = useCallback(
    (next: BillingStatus) => {
      setStatus(next);
      setLoadError("");
      refreshUsage();
    },
    [refreshUsage],
  );

  const checkout = useCheckout({ onStatus: applyStatus });

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [billing, plans] = await Promise.all([billingApi.me(), billingApi.plans()]);
      setStatus(billing);
      setProPlan(plans.items.find((plan) => plan.code === "pro") ?? null);
      setLoadError("");
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
    refreshUsage();
  }, [refreshUsage]);

  useEffect(() => {
    void load();
  }, [load]);

  // A webhook may change the plan while the tab is in the background (renewal, failed charge, cancellation).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && !checkout.busy) billingApi.me().then(setStatus, () => undefined);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [checkout.busy]);

  // Arriving from the pricing page after signing in: bring the upgrade offer into view.
  const canUpgrade = Boolean(status?.billing_enabled && status.can_checkout);
  useEffect(() => {
    if (!wantsUpgrade || !canUpgrade || !upgradeRef.current) return;
    upgradeRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightUpgrade(true);
    router.replace(BILLING_ROUTES.billing, { scroll: false });
  }, [wantsUpgrade, canUpgrade, router]);

  useEffect(() => {
    if (!highlightUpgrade) return;
    const timer = window.setTimeout(() => setHighlightUpgrade(false), 2600);
    return () => window.clearTimeout(timer);
  }, [highlightUpgrade]);

  if (!status) {
    return (
      <>
        <AppHeader subtitle="Plan & billing" />
        {loadError ? (
          <div className="py-10">
            <Alert tone="error">{loadError}</Alert>
            <Button variant="secondary" className="mt-4" onClick={() => void load()} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Try again
            </Button>
          </div>
        ) : (
          <BillingSkeleton />
        )}
      </>
    );
  }

  const summary = summarizeBilling(status);
  const sub = status.subscription;
  const hasPro = status.plan.code === "pro";
  const offerPlan = proPlan ?? (hasPro ? status.plan : null);

  return (
    <>
      <AppHeader subtitle="Plan & billing" />

      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-end justify-between gap-4 py-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Plan & billing</h1>
          <p className="mt-2 text-sm text-slate-400">Manage your subscription, track today's usage and review every payment.</p>
        </div>
        <Button variant="secondary" onClick={() => void load()} loading={refreshing} className="text-xs">
          {!refreshing && <RefreshCw className="h-3.5 w-3.5" />} Refresh
        </Button>
      </motion.div>

      <div className="space-y-3">
        <AnimatePresence>
          {!status.billing_enabled && (
            <FadeIn key="disabled">
              <Alert tone="info">Payments are temporarily unavailable. Your current plan keeps working as usual.</Alert>
            </FadeIn>
          )}
          {checkout.error && (
            <FadeIn key="checkout-error">
              <Alert tone={checkout.error.tone}>{checkout.error.message}</Alert>
            </FadeIn>
          )}
          {notice && (
            <FadeIn key="notice">
              <Alert tone="success">{notice}</Alert>
            </FadeIn>
          )}
          {loadError && (
            <FadeIn key="load-error">
              <Alert tone="error">{loadError}</Alert>
            </FadeIn>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-3 grid gap-5 pb-5 lg:grid-cols-[1.35fr_.65fr]">
        <CurrentPlanCard
          status={status}
          summary={summary}
          onUpgrade={() => {
            setNotice("");
            void checkout.start("pro");
          }}
          onCancel={() => {
            checkout.dismissError();
            setCancelOpen(true);
          }}
          checkoutBusy={checkout.busy}
        />
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="rounded-3xl border border-white/10 bg-white/[0.03] p-6"
        >
          <div className="mb-5 flex items-center gap-2 text-sm font-medium text-slate-300">
            <Gauge className="h-4 w-4 text-cyan-300" /> Today&apos;s usage
          </div>
          {usage ? <UsageRing usage={usage} /> : <div className="shimmer h-[132px] rounded-2xl" />}
          {!hasPro && offerPlan && usage && (
            <p className="mt-5 rounded-2xl border border-cyan-300/10 bg-cyan-300/[0.04] p-3 text-xs leading-5 text-cyan-100/80">
              Pro raises your limit to <span className="font-semibold text-cyan-100">{offerPlan.daily_ai_question_limit}</span> questions a day — effective the moment you subscribe.
            </p>
          )}
        </motion.section>
      </div>

      {canUpgrade && !hasPro && offerPlan && (
        <motion.div
          ref={upgradeRef}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className={`mb-5 scroll-mt-24 rounded-[30px] transition-shadow duration-700 ${highlightUpgrade ? "shadow-[0_0_0_1px_rgba(103,232,249,.35),0_0_60px_rgba(34,211,238,.15)]" : ""}`}
        >
          <UpgradeOffer plan={offerPlan} status={status} busy={checkout.busy} onStart={() => void checkout.start("pro")} />
        </motion.div>
      )}

      {sub && sub.status !== "created" && <SubscriptionDetails status={status} />}

      <div className="pb-12 pt-5">
        <PaymentHistory reloadKey={`${sub?.id ?? "none"}:${sub?.status ?? ""}:${sub?.paid_through ?? ""}`} />
        <p className="mt-5 flex items-center justify-center gap-2 text-center text-xs text-slate-600">
          <LockKeyhole className="h-3.5 w-3.5" /> Payments are processed by Razorpay. We never see or store your card or UPI details.
        </p>
      </div>

      <CancelDialog
        open={cancelOpen}
        status={status}
        onClose={() => setCancelOpen(false)}
        onCancelled={(next) => {
          applyStatus(next);
          setCancelOpen(false);
          setNotice(next.access_until && isFuture(next.access_until) ? `Subscription cancelled. You keep Pro until ${formatDate(next.access_until)}.` : "Subscription cancelled.");
        }}
      />
      <CheckoutOverlay phase={checkout.phase} session={checkout.session} result={checkout.result} onClose={checkout.reset} />
    </>
  );
}

function FadeIn({ children }: { children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
      {children}
    </motion.div>
  );
}

type CurrentPlanProps = {
  status: BillingStatus;
  summary: ReturnType<typeof summarizeBilling>;
  onUpgrade: () => void;
  onCancel: () => void;
  checkoutBusy: boolean;
};

function CurrentPlanCard({ status, summary, onUpgrade, onCancel, checkoutBusy }: CurrentPlanProps) {
  const sub = status.subscription;
  const hasPro = status.plan.code === "pro";
  const period = periodProgress(status);
  const resubscribeLabel = upgradeLabel(status);
  const charge = nextCharge(status);

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className={`relative overflow-hidden rounded-3xl p-6 sm:p-7 ${
        hasPro ? "glow-border bg-gradient-to-br from-cyan-300/[0.1] via-[#0a1828] to-indigo-400/[0.06]" : "border border-white/10 bg-white/[0.035]"
      } ${summary.attention ? "ring-1 ring-amber-300/25" : ""}`}
    >
      {hasPro && <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cyan-300/10 blur-3xl" aria-hidden />}
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <motion.span
            initial={{ rotate: -15, scale: 0.6 }}
            animate={{ rotate: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 15 }}
            className={`grid h-12 w-12 place-items-center rounded-2xl ${hasPro ? "bg-gradient-to-br from-cyan-300 to-indigo-300 text-slate-950 shadow-lg shadow-cyan-500/20" : "bg-white/[0.06] text-slate-300"}`}
          >
            {hasPro ? <Crown className="h-6 w-6" /> : <Sparkles className="h-6 w-6" />}
          </motion.span>
          <div>
            <div className="text-xs uppercase tracking-[0.16em] text-slate-500">Current plan</div>
            <div className="text-2xl font-semibold tracking-tight">{status.plan.name}</div>
          </div>
        </div>
        <StatusPill {...summary.badge} pulse={summary.attention || summary.badge.label === "Free trial"} />
      </div>

      <h2 className="relative mt-6 text-xl font-semibold tracking-tight sm:text-2xl">{summary.headline}</h2>
      <p className="relative mt-2 max-w-xl text-sm leading-6 text-slate-400">{summary.detail}</p>

      {period && (
        <div className="relative mt-6">
          <div className="flex justify-between text-xs text-slate-500">
            <span>{period.startLabel}</span>
            <span>{period.endLabel}</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-cyan-300 to-indigo-300"
              initial={{ width: 0 }}
              animate={{ width: `${period.ratio * 100}%` }}
              transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
            />
          </div>
        </div>
      )}

      <div className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Fact label="Daily AI questions" value={String(status.plan.daily_ai_question_limit)} />
        {hasPro && status.access_until && <Fact label="Pro access until" value={formatDate(status.access_until)} />}
        {charge && <Fact label="Next charge" value={charge} />}
      </div>

      {(status.can_cancel || (hasPro && status.can_checkout && status.billing_enabled)) && (
        <div className="relative mt-7 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-5">
          {status.can_checkout && status.billing_enabled && hasPro && (
            <Button onClick={onUpgrade} loading={checkoutBusy}>
              {resubscribeLabel} <ArrowRight className="h-4 w-4" />
            </Button>
          )}
          {status.can_cancel && (
            <Button variant="ghost" onClick={onCancel} disabled={checkoutBusy} className="text-slate-400 hover:text-rose-200">
              Cancel subscription
            </Button>
          )}
        </div>
      )}
      {hasPro && status.can_checkout && status.billing_enabled && status.access_until && (
        <p className="relative mt-3 text-xs text-slate-500">Subscribing again won&apos;t charge you until {formatDate(status.access_until)}, when your current access ends.</p>
      )}
      {sub?.status === "active" && sub.cancel_at_period_end && (
        <p className="relative mt-5 text-xs leading-5 text-slate-500">
          Changed your mind? Once this period ends you can subscribe again from here — you&apos;re never charged twice for the same days.
        </p>
      )}
    </motion.section>
  );
}

function UpgradeOffer({ plan, status, busy, onStart }: { plan: Plan; status: BillingStatus; busy: boolean; onStart: () => void }) {
  const trial = status.trial_eligible && plan.trial_days > 0;
  return (
    <div className="grid items-stretch gap-5 rounded-[30px] border border-white/10 bg-white/[0.02] p-3 md:grid-cols-[1fr_1fr]">
      <div className="flex flex-col justify-center p-4 sm:p-6">
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-cyan-300/15 bg-cyan-300/5 px-3 py-1 text-xs font-medium text-cyan-200">
          <Sparkles className="h-3.5 w-3.5" /> {trial ? `${plan.trial_days} days free` : "Upgrade"}
        </div>
        <h2 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
          {trial ? "Try Pro free for a week." : "Go further with Pro."}
          <span className="text-cyan-300"> Study without limits.</span>
        </h2>
        <ul className="mt-5 space-y-3 text-sm text-slate-400">
          <Step n={1} title="Authorise once" text="Approve a card or UPI AutoPay mandate on Razorpay's secure page." />
          {trial ? (
            <Step n={2} title={`Learn free for ${plan.trial_days} days`} text={`Pro unlocks instantly. Cancel before the trial ends and pay nothing.`} />
          ) : (
            <Step n={2} title="Pro unlocks instantly" text="Your daily limit rises the moment the payment is confirmed." />
          )}
          <Step n={3} title={`${formatMoney(plan.amount_paise, plan.currency)} a month after that`} text="Renews automatically. Cancel in two clicks, any time." />
        </ul>
      </div>
      <PlanCard
        plan={plan}
        featured
        showTrial={trial}
        cta={
          <Button fullWidth onClick={onStart} loading={busy} className="py-3">
            {upgradeLabel(status)} <ArrowRight className="h-4 w-4" />
          </Button>
        }
      />
    </div>
  );
}

function Step({ n, title, text }: { n: number; title: string; text: string }) {
  return (
    <li className="flex gap-3">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-cyan-300/10 text-xs font-semibold text-cyan-200">{n}</span>
      <div>
        <div className="font-medium text-slate-200">{title}</div>
        <div className="mt-0.5 text-xs leading-5 text-slate-500">{text}</div>
      </div>
    </li>
  );
}

function SubscriptionDetails({ status }: { status: BillingStatus }) {
  const sub = status.subscription;
  if (!sub) return null;
  const rows: { icon: React.ReactNode; label: string; value: React.ReactNode }[] = [
    { icon: <ShieldCheck className="h-4 w-4" />, label: "Status", value: <StatusPill {...SUBSCRIPTION_STATUS[sub.status]} /> },
    { icon: <Wallet className="h-4 w-4" />, label: "Price", value: `${formatMoney(sub.amount_paise, sub.currency)} / month` },
    { icon: <CalendarClock className="h-4 w-4" />, label: "Subscribed on", value: formatDate(sub.created_at) },
  ];
  if (sub.is_trial && sub.trial_end) rows.push({ icon: <Sparkles className="h-4 w-4" />, label: "Trial ends", value: formatDate(sub.trial_end) });
  if (sub.current_period_start && sub.current_period_end) {
    rows.push({ icon: <CalendarClock className="h-4 w-4" />, label: "Current period", value: `${formatDate(sub.current_period_start)} – ${formatDate(sub.current_period_end)}` });
  }
  if (sub.paid_through) rows.push({ icon: <CalendarClock className="h-4 w-4" />, label: "Paid through", value: formatDate(sub.paid_through) });
  if (sub.cancelled_at) rows.push({ icon: <CalendarClock className="h-4 w-4" />, label: "Cancelled on", value: formatDate(sub.cancelled_at) });
  rows.push({ icon: <Hash className="h-4 w-4" />, label: "Subscription ID", value: <span className="font-mono text-xs">{sub.provider_subscription_id}</span> });

  return (
    <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
      <h2 className="font-semibold">Subscription details</h2>
      <dl className="mt-4 grid gap-x-8 gap-y-1 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3 border-b border-white/[0.05] py-3 text-sm last:border-0 sm:[&:nth-last-child(2)]:border-0">
            <dt className="flex items-center gap-2 text-slate-500">
              {row.icon} {row.label}
            </dt>
            <dd className="text-right text-slate-200">{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-slate-600">Questions about a charge? Quote your subscription ID when you contact us.</p>
    </motion.section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-black/15 px-4 py-3">
      <div className="text-[11px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-1 text-sm font-semibold text-slate-100">{value}</div>
    </div>
  );
}

function upgradeLabel(status: BillingStatus): string {
  const sub = status.subscription;
  if (sub?.status === "created") return "Resume checkout";
  if (status.plan.code === "pro" || sub) return "Subscribe again";
  return status.trial_eligible ? "Start free trial" : "Upgrade to Pro";
}

function nextCharge(status: BillingStatus): string | null {
  const sub = status.subscription;
  if (!sub) return null;
  const amount = formatMoney(sub.amount_paise, sub.currency);
  if (sub.status === "authenticated" && sub.is_trial && sub.trial_end) return `${amount} on ${formatDate(sub.trial_end)}`;
  if (sub.status === "authenticated" && sub.starts_at) return `${amount} on ${formatDate(sub.starts_at)}`;
  if (sub.status === "active" && !sub.cancel_at_period_end && sub.current_period_end) return `${amount} on ${formatDate(sub.current_period_end)}`;
  if (sub.status === "pending") return "Retrying now";
  return null;
}

function periodProgress(status: BillingStatus): { ratio: number; startLabel: string; endLabel: string } | null {
  const sub = status.subscription;
  if (!sub) return null;
  let start: string | null = null;
  let end: string | null = null;
  let endLabel = "";
  if (sub.status === "authenticated" && sub.is_trial) {
    start = sub.created_at;
    end = sub.trial_end;
    endLabel = `Trial ends ${formatDate(end)}`;
  } else if ((sub.status === "active" || sub.status === "pending") && sub.current_period_start && sub.current_period_end) {
    start = sub.current_period_start;
    end = sub.current_period_end;
    endLabel = `${sub.cancel_at_period_end ? "Ends" : "Renews"} ${formatDate(end)}`;
  }
  const startDate = parseDate(start);
  const endDate = parseDate(end);
  if (!startDate || !endDate || endDate <= startDate) return null;
  const ratio = Math.min(1, Math.max(0, (Date.now() - startDate.getTime()) / (endDate.getTime() - startDate.getTime())));
  return { ratio, startLabel: `Started ${formatDate(start)}`, endLabel };
}

function BillingSkeleton() {
  return (
    <div className="py-8">
      <div className="shimmer h-9 w-56 rounded-lg" />
      <div className="shimmer mt-3 h-4 w-80 max-w-full rounded" />
      <div className="mt-8 grid gap-5 lg:grid-cols-[1.35fr_.65fr]">
        <div className="shimmer h-72 rounded-3xl" />
        <div className="shimmer h-72 rounded-3xl" />
      </div>
      <div className="shimmer mt-5 h-48 rounded-3xl" />
    </div>
  );
}
