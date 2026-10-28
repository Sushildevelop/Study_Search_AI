"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, BadgeCheck, BrainCircuit, CalendarCheck, ChevronDown, CreditCard, LockKeyhole, RotateCcw, Smartphone } from "lucide-react";
import { CheckoutOverlay } from "@/components/billing/checkout-overlay";
import { PlanCard, PlanCardSkeleton } from "@/components/billing/plan-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/auth-context";
import { homeFor, loginPath, ROUTES } from "@/lib/auth/routes";
import { billingApi } from "@/lib/billing/api";
import { formatDate, formatMoney } from "@/lib/billing/format";
import { BILLING_ROUTES } from "@/lib/billing/routes";
import type { BillingStatus, Plan, PlanList } from "@/lib/billing/types";
import { useCheckout } from "@/lib/billing/use-checkout";

export function PricingView() {
  const router = useRouter();
  const { status: authStatus, user } = useAuth();
  const [plans, setPlans] = useState<PlanList | null>(null);
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [error, setError] = useState("");
  const isCustomer = user?.role === "CUSTOMER";
  const checkout = useCheckout({ onStatus: setBilling });

  const loadPlans = useCallback(async () => {
    try {
      setPlans(await billingApi.plans());
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    if (!isCustomer) {
      setBilling(null);
      return;
    }
    let cancelled = false;
    billingApi.me().then(
      (result) => !cancelled && setBilling(result),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [isCustomer]);

  const pro = plans?.items.find((plan) => plan.code === "pro");
  const free = plans?.items.find((plan) => plan.code === "free");
  // Guests haven't used a trial; for signed-in customers the server decides.
  const trialOffered = Boolean(pro && pro.trial_days > 0 && (isCustomer ? billing?.trial_eligible : !user));

  return (
    <main className="min-h-screen overflow-hidden bg-[#040b14] text-white">
      <div className="pointer-events-none fixed inset-0" aria-hidden>
        <div className="absolute left-1/2 top-[-30%] h-[720px] w-[980px] -translate-x-1/2 rounded-full bg-cyan-400/10 blur-[130px]" />
        <div className="absolute bottom-[-25%] right-[-10%] h-[520px] w-[520px] rounded-full bg-indigo-500/10 blur-[130px]" />
      </div>
      <div className="relative mx-auto max-w-6xl px-5 py-6 sm:px-8">
        <nav className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 backdrop-blur-xl">
          <Link href="/" className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-300/10 ring-1 ring-cyan-300/20">
              <BrainCircuit className="h-5 w-5 text-cyan-200" />
            </span>
            <span className="font-semibold tracking-tight">StudySearch AI</span>
          </Link>
          {authStatus === "loading" ? (
            <div className="shimmer h-9 w-28 rounded-xl" />
          ) : user ? (
            <Link href={homeFor(user)} className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-950 transition hover:-translate-y-0.5">
              Open workspace
            </Link>
          ) : (
            <div className="flex items-center gap-2">
              <Link href={ROUTES.login} className="rounded-xl px-4 py-2 text-sm font-medium text-slate-300 transition hover:text-white">
                Sign in
              </Link>
              <Link href={ROUTES.register} className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-950 transition hover:-translate-y-0.5">
                Get started
              </Link>
            </div>
          )}
        </nav>

        <section className="mx-auto max-w-3xl pb-12 pt-16 text-center sm:pt-20">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mx-auto inline-flex items-center gap-2 rounded-full border border-cyan-300/15 bg-cyan-300/5 px-3 py-1.5 text-xs font-medium text-cyan-200"
          >
            <BadgeCheck className="h-3.5 w-3.5" /> Simple pricing · cancel any time
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="mt-5 text-4xl font-semibold tracking-[-0.05em] sm:text-6xl"
          >
            Learn free every day.
            <br />
            <span className="bg-gradient-to-r from-cyan-200 via-cyan-300 to-indigo-300 bg-clip-text text-transparent">Go Pro when you&apos;re serious.</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mt-5 text-base leading-7 text-slate-400 sm:text-lg">
            Every plan gives you NCERT-grounded answers in English, Hindi and Hinglish. Pro gives you room to practise
            {pro ? ` — ${pro.daily_ai_question_limit} questions a day` : ""}.
          </motion.p>
        </section>

        <div className="mx-auto max-w-4xl space-y-3">
          {error && (
            <Alert tone="error">
              {error}{" "}
              <button type="button" className="font-semibold underline underline-offset-2" onClick={() => void loadPlans()}>
                Retry
              </button>
            </Alert>
          )}
          {plans && !plans.billing_enabled && <Alert tone="info">Pro subscriptions open soon. The Free plan is available to everyone right now.</Alert>}
          <AnimatePresence>
            {checkout.error && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <Alert tone={checkout.error.tone}>{checkout.error.message}</Alert>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <section className="mx-auto mt-6 grid max-w-4xl gap-5 md:grid-cols-2">
          {!plans && !error && (
            <>
              <PlanCardSkeleton />
              <PlanCardSkeleton />
            </>
          )}
          {free && (
            <PlanCard
              plan={free}
              index={0}
              current={isCustomer && billing?.plan.code === "free"}
              cta={<FreeCta signedIn={Boolean(user)} onPro={billing?.plan.code === "pro"} home={user ? homeFor(user) : ROUTES.register} />}
            />
          )}
          {pro && plans && (
            <PlanCard
              plan={pro}
              index={1}
              featured
              showTrial={trialOffered}
              current={isCustomer && billing?.plan.code === "pro"}
              cta={
                <ProCta
                  plan={pro}
                  billingEnabled={plans.billing_enabled}
                  authLoading={authStatus === "loading"}
                  signedIn={Boolean(user)}
                  isCustomer={isCustomer}
                  billing={billing}
                  trialOffered={trialOffered}
                  busy={checkout.busy}
                  onStart={() => void checkout.start("pro")}
                />
              }
              footnote={
                trialOffered
                  ? `You authorise a mandate today; the first ${formatMoney(pro.amount_paise, pro.currency)} charge happens after ${pro.trial_days} days. Razorpay may hold a small verification amount, which is refunded.`
                  : "Charged today, then every month on the same date."
              }
            />
          )}
        </section>

        <TrustStrip />
        {pro && pro.trial_days > 0 && <TrialTimeline plan={pro} />}
        <Faq plan={pro ?? null} />

        <footer className="border-t border-white/[0.07] py-8 text-center text-xs text-slate-600">
          Prices are in Indian Rupees. Payments are processed securely by Razorpay.
        </footer>
      </div>

      <CheckoutOverlay
        phase={checkout.phase}
        session={checkout.session}
        result={checkout.result}
        onClose={checkout.reset}
        successAction={{
          label: "Start learning",
          onClick: () => {
            checkout.reset();
            router.push(user ? homeFor(user) : "/");
          },
        }}
      />
    </main>
  );
}

function FreeCta({ signedIn, onPro, home }: { signedIn: boolean; onPro: boolean; home: string }) {
  const label = !signedIn ? "Create free account" : onPro ? "Included in Pro" : "Open workspace";
  return (
    <Link
      href={home}
      className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3 text-sm font-semibold text-slate-100 transition hover:bg-white/[0.08]"
    >
      {label}
    </Link>
  );
}

type ProCtaProps = {
  plan: Plan;
  billingEnabled: boolean;
  authLoading: boolean;
  signedIn: boolean;
  isCustomer: boolean;
  billing: BillingStatus | null;
  trialOffered: boolean;
  busy: boolean;
  onStart: () => void;
};

function ProCta({ plan, billingEnabled, authLoading, signedIn, isCustomer, billing, trialOffered, busy, onStart }: ProCtaProps) {
  const startLabel = trialOffered ? `Start ${plan.trial_days}-day free trial` : `Get Pro — ${formatMoney(plan.amount_paise, plan.currency)}/mo`;
  const primary = "group flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200";

  if (!billingEnabled) return <Button fullWidth disabled className="py-3">Coming soon</Button>;
  if (authLoading || (isCustomer && !billing)) return <div className="shimmer h-[46px] w-full rounded-xl" />;
  if (!signedIn) {
    return (
      <Link href={loginPath(BILLING_ROUTES.upgrade)} className={primary}>
        {startLabel} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
      </Link>
    );
  }
  if (!isCustomer) return <Button fullWidth disabled variant="secondary" className="py-3">Available for student accounts</Button>;
  if (billing && !billing.can_checkout) {
    return (
      <Link href={BILLING_ROUTES.billing} className={primary}>
        Manage subscription <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
      </Link>
    );
  }
  const scheduled = billing?.plan.code === "pro" && Boolean(billing.access_until);
  return (
    <div>
      <Button fullWidth onClick={onStart} loading={busy} className="group py-3">
        {billing?.subscription?.status === "created" ? "Resume checkout" : startLabel}
        {!busy && <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />}
      </Button>
      {scheduled && <p className="mt-2 text-center text-xs text-slate-500">Starts when your current Pro access ends on {formatDate(billing?.access_until)}.</p>}
    </div>
  );
}

function TrustStrip() {
  const items = [
    { icon: <LockKeyhole className="h-4 w-4" />, title: "Bank-grade security", text: "Checkout runs on Razorpay (PCI-DSS). Card details never touch our servers." },
    { icon: <Smartphone className="h-4 w-4" />, title: "UPI AutoPay & cards", text: "Pay with any UPI app, debit or credit card that supports mandates." },
    { icon: <RotateCcw className="h-4 w-4" />, title: "Cancel in two clicks", text: "Cancel from your billing page. You keep Pro for the time you paid for." },
  ];
  return (
    <section className="mx-auto mt-14 grid max-w-4xl gap-3 sm:grid-cols-3">
      {items.map((item, index) => (
        <motion.div
          key={item.title}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ delay: index * 0.08 }}
          className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5"
        >
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-300/10 text-cyan-200">{item.icon}</span>
          <div className="mt-4 text-sm font-semibold">{item.title}</div>
          <p className="mt-1.5 text-xs leading-5 text-slate-500">{item.text}</p>
        </motion.div>
      ))}
    </section>
  );
}

function TrialTimeline({ plan }: { plan: Plan }) {
  const amount = formatMoney(plan.amount_paise, plan.currency);
  const steps = [
    { icon: <CreditCard className="h-4 w-4" />, when: "Today", title: "Authorise & unlock Pro", text: "Set up a card or UPI AutoPay mandate. Pro starts immediately." },
    { icon: <CalendarCheck className="h-4 w-4" />, when: `Day ${plan.trial_days}`, title: `First charge of ${amount}`, text: "Only if you haven't cancelled. Cancel before and you pay nothing." },
    { icon: <RotateCcw className="h-4 w-4" />, when: "Every month", title: "Renews automatically", text: `${amount} a month until you cancel. No lock-in.` },
  ];
  return (
    <section className="mx-auto mt-16 max-w-4xl">
      <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">How the free trial works</h2>
      <p className="mt-2 text-center text-sm text-slate-500">One trial per student. No surprises.</p>
      <ol className="relative mt-10 grid gap-6 md:grid-cols-3 md:gap-4">
        <motion.div
          className="absolute left-[16%] right-[16%] top-5 hidden h-px origin-left bg-gradient-to-r from-cyan-300/60 via-indigo-300/40 to-cyan-300/10 md:block"
          initial={{ scaleX: 0 }}
          whileInView={{ scaleX: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          aria-hidden
        />
        {steps.map((step, index) => (
          <motion.li
            key={step.when}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{ delay: 0.15 + index * 0.15 }}
            className="relative flex gap-4 md:flex-col md:items-center md:text-center"
          >
            <span className="relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full border border-cyan-300/30 bg-[#06111f] text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,.25)]">
              {step.icon}
            </span>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-300/80">{step.when}</div>
              <div className="mt-1 font-semibold">{step.title}</div>
              <p className="mt-1 text-sm leading-6 text-slate-500">{step.text}</p>
            </div>
          </motion.li>
        ))}
      </ol>
    </section>
  );
}

function Faq({ plan }: { plan: Plan | null }) {
  const amount = plan ? formatMoney(plan.amount_paise, plan.currency) : "the monthly price";
  const trialDays = plan?.trial_days ?? 0;
  const items = [
    trialDays > 0 && {
      q: "Will I be charged during the free trial?",
      a: `No. You authorise a payment mandate at checkout, and the first ${amount} charge happens only when the ${trialDays}-day trial ends. Razorpay may take a tiny verification amount to set up the mandate; it is refunded automatically.`,
    },
    {
      q: "What happens when I cancel?",
      a: "Cancel during the trial and you're never charged — Pro stays until the trial would have ended. Cancel a paid month and it simply won't renew; you keep Pro until the end of the period you paid for.",
    },
    {
      q: "What if a renewal payment fails?",
      a: "Razorpay retries automatically over the next few days and you keep Pro for a short grace period. If every retry fails, your account moves to the Free plan — nothing is lost, and you can subscribe again any time.",
    },
    {
      q: "Can I get the free trial twice?",
      a: "The trial is available once per student account. If you've had a trial or paid before, Pro starts with the first monthly payment.",
    },
    {
      q: "Which payment methods are supported?",
      a: "Any UPI app with AutoPay, and debit or credit cards that support recurring payments. Available options are shown in the Razorpay window.",
    },
    {
      q: "Does Pro start immediately?",
      a: "Yes. Your higher daily limit applies the moment checkout completes — even mid-day.",
    },
  ].filter(Boolean) as { q: string; a: string }[];

  const [open, setOpen] = useState<number | null>(0);

  return (
    <section className="mx-auto mt-20 max-w-3xl pb-16">
      <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">Questions, answered</h2>
      <div className="mt-8 divide-y divide-white/[0.07] overflow-hidden rounded-3xl border border-white/10 bg-white/[0.025]">
        {items.map((item, index) => {
          const expanded = open === index;
          return (
            <div key={item.q}>
              <button
                type="button"
                onClick={() => setOpen(expanded ? null : index)}
                aria-expanded={expanded}
                aria-controls={`faq-${index}`}
                className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium text-slate-200 transition hover:bg-white/[0.02] sm:px-6"
              >
                {item.q}
                <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.25 }} className="shrink-0 text-slate-500">
                  <ChevronDown className="h-4 w-4" />
                </motion.span>
              </button>
              <AnimatePresence initial={false}>
                {expanded && (
                  <motion.div
                    id={`faq-${index}`}
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                    className="overflow-hidden"
                  >
                    <p className="px-5 pb-5 text-sm leading-6 text-slate-400 sm:px-6">{item.a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </section>
  );
}
