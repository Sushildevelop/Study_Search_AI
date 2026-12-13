"use client";

import { motion } from "framer-motion";
import { Search, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Empty, PersonCell } from "@/components/dashboard/primitives";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Pagination } from "@/components/ui/pagination";
import { formatCompact, relativeTime } from "@/lib/admin/format";
import { errorMessage } from "@/lib/api/errors";
import { formatDate } from "@/lib/billing/format";
import { staffApi, type LearnerFilters } from "@/lib/staff/api";
import type { LearnerList } from "@/lib/staff/types";

const PAGE_SIZE = 25;
const STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: "Active", tone: "bg-emerald-300/10 text-emerald-300" },
  pending_verification: { label: "Unverified", tone: "bg-amber-300/10 text-amber-200" },
  suspended: { label: "Suspended", tone: "bg-rose-300/10 text-rose-300" },
  inactive: { label: "Inactive", tone: "bg-white/5 text-slate-400" },
};

export default function StaffLearnersPage() {
  const [filters, setFilters] = useState<LearnerFilters>({ page: 1, page_size: PAGE_SIZE, sort: "active" });
  const [search, setSearch] = useState("");
  const [data, setData] = useState<LearnerList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (current: LearnerFilters) => {
    setLoading(true);
    try {
      setData(await staffApi.learners(current));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(filters);
  }, [filters, load]);

  // Debounce search so typing doesn't fire a request per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const q = search.trim() || undefined;
      setFilters((current) => (current.q === q ? current : { ...current, q, page: 1 }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const max7d = Math.max(1, ...(data?.items.map((row) => row.questions_7d) ?? [1]));

  return (
    <div className="mx-auto max-w-[1300px] px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Support"
        title="Learners"
        description="Who is learning, how much, and on which plan. Conversations stay private; only answers learners rate as unhelpful reach the review queue."
      />

      <section className="mt-6 overflow-hidden rounded-[22px] border border-white/[0.07] app-card bg-gradient-to-b from-white/[0.04] to-white/[0.01]">
        <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center">
          <label className="flex flex-1 items-center gap-2 rounded-xl border border-white/[0.08] bg-black/10 px-3">
            <Search className="h-4 w-4 text-slate-500" />
            <span className="sr-only">Search learners</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name or email" className="w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-slate-600" />
          </label>
          <div role="radiogroup" aria-label="Sort" className="flex rounded-xl border border-white/[0.08] bg-white/[0.03] p-1">
            {(["active", "recent"] as const).map((sort) => (
              <button
                key={sort}
                type="button"
                role="radio"
                aria-checked={filters.sort === sort}
                onClick={() => setFilters({ ...filters, sort, page: 1 })}
                className={`relative rounded-lg px-3 py-1.5 text-xs font-medium transition ${filters.sort === sort ? "text-white" : "text-slate-400 hover:text-slate-200"}`}
              >
                {filters.sort === sort && <motion.span layoutId="learner-sort" className="absolute inset-0 rounded-lg bg-accent-500/25 ring-1 ring-accent-300/30" />}
                <span className="relative">{sort === "active" ? "Most active (30 days)" : "Newest"}</span>
              </button>
            ))}
          </div>
        </div>

        {error && <div className="p-4"><Alert tone="error">{error}</Alert></div>}

        {data && data.items.length === 0 ? (
          <div className="p-6">
            <Empty
              icon={<Users className="h-5 w-5" />}
              title={filters.sort === "active" ? "No learner activity in the last 30 days" : "No learners match"}
              detail={filters.sort === "active" ? "Switch to Newest to see every account." : undefined}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-black/10 text-[11px] uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Learner</th>
                  <th className="px-4 py-3.5 font-medium">Plan</th>
                  <th className="px-4 py-3.5 font-medium">Status</th>
                  <th className="px-4 py-3.5 font-medium">Questions · 7 days</th>
                  <th className="px-4 py-3.5 text-right font-medium">30 days</th>
                  <th className="px-4 py-3.5 font-medium">Last active</th>
                  <th className="px-5 py-3.5 font-medium">Joined</th>
                </tr>
              </thead>
              <tbody className={loading ? "opacity-60" : undefined}>
                {data?.items.map((row, index) => (
                  <motion.tr
                    key={row.user_id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: Math.min(index * 0.02, 0.3) }}
                    className="border-t border-white/[0.05] transition hover:bg-white/[0.02]"
                  >
                    <td className="px-5 py-3"><PersonCell name={row.name} email={row.email} id={row.user_id} /></td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${row.plan === "pro" ? "bg-gradient-to-r from-accent-500/30 to-glow-300/20 text-white ring-1 ring-accent-300/30" : "bg-white/[0.05] text-slate-400"}`}>
                        {row.plan === "pro" ? "Pro" : "Free"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs ${STATUS[row.status]?.tone ?? ""}`}>{STATUS[row.status]?.label ?? row.status}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-indigo-400/10">
                          <motion.div className="h-full rounded-full bg-indigo-400" initial={{ width: 0 }} animate={{ width: `${(row.questions_7d / max7d) * 100}%` }} transition={{ duration: 0.7, delay: 0.1 + index * 0.02 }} />
                        </div>
                        <span className="tabular-nums text-slate-200">{formatCompact(row.questions_7d)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-300">{formatCompact(row.questions_30d)}</td>
                    <td className="px-4 py-3 text-slate-400">{row.last_active_at ? relativeTime(row.last_active_at) : "—"}</td>
                    <td className="px-5 py-3 text-slate-500">{formatDate(row.joined_at)}</td>
                  </motion.tr>
                ))}
                {!data && loading && (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-slate-500">Loading learners…</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={filters.page} pageSize={filters.page_size} total={data?.total ?? null} noun="learner" disabled={loading} onPageChange={(page) => setFilters({ ...filters, page })} />
      </section>
    </div>
  );
}
