"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "@/lib/api/errors";
import { billingApi } from "./api";
import { loadRazorpay, openRazorpayCheckout } from "./razorpay";
import type { BillingStatus, CheckoutSession, PlanCode } from "./types";

export type CheckoutPhase = "idle" | "preparing" | "paying" | "verifying" | "confirming" | "success";

export type CheckoutError = { message: string; tone: "error" | "info" };

const IN_PROGRESS_RETRY_MS = 1200;
const CONFIRM_POLL_MS = 2500;
const CONFIRM_TIMEOUT_MS = 45_000;
// Codes that mean "verify will never succeed"; anything else (network, 5xx, rate limit) may still be settled
// by the webhook, so the hook falls back to polling the billing status.
const FINAL_VERIFY_CODES = new Set(["invalid_payment_signature", "subscription_not_found", "validation_error"]);

/** Script-loader errors carry a customer-facing message; API and network errors go through `errorMessage`. */
function describe(err: unknown): string {
  if (err instanceof ApiError || err instanceof TypeError || !(err instanceof Error)) return errorMessage(err);
  return err.message;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Options = {
  /** Receives every fresh billing status the flow learns about, so the page can re-render without refetching. */
  onStatus?: (status: BillingStatus) => void;
};

/**
 * Drives one Razorpay subscription checkout: create the session, open Checkout.js, verify the signed result,
 * and if verification can't be reached, wait for the webhook by polling `/billing/me`.
 */
export function useCheckout({ onStatus }: Options = {}) {
  const [phase, setPhase] = useState<CheckoutPhase>("idle");
  const [error, setError] = useState<CheckoutError | null>(null);
  const [session, setSession] = useState<CheckoutSession | null>(null);
  const [result, setResult] = useState<BillingStatus | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const onStatusRef = useRef(onStatus);

  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const publish = useCallback((status: BillingStatus) => {
    if (!mounted.current) return;
    setResult(status);
    onStatusRef.current?.(status);
  }, []);

  const createSession = useCallback(async (plan: PlanCode): Promise<CheckoutSession> => {
    try {
      return await billingApi.checkout(plan);
    } catch (err) {
      // Lost a race with a parallel checkout (another tab, a double click that slipped through): retry once.
      if (err instanceof ApiError && err.code === "checkout_in_progress") {
        await sleep(IN_PROGRESS_RETRY_MS);
        return billingApi.checkout(plan);
      }
      throw err;
    }
  }, []);

  const waitForActivation = useCallback(
    async (subscriptionId: string): Promise<BillingStatus | null> => {
      const deadline = Date.now() + CONFIRM_TIMEOUT_MS;
      while (Date.now() < deadline && mounted.current) {
        await sleep(CONFIRM_POLL_MS);
        try {
          const status = await billingApi.me();
          const sub = status.subscription;
          if (sub?.provider_subscription_id === subscriptionId && sub.status !== "created") return status;
        } catch {
          // Keep polling through transient failures until the deadline.
        }
      }
      return null;
    },
    [],
  );

  const start = useCallback(
    async (plan: PlanCode = "pro") => {
      if (busy.current) return;
      busy.current = true;
      setError(null);
      setResult(null);
      setPhase("preparing");
      try {
        let checkout: CheckoutSession;
        try {
          [checkout] = await Promise.all([createSession(plan), loadRazorpay()]);
        } catch (err) {
          if (err instanceof ApiError && err.code === "subscription_exists") {
            billingApi.me().then(publish, () => undefined);
            setError({ tone: "info", message: "You already have an active subscription. Your plan details have been refreshed." });
          } else {
            setError({ tone: "error", message: describe(err) });
          }
          setPhase("idle");
          return;
        }
        if (!mounted.current) return;
        setSession(checkout);
        setPhase("paying");

        const outcome = await openRazorpayCheckout(checkout);
        if (!mounted.current) return;
        if (outcome.kind === "dismissed") {
          setPhase("idle");
          if (outcome.lastError) setError({ tone: "error", message: `${outcome.lastError} You can try again with another card or UPI app.` });
          return;
        }

        setPhase("verifying");
        try {
          publish(await billingApi.verify(outcome.result));
          setPhase("success");
          return;
        } catch (err) {
          if (err instanceof ApiError && FINAL_VERIFY_CODES.has(err.code)) {
            setError({ tone: "error", message: `${err.message} If the payment did go through, your plan updates automatically within a few minutes.` });
            setPhase("idle");
            return;
          }
        }

        setPhase("confirming");
        const status = await waitForActivation(checkout.subscription_id);
        if (!mounted.current) return;
        if (status) {
          publish(status);
          setPhase("success");
        } else {
          setError({
            tone: "info",
            message: "Your payment went through, but confirming it is taking longer than usual. Your plan will update within a few minutes — refresh this page shortly.",
          });
          setPhase("idle");
        }
      } catch (err) {
        if (mounted.current) {
          setError({ tone: "error", message: describe(err) });
          setPhase("idle");
        }
      } finally {
        busy.current = false;
      }
    },
    [createSession, publish, waitForActivation],
  );

  const reset = useCallback(() => {
    setPhase("idle");
    setError(null);
  }, []);

  const dismissError = useCallback(() => setError(null), []);

  return { phase, error, session, result, start, reset, dismissError, busy: phase !== "idle" && phase !== "success" };
}
