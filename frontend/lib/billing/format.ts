import type { BillingStatus, PaymentStatus, SubscriptionStatus } from "./types";

/** Backend datetimes are UTC; tolerate values serialised without an offset. */
export function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(iso);
  const date = new Date(hasZone ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatMoney(paise: number, currency = "INR"): string {
  const whole = paise % 100 === 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

export function formatDate(iso: string | null | undefined, withTime = false): string {
  const date = parseDate(iso);
  if (!date) return "—";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

/** Whole days from now until `iso`, never negative. */
export function daysUntil(iso: string | null | undefined, now = Date.now()): number {
  const date = parseDate(iso);
  if (!date) return 0;
  return Math.max(0, Math.ceil((date.getTime() - now) / 86_400_000));
}

export function isFuture(iso: string | null | undefined, now = Date.now()): boolean {
  const date = parseDate(iso);
  return Boolean(date && date.getTime() > now);
}

export const INTERVAL_LABEL: Record<string, string> = { month: "month", year: "year", week: "week" };

type Tone = "cyan" | "emerald" | "amber" | "rose" | "slate" | "violet";

export const TONE_STYLES: Record<Tone, string> = {
  cyan: "bg-cyan-300/10 text-cyan-200 ring-cyan-300/20",
  emerald: "bg-emerald-300/10 text-emerald-300 ring-emerald-300/20",
  amber: "bg-amber-300/10 text-amber-200 ring-amber-300/20",
  rose: "bg-rose-300/10 text-rose-300 ring-rose-300/20",
  slate: "bg-white/5 text-slate-400 ring-white/10",
  violet: "bg-violet-300/10 text-violet-200 ring-violet-300/20",
};

export const SUBSCRIPTION_STATUS: Record<SubscriptionStatus, { label: string; tone: Tone }> = {
  created: { label: "Checkout pending", tone: "slate" },
  authenticated: { label: "Authorised", tone: "cyan" },
  active: { label: "Active", tone: "emerald" },
  pending: { label: "Payment retrying", tone: "amber" },
  halted: { label: "Halted", tone: "rose" },
  paused: { label: "Paused", tone: "amber" },
  cancelled: { label: "Cancelled", tone: "slate" },
  completed: { label: "Completed", tone: "slate" },
  expired: { label: "Expired", tone: "slate" },
};

export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; tone: Tone }> = {
  created: { label: "Created", tone: "slate" },
  authorized: { label: "Authorised", tone: "cyan" },
  captured: { label: "Paid", tone: "emerald" },
  refunded: { label: "Refunded", tone: "violet" },
  failed: { label: "Failed", tone: "rose" },
};

export type BillingSummary = {
  /** Short state shown as a badge next to the plan name. */
  badge: { label: string; tone: Tone };
  headline: string;
  detail: string;
  /** Highlights a state the customer has to act on (a failed or halted renewal). */
  attention: boolean;
};

/**
 * Turns the billing status into the copy on the billing page. Access decisions stay on the server; this only
 * explains the state the server reports.
 */
export function summarizeBilling(status: BillingStatus, now = Date.now()): BillingSummary {
  const { subscription: sub, plan, access_until: accessUntil } = status;
  const proUntil = formatDate(accessUntil);
  const hasPro = plan.code === "pro";

  if (!sub || sub.status === "created") {
    if (hasPro) return { badge: { label: "Pro", tone: "cyan" }, headline: "You're on Pro", detail: `Pro access until ${proUntil}.`, attention: false };
    return {
      badge: { label: "Free", tone: "slate" },
      headline: "You're on the Free plan",
      detail: sub ? "You started a checkout but didn't finish it. You can pick up where you left off." : "Upgrade any time for more AI questions every day.",
      attention: false,
    };
  }

  const amount = formatMoney(sub.amount_paise, sub.currency);
  switch (sub.status) {
    case "authenticated":
      if (sub.is_trial) {
        const days = daysUntil(sub.trial_end, now);
        return {
          badge: { label: "Free trial", tone: "cyan" },
          headline: days > 0 ? `${days} day${days === 1 ? "" : "s"} left in your free trial` : "Your free trial ends today",
          detail: `Your first charge of ${amount} happens on ${formatDate(sub.trial_end)}. Cancel before then and you won't be charged.`,
          attention: false,
        };
      }
      return {
        badge: { label: "Scheduled", tone: "cyan" },
        headline: "Your Pro subscription is set up",
        detail: sub.starts_at
          ? `Billing starts on ${formatDate(sub.starts_at)}, when your current access ends. You won't be charged twice.`
          : "We're waiting for the first payment to complete.",
        attention: false,
      };
    case "active":
      if (sub.cancel_at_period_end) {
        return {
          badge: { label: "Cancels soon", tone: "amber" },
          headline: `Pro until ${proUntil}`,
          detail: "Your subscription is cancelled and won't renew. You keep Pro until the end of the period you paid for.",
          attention: false,
        };
      }
      return {
        badge: { label: "Active", tone: "emerald" },
        headline: "You're on Pro",
        detail: `Renews on ${formatDate(sub.current_period_end)} for ${amount}.`,
        attention: false,
      };
    case "pending":
      return {
        badge: { label: "Payment failed", tone: "amber" },
        headline: "We couldn't charge your renewal",
        detail: `Razorpay is retrying automatically. You keep Pro until ${proUntil}. Make sure your card or UPI mandate has funds.`,
        attention: true,
      };
    case "halted":
      return {
        badge: { label: "Halted", tone: "rose" },
        headline: hasPro ? `Pro until ${proUntil}` : "Your Pro subscription stopped",
        detail: "Every renewal attempt failed, so the subscription was halted. Subscribe again to get Pro back.",
        attention: true,
      };
    case "paused":
      return { badge: { label: "Paused", tone: "amber" }, headline: "Your subscription is paused", detail: hasPro ? `Pro access until ${proUntil}.` : "Pro is not active while paused.", attention: true };
    case "cancelled":
      if (hasPro && isFuture(accessUntil, now)) {
        return {
          badge: { label: "Cancelled", tone: "amber" },
          headline: `Pro until ${proUntil}`,
          detail: sub.is_trial && sub.paid_through === sub.trial_end
            ? "You cancelled during your free trial, so you won't be charged."
            : "Your subscription is cancelled. You keep Pro until the end of the period you paid for.",
          attention: false,
        };
      }
      return { badge: { label: "Free", tone: "slate" }, headline: "You're on the Free plan", detail: "Your Pro subscription has ended. Subscribe again any time.", attention: false };
    default:
      return { badge: { label: "Free", tone: "slate" }, headline: "You're on the Free plan", detail: "Your Pro subscription has ended. Subscribe again any time.", attention: false };
  }
}

/** Copy for the cancel confirmation, which depends on whether money has been taken yet. */
export function cancelConsequence(status: BillingStatus): string {
  const sub = status.subscription;
  if (!sub) return "";
  if (sub.status === "authenticated" && sub.is_trial) {
    return `Your trial is cancelled right away and you will never be charged. You keep Pro until ${formatDate(sub.trial_end)}.`;
  }
  if (sub.status === "authenticated") return "Your scheduled subscription is cancelled and you won't be charged.";
  if (sub.status === "active") {
    return `Your subscription won't renew. You keep Pro until ${formatDate(sub.current_period_end ?? status.access_until)}, and you won't be charged again.`;
  }
  return `Renewal attempts stop now. You keep Pro until ${formatDate(status.access_until)}.`;
}
