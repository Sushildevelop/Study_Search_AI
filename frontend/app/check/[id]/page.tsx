"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CheckShell } from "@/components/mistakes/check-shell";
import { ReportView } from "@/components/mistakes/report-view";
import { FailedCheck, Scanner } from "@/components/mistakes/scanner";
import { Alert } from "@/components/ui/alert";
import { errorMessage } from "@/lib/api/errors";
import { mistakesApi } from "@/lib/mistakes/api";
import { isProcessing } from "@/lib/mistakes/meta";
import type { CheckDetail } from "@/lib/mistakes/types";
import { usePageImages } from "@/lib/mistakes/use-page-images";

const POLL_MS = 2000;

export default function CheckDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [check, setCheck] = useState<CheckDetail | null>(null);
  const [error, setError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const images = usePageImages(id, check?.page_count ?? 0);
  const running = check ? isProcessing(check.status) : true;

  const load = useCallback(async () => {
    try {
      setCheck(await mistakesApi.get(id));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Poll only while the check runs, and not while the tab is in the background.
  useEffect(() => {
    if (!running || !check) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [running, check, load]);

  const retry = async () => {
    setRetrying(true);
    try {
      setCheck(await mistakesApi.retry(id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRetrying(false);
    }
  };

  const dispute = async (findingId: string, disputed: boolean) => {
    try {
      setCheck(await mistakesApi.dispute(id, findingId, disputed));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const remove = async () => {
    try {
      await mistakesApi.remove(id);
      router.replace("/check");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <CheckShell>
      <Link href="/check" className="mb-5 inline-flex items-center gap-1.5 rounded-lg px-1 text-sm text-slate-400 transition hover:text-white">
        <ArrowLeft className="h-4 w-4" /> All checks
      </Link>
      {error && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}

      <AnimatePresence mode="wait">
        {!check ? (
          !error && (
            <motion.div key="loading" exit={{ opacity: 0 }} className="grid gap-5 lg:grid-cols-2" aria-busy="true">
              <div className="shimmer aspect-[3/4] rounded-[22px]" />
              <div className="space-y-3">{[0, 1, 2].map((item) => <div key={item} className="shimmer h-36 rounded-[20px]" />)}</div>
            </motion.div>
          )
        ) : running ? (
          <motion.div key="scanning" exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.35 }}>
            <Scanner image={images[0] ?? null} size={check.page_sizes[0]} status={check.status} />
          </motion.div>
        ) : check.status === "failed" ? (
          <motion.div key="failed" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <FailedCheck error={check.error} onRetry={() => void retry()} retrying={retrying} />
          </motion.div>
        ) : check.report ? (
          <motion.div key="report" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <ReportView check={check} images={images} onDispute={dispute} onDelete={remove} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </CheckShell>
  );
}
