"use client";

import { motion } from "framer-motion";
import { AlertTriangle, CalendarClock, Check } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { errorMessage } from "@/lib/api/errors";
import { billingApi } from "@/lib/billing/api";
import { cancelConsequence } from "@/lib/billing/format";
import type { BillingStatus } from "@/lib/billing/types";

type Props = {
  open: boolean;
  status: BillingStatus;
  onClose: () => void;
  onCancelled: (status: BillingStatus) => void;
};

export function CancelDialog({ open, status, onClose, onCancelled }: Props) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const close = () => {
    if (submitting) return;
    setError("");
    onClose();
  };

  const confirm = async () => {
    setSubmitting(true);
    setError("");
    try {
      onCancelled(await billingApi.cancel());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const limit = status.plan.daily_ai_question_limit;

  return (
    <Modal open={open} onClose={close} locked={submitting} labelledBy="cancel-title">
      <div className="p-6 sm:p-7">
        <motion.span
          initial={{ rotate: -12, scale: 0.7 }}
          animate={{ rotate: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 14 }}
          className="grid h-12 w-12 place-items-center rounded-2xl bg-amber-300/10 text-amber-200 ring-1 ring-amber-300/20"
        >
          <AlertTriangle className="h-6 w-6" />
        </motion.span>
        <h2 id="cancel-title" className="mt-5 text-xl font-semibold tracking-tight">
          Cancel your Pro subscription?
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">{cancelConsequence(status)}</p>

        <div className="mt-5 space-y-2 rounded-2xl border border-white/[0.07] bg-black/15 p-4 text-sm">
          <Row icon={<CalendarClock className="h-4 w-4" />} text="No further charges after cancelling." />
          <Row icon={<Check className="h-4 w-4" />} text="Your study history and account stay as they are." />
          <Row icon={<AlertTriangle className="h-4 w-4" />} text={`After Pro ends, your daily AI limit drops from ${limit} back to the Free limit.`} warn />
        </div>

        {error && (
          <div className="mt-4">
            <Alert tone="error">{error}</Alert>
          </div>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={close} disabled={submitting} data-autofocus>
            Keep Pro
          </Button>
          <Button variant="danger" onClick={() => void confirm()} loading={submitting}>
            {submitting ? "Cancelling…" : "Cancel subscription"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Row({ icon, text, warn = false }: { icon: React.ReactNode; text: string; warn?: boolean }) {
  return (
    <div className={`flex items-start gap-2.5 ${warn ? "text-amber-100/80" : "text-slate-300"}`}>
      <span className={`mt-0.5 ${warn ? "text-amber-300" : "text-slate-500"}`}>{icon}</span>
      {text}
    </div>
  );
}
