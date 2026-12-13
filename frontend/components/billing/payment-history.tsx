"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CreditCard, Receipt, RefreshCw, Smartphone, Wallet } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Pagination } from "@/components/ui/pagination";
import { StatusPill } from "@/components/billing/status-pill";
import { errorMessage } from "@/lib/api/errors";
import { billingApi } from "@/lib/billing/api";
import { formatDate, formatMoney, PAYMENT_STATUS } from "@/lib/billing/format";
import type { Page, Payment } from "@/lib/billing/types";

const PAGE_SIZE = 8;

/** `reloadKey` changes whenever the subscription changes, so a new payment shows up without a manual refresh. */
export function PaymentHistory({ reloadKey }: { reloadKey: string }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<Payment> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (target: number, signal?: { cancelled: boolean }) => {
    setLoading(true);
    try {
      const result = await billingApi.payments(target, PAGE_SIZE);
      if (signal?.cancelled) return;
      setData(result);
      setError("");
    } catch (err) {
      if (!signal?.cancelled) setError(errorMessage(err));
    } finally {
      if (!signal?.cancelled) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const signal = { cancelled: false };
    void load(page, signal);
    return () => {
      signal.cancelled = true;
    };
  }, [page, reloadKey, load]);

  return (
    <section className="app-card overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03]">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-300/10 text-cyan-200">
            <Receipt className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-semibold">Payment history</h2>
            <p className="text-xs text-slate-500">Charges and mandate authorisations from Razorpay.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load(page)}
          disabled={loading}
          aria-label="Refresh payments"
          className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 text-slate-400 transition hover:bg-white/[0.05] hover:text-white disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {error && (
        <div className="p-5">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      {!data && loading && (
        <div className="space-y-3 p-5 sm:p-6">
          {[0, 1, 2].map((item) => (
            <div key={item} className="shimmer h-14 rounded-2xl" />
          ))}
        </div>
      )}

      {data && data.items.length === 0 && (
        <div className="px-6 py-14 text-center">
          <motion.div
            initial={{ y: 6, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white/[0.04] text-slate-500"
          >
            <Wallet className="h-6 w-6" />
          </motion.div>
          <p className="mt-4 text-sm text-slate-300">No payments yet</p>
          <p className="mt-1 text-xs text-slate-500">Receipts appear here after your first charge.</p>
        </div>
      )}

      {data && data.items.length > 0 && (
        <ul className={`divide-y divide-white/[0.05] transition-opacity ${loading ? "opacity-60" : ""}`}>
          <AnimatePresence initial={false} mode="popLayout">
            {data.items.map((payment, index) => (
              <motion.li
                key={payment.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ delay: index * 0.03 }}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 sm:px-6"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.04] text-slate-400">
                  <MethodIcon method={payment.method} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-200">
                    {payment.purpose === "authorization" ? "Mandate authorisation" : "Pro subscription"}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-500">
                    {formatDate(payment.captured_at ?? payment.created_at, true)}
                    {payment.method && ` · ${methodLabel(payment.method)}`}
                    <span className="hidden sm:inline"> · {payment.provider_payment_id}</span>
                  </div>
                  {payment.status === "failed" && payment.error_description && (
                    <div className="mt-1 text-xs text-rose-300/80">{payment.error_description}</div>
                  )}
                  {payment.purpose === "authorization" && payment.status !== "failed" && (
                    <div className="mt-1 text-xs text-slate-600">Small verification amount — refunded by Razorpay.</div>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className={`text-sm font-semibold tabular-nums ${payment.status === "failed" ? "text-slate-500 line-through" : ""}`}>
                      {formatMoney(payment.amount_paise, payment.currency)}
                    </div>
                    {payment.amount_refunded_paise > 0 && (
                      <div className="text-[11px] text-violet-200/80">−{formatMoney(payment.amount_refunded_paise, payment.currency)} refunded</div>
                    )}
                  </div>
                  <StatusPill {...PAYMENT_STATUS[payment.status]} />
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}

      {data && data.total > PAGE_SIZE && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} noun="payment" disabled={loading} onPageChange={setPage} />
      )}
    </section>
  );
}

function MethodIcon({ method }: { method: string | null }) {
  if (method === "upi") return <Smartphone className="h-4 w-4" />;
  if (method === "card" || method === "emandate" || method === "nach") return <CreditCard className="h-4 w-4" />;
  return <Wallet className="h-4 w-4" />;
}

function methodLabel(method: string): string {
  const labels: Record<string, string> = { upi: "UPI", card: "Card", emandate: "e-Mandate", nach: "NACH", netbanking: "Net banking", wallet: "Wallet" };
  return labels[method] ?? method;
}
