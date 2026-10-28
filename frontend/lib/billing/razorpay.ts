import type { CheckoutResult, CheckoutSession } from "./types";

const SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
const SCRIPT_TIMEOUT_MS = 15_000;

type RazorpayFailure = { error?: { description?: string; reason?: string; code?: string } };

type RazorpayOptions = {
  key: string;
  subscription_id: string;
  name: string;
  description: string;
  prefill: { name: string; email: string };
  theme: { color: string; backdrop_color?: string };
  handler: (result: CheckoutResult) => void;
  modal: { ondismiss: () => void; confirm_close?: boolean; escape?: boolean };
};

type RazorpayInstance = {
  open: () => void;
  close: () => void;
  on: (event: "payment.failed", callback: (failure: RazorpayFailure) => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

let scriptPromise: Promise<void> | null = null;

/** Loads Checkout.js once. A failed load is forgotten so the next attempt retries instead of failing forever. */
export function loadRazorpay(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Razorpay can only load in the browser."));
  if (window.Razorpay) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      const timer = window.setTimeout(() => fail(), SCRIPT_TIMEOUT_MS);
      const fail = () => {
        window.clearTimeout(timer);
        script.remove();
        scriptPromise = null;
        reject(new Error("Could not load the secure payment window. Check your connection and try again."));
      };
      script.onload = () => {
        window.clearTimeout(timer);
        if (window.Razorpay) resolve();
        else fail();
      };
      script.onerror = fail;
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
}

export type CheckoutOutcome =
  | { kind: "paid"; result: CheckoutResult }
  | { kind: "dismissed"; lastError: string | null };

/**
 * Opens Razorpay Checkout for a subscription and settles once: with the signed result, or when the customer
 * closes the window. Failed attempts keep the window open (Razorpay lets them retry), so the last failure
 * reason is reported with the dismissal.
 */
export function openRazorpayCheckout(session: CheckoutSession): Promise<CheckoutOutcome> {
  const Razorpay = window.Razorpay;
  if (!Razorpay) return Promise.reject(new Error("The payment window is not ready yet. Please try again."));
  return new Promise<CheckoutOutcome>((resolve) => {
    let settled = false;
    let lastError: string | null = null;
    const settle = (outcome: CheckoutOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };
    const instance = new Razorpay({
      key: session.key_id,
      subscription_id: session.subscription_id,
      name: session.name,
      description: session.description,
      prefill: session.prefill,
      theme: { color: "#22d3ee", backdrop_color: "rgba(4, 11, 20, 0.85)" },
      handler: (result) => settle({ kind: "paid", result }),
      modal: { ondismiss: () => settle({ kind: "dismissed", lastError }), confirm_close: true },
    });
    instance.on("payment.failed", (failure) => {
      lastError = failure.error?.description ?? "The payment could not be completed.";
    });
    instance.open();
  });
}
