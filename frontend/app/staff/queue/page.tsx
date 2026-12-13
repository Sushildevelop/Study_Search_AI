"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, ClipboardCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Empty } from "@/components/dashboard/primitives";
import { PageHeader } from "@/components/layout/page-header";
import { ReviewCard } from "@/components/staff/review-card";
import { Alert } from "@/components/ui/alert";
import { Pagination } from "@/components/ui/pagination";
import { errorMessage } from "@/lib/api/errors";
import { staffApi } from "@/lib/staff/api";
import type { Resolution, ReviewFilter, ReviewItem, ReviewList } from "@/lib/staff/types";

const PAGE_SIZE = 20;
const FILTERS: { value: ReviewFilter; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" },
  { value: "all", label: "All" },
];

export default function StaffQueuePage() {
  const [filter, setFilter] = useState<ReviewFilter>("open");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ReviewList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await staffApi.reviews(filter, page, PAGE_SIZE));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filter, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const resolve = async (item: ReviewItem, resolution: Resolution, note: string) => {
    try {
      const updated = await staffApi.resolve(item.id, resolution, note);
      setNotice(resolution === "resolved" ? "Marked resolved." : "Dismissed.");
      setData((current) => {
        if (!current) return current;
        // In the open view the item leaves the list; elsewhere it updates in place.
        const items = filter === "open" ? current.items.filter((entry) => entry.id !== item.id) : current.items.map((entry) => (entry.id === item.id ? updated : entry));
        return { ...current, items, open_total: Math.max(0, current.open_total - 1), total: filter === "open" ? current.total - 1 : current.total };
      });
      window.setTimeout(() => setNotice(""), 2500);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="mx-auto max-w-[1000px] px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Quality"
        title="Review queue"
        description="Answers learners rated “not helpful”. Read the question and the answer, check the sources, then resolve (something needed fixing) or dismiss (the answer was right). Re-rated answers come back here."
      />

      <div className="mt-6 flex flex-wrap items-center gap-2" role="tablist" aria-label="Review status">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={filter === option.value}
            onClick={() => {
              setFilter(option.value);
              setPage(1);
            }}
            className={`relative rounded-full px-3.5 py-1.5 text-xs font-medium transition ${filter === option.value ? "text-white" : "text-slate-400 hover:text-slate-200"}`}
          >
            {filter === option.value && <motion.span layoutId="queue-filter" className="absolute inset-0 rounded-full bg-accent-500/25 ring-1 ring-accent-300/30" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <span className="relative">
              {option.label}
              {option.value === "open" && data ? <span className="ml-1.5 tabular-nums text-slate-400">{data.open_total}</span> : null}
            </span>
          </button>
        ))}
        <AnimatePresence>
          {notice && (
            <motion.span initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="ml-auto inline-flex items-center gap-1.5 text-xs text-emerald-300" role="status">
              <CheckCircle2 className="h-3.5 w-3.5" /> {notice}
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      {error && <div className="mt-5"><Alert tone="error">{error}</Alert></div>}

      <div className={`mt-5 space-y-2.5 transition-opacity ${loading ? "opacity-60" : ""}`}>
        {!data && loading && [0, 1, 2].map((item) => <div key={item} className="shimmer h-[92px] rounded-2xl" />)}
        {data && data.items.length === 0 && (
          <Empty
            icon={filter === "open" ? <CheckCircle2 className="h-5 w-5" /> : <ClipboardCheck className="h-5 w-5" />}
            title={filter === "open" ? "Nothing to review" : "No reviews here yet"}
            detail={filter === "open" ? "Every unhelpful rating has been looked at. New ones appear here as learners rate answers." : undefined}
          />
        )}
        <AnimatePresence initial={false}>
          {data?.items.map((item, index) => (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0, transition: { delay: Math.min(index * 0.04, 0.3) } }}
              exit={{ opacity: 0, x: 40, height: 0, marginTop: 0, transition: { duration: 0.3 } }}
            >
              <ReviewCard item={item} onResolve={resolve} defaultOpen={filter === "open" && index === 0} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {data && data.total > PAGE_SIZE && (
        <div className="mt-4 overflow-hidden rounded-2xl border border-white/[0.07]">
          <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} noun="review" disabled={loading} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
