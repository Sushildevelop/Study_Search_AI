"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Check, Crown, Loader2, LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { formatDate, formatMoney } from "@/lib/billing/format";
import type { BillingStatus, CheckoutSession } from "@/lib/billing/types";
import type { CheckoutPhase } from "@/lib/billing/use-checkout";

type Props = {
  phase: CheckoutPhase;
  session: CheckoutSession | null;
  result: BillingStatus | null;
  onClose: () => void;
  /** Label and action for the success dialog's main button. */
  successAction?: { label: string; onClick: () => void };
};

const STEPS = [
  { key: "session", label: "Securing your checkout", icon: LockKeyhole },
  { key: "pay", label: "Authorising with Razorpay", icon: ShieldCheck },
  { key: "activate", label: "Activating Pro", icon: Sparkles },
] as const;

const STEP_INDEX: Partial<Record<CheckoutPhase, number>> = { preparing: 0, paying: 1, verifying: 2, confirming: 2 };

/**
 * Progress while the session is created and the payment is verified, and the celebration afterwards. Hidden
 * while Razorpay's own window is open so the two never compete for focus.
 */
export function CheckoutOverlay({ phase, session, result, onClose, successAction }: Props) {
  const progressOpen = phase === "preparing" || phase === "verifying" || phase === "confirming";
  return (
    <>
      <Modal open={progressOpen} onClose={() => undefined} locked labelledBy="checkout-progress-title">
        <CheckoutProgress phase={phase} />
      </Modal>
      <Modal open={phase === "success"} onClose={onClose} labelledBy="checkout-success-title" className="max-w-lg">
        <CheckoutSuccess session={session} result={result} onDone={successAction ?? { label: "Start learning", onClick: onClose }} />
      </Modal>
    </>
  );
}

function CheckoutProgress({ phase }: { phase: CheckoutPhase }) {
  const active = STEP_INDEX[phase] ?? 0;
  const title = phase === "preparing" ? "Preparing secure checkout" : phase === "confirming" ? "Confirming your payment" : "Verifying your payment";
  const note =
    phase === "confirming"
      ? "Razorpay has your payment. We're waiting for its confirmation — this can take a few seconds. Please keep this page open."
      : phase === "preparing"
        ? "Opening Razorpay's encrypted payment window…"
        : "Checking the payment signature and activating your plan.";

  return (
    <div className="p-7" aria-live="polite">
      <div className="relative mx-auto grid h-20 w-20 place-items-center">
        <motion.span
          className="absolute inset-0 rounded-full border-2 border-cyan-300/15 border-t-cyan-300"
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1.1, ease: "linear" }}
        />
        <motion.span
          className="absolute inset-3 rounded-full bg-cyan-300/10"
          animate={{ scale: [1, 1.12, 1], opacity: [0.6, 1, 0.6] }}
          transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
        />
        <LockKeyhole className="relative h-6 w-6 text-cyan-200" />
      </div>
      <h2 id="checkout-progress-title" className="mt-5 text-center text-lg font-semibold tracking-tight">
        {title}
      </h2>
      <p className="mx-auto mt-2 max-w-sm text-center text-sm leading-6 text-slate-400">{note}</p>
      <ol className="mt-6 space-y-2">
        {STEPS.map((step, index) => {
          const done = index < active;
          const current = index === active;
          const Icon = step.icon;
          return (
            <motion.li
              key={step.key}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.08 }}
              className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm transition-colors ${
                current ? "border-cyan-300/25 bg-cyan-300/[0.06] text-cyan-50" : done ? "border-white/[0.06] text-slate-300" : "border-white/[0.04] text-slate-600"
              }`}
            >
              <span className={`grid h-7 w-7 place-items-center rounded-lg ${done ? "bg-emerald-300/15 text-emerald-300" : current ? "bg-cyan-300/15 text-cyan-200" : "bg-white/[0.04]"}`}>
                {done ? <Check className="h-4 w-4" /> : current ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
              </span>
              {step.label}
            </motion.li>
          );
        })}
      </ol>
    </div>
  );
}

function CheckoutSuccess({ session, result, onDone }: { session: CheckoutSession | null; result: BillingStatus | null; onDone: { label: string; onClick: () => void } }) {
  const sub = result?.subscription?.provider_subscription_id === session?.subscription_id ? result?.subscription : null;
  const isTrial = sub?.is_trial ?? session?.is_trial ?? false;
  const trialEnd = sub?.trial_end ?? session?.trial_end ?? null;
  const startsAt = sub?.starts_at ?? session?.starts_at ?? null;
  const amount = session ? formatMoney(session.amount_paise, session.currency) : "";
  const limit = result?.plan.code === "pro" ? result.plan.daily_ai_question_limit : session?.plan.daily_ai_question_limit;

  let title = "Welcome to Pro";
  let body = sub?.current_period_end ? `Payment received. Your plan renews on ${formatDate(sub.current_period_end)}.` : "Payment received. Your Pro plan is active.";
  if (isTrial) {
    title = "Your free trial has started";
    body = `Enjoy Pro free until ${formatDate(trialEnd)}. Your first charge of ${amount} happens then — cancel any time before and you won't pay anything.`;
  } else if (startsAt) {
    title = "Your Pro subscription is set";
    body = `Billing starts on ${formatDate(startsAt)}, right when your current access ends. You won't be charged twice.`;
  }

  return (
    <div className="relative px-7 pb-7 pt-10 text-center">
      <Celebration />
      <motion.div
        initial={{ scale: 0.4, rotate: -20, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.05 }}
        className="relative mx-auto grid h-20 w-20 place-items-center rounded-[26px] bg-gradient-to-br from-cyan-300 via-sky-300 to-indigo-300 text-slate-950 shadow-xl shadow-cyan-500/30"
      >
        <Crown className="h-9 w-9" />
        <motion.span
          className="absolute inset-0 rounded-[26px] ring-2 ring-cyan-200/60"
          initial={{ scale: 1, opacity: 0.8 }}
          animate={{ scale: 1.6, opacity: 0 }}
          transition={{ duration: 1.4, repeat: 2, ease: "easeOut" }}
        />
      </motion.div>
      <motion.h2
        id="checkout-success-title"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="relative mt-6 text-2xl font-semibold tracking-tight"
      >
        {title}
      </motion.h2>
      <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.28 }} className="relative mx-auto mt-3 max-w-sm text-sm leading-6 text-slate-400">
        {body}
      </motion.p>
      {limit && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.36 }}
          className="relative mx-auto mt-6 grid max-w-sm grid-cols-2 gap-2 text-left"
        >
          <Perk label="Daily AI questions" value={String(limit)} />
          <Perk label="Applies" value="Right now" />
        </motion.div>
      )}
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 }} className="relative mt-7">
        <Button fullWidth onClick={onDone.onClick} data-autofocus className="py-3">
          {onDone.label}
        </Button>
      </motion.div>
    </div>
  );
}

function Perk({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-3">
      <div className="text-[11px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-1 font-semibold text-cyan-100">{value}</div>
    </div>
  );
}

const CONFETTI_COLORS = ["#67e8f9", "#a5b4fc", "#f0abfc", "#6ee7b7", "#fde68a"];

function Celebration() {
  const reduceMotion = useReducedMotion();
  // Generated once per mount; the dialog only mounts in the browser after a payment, never during SSR.
  const pieces = useMemo(
    () =>
      Array.from({ length: 42 }, (_, index) => {
        const angle = (index / 42) * Math.PI * 2 + Math.random() * 0.4;
        const distance = 110 + Math.random() * 150;
        return {
          id: index,
          x: Math.cos(angle) * distance,
          y: Math.sin(angle) * distance * 0.75 - 40,
          rotate: Math.random() * 540 - 270,
          size: 5 + Math.random() * 6,
          round: index % 3 === 0,
          color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
          delay: Math.random() * 0.15,
        };
      }),
    [],
  );
  if (reduceMotion) return null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-20 h-0 w-0" aria-hidden>
      {pieces.map((piece) => (
        <motion.span
          key={piece.id}
          className="absolute block"
          style={{ width: piece.size, height: piece.round ? piece.size : piece.size * 0.45, background: piece.color, borderRadius: piece.round ? 999 : 2 }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.4 }}
          animate={{ x: piece.x, y: [0, piece.y, piece.y + 120], opacity: [1, 1, 0], rotate: piece.rotate, scale: 1 }}
          transition={{ duration: 1.6, delay: piece.delay, ease: [0.2, 0.7, 0.3, 1], times: [0, 0.55, 1] }}
        />
      ))}
    </div>
  );
}
