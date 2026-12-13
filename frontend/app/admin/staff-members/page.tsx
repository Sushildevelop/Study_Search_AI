"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowUpRight, ClipboardCheck, Clock, Search, ShieldCheck, TrendingUp, UserCog, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Avatar, Empty, rise, stagger } from "@/components/dashboard/primitives";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Pagination } from "@/components/ui/pagination";
import { adminDashboardApi, type StaffMemberFilters } from "@/lib/admin/api";
import { formatCompact, relativeTime } from "@/lib/admin/format";
import type { StaffMemberList, StaffMemberRow } from "@/lib/admin/types";
import { errorMessage } from "@/lib/api/errors";
import { formatDate } from "@/lib/billing/format";

const PAGE_SIZE = 12;

const STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: "Active", tone: "bg-emerald-400/10 text-emerald-300 ring-emerald-300/20" },
  pending_verification: { label: "Unverified", tone: "bg-amber-400/10 text-amber-300 ring-amber-300/20" },
  suspended: { label: "Suspended", tone: "bg-rose-400/10 text-rose-300 ring-rose-300/20" },
  inactive: { label: "Inactive", tone: "bg-white/[0.05] text-slate-400 ring-white/10" },
};

// Literal colours: the call-to-action stays a bright gradient with white text in both themes.
const CTA = "bg-[linear-gradient(135deg,#0ea5e9_0%,#6366f1_55%,#8b5cf6_100%)] text-[#fff] shadow-[0_10px_24px_-12px_rgb(14_165_233/.8)]";

export default function AdminStaffMembersPage() {
  const [filters, setFilters] = useState<StaffMemberFilters>({ page: 1, page_size: PAGE_SIZE });
  const [search, setSearch] = useState("");
  const [data, setData] = useState<StaffMemberList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (current: StaffMemberFilters) => {
    setLoading(true);
    try {
      setData(await adminDashboardApi.staffMembers(current));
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

  const max7d = Math.max(1, ...(data?.items.map((row) => row.reviews_7d) ?? [1]));

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Staff workspace"
        title={
          <>
            Open any{" "}
            <span className="bg-gradient-to-r from-sky-300 via-accent-300 to-violet-300 bg-clip-text text-transparent">staff member&apos;s workspace</span>
          </>
        }
        description="Pick a staff member to see their work: reviews resolved and dismissed, response time, 12-week activity and recent actions. Views are read-only and recorded in the audit log."
        actions={
          data ? (
            <span className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2 text-sm text-slate-300">
              <Users className="h-4 w-4 text-sky-300" />
              <span className="font-semibold tabular-nums text-white">{formatCompact(data.total)}</span>
              staff {data.total === 1 ? "member" : "members"}
            </span>
          ) : undefined
        }
      />

      <div className="app-card mt-6 flex items-center gap-3 rounded-[22px] border border-white/[0.07] bg-white/[0.03] p-3">
        <label className="flex flex-1 items-center gap-2.5 rounded-xl border border-white/[0.08] bg-black/10 px-3.5 transition focus-within:border-accent-300/40 focus-within:ring-2 focus-within:ring-accent-300/15">
          <Search className="h-4 w-4 text-slate-500" />
          <span className="sr-only">Search staff</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search staff by name or email"
            className="w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-slate-600"
          />
        </label>
        <Link
          href="/admin/users"
          className="hidden shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-xs font-medium text-slate-300 transition hover:border-accent-300/30 hover:text-white sm:inline-flex"
        >
          <UserCog className="h-4 w-4" /> Manage accounts
        </Link>
      </div>

      {error && <div className="mt-5"><Alert tone="error">{error}</Alert></div>}

      {!data && loading && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }, (_, index) => <div key={index} className="shimmer h-[232px] rounded-[22px]" />)}
        </div>
      )}

      {data && data.items.length === 0 && (
        <div className="app-card mt-5 rounded-[22px] border border-white/[0.07] bg-white/[0.03] p-6">
          <Empty
            icon={<ShieldCheck className="h-5 w-5" />}
            title={search ? "No staff match your search" : "No staff accounts yet"}
            detail={search ? undefined : "Create a staff account from Users, then it appears here."}
          />
        </div>
      )}

      {data && data.items.length > 0 && (
        <motion.div
          key={`${filters.page}-${filters.q ?? ""}`}
          variants={stagger}
          initial="hidden"
          animate="show"
          className={`mt-5 grid gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3 ${loading ? "opacity-60" : ""}`}
        >
          {data.items.map((row) => <StaffCard key={row.user_id} row={row} max7d={max7d} />)}
        </motion.div>
      )}

      {data && data.total > 0 && (
        <div className="app-card mt-5 overflow-hidden rounded-[22px] border border-white/[0.07] bg-white/[0.03]">
          <Pagination
            page={filters.page}
            pageSize={filters.page_size}
            total={data.total}
            noun="staff member"
            disabled={loading}
            onPageChange={(page) => setFilters({ ...filters, page })}
          />
        </div>
      )}
    </div>
  );
}

function StaffCard({ row, max7d }: { row: StaffMemberRow; max7d: number }) {
  const status = STATUS[row.status] ?? { label: row.status, tone: "bg-white/[0.05] text-slate-400 ring-white/10" };
  const href = `/admin/staff-members/${encodeURIComponent(row.user_id)}`;

  return (
    <motion.article
      variants={rise}
      whileHover={{ y: -4 }}
      transition={{ type: "spring", stiffness: 320, damping: 26 }}
      className="app-card group relative flex flex-col overflow-hidden rounded-[22px] border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5"
    >
      <div aria-hidden className="pointer-events-none absolute -right-14 -top-16 h-44 w-44 rounded-full bg-sky-400/20 opacity-60 blur-3xl transition duration-500 group-hover:opacity-100" />
      <div aria-hidden className="pointer-events-none absolute -bottom-20 -left-10 h-40 w-40 rounded-full bg-violet-400/10 blur-3xl" />

      <div className="relative flex items-start gap-3.5">
        <span className="rounded-full bg-gradient-to-br from-sky-300 via-accent-400 to-violet-400 p-[2px]">
          <span className="block rounded-full bg-ink-900 p-[2px]">
            <Avatar name={row.name} email={row.email} id={row.user_id} size={46} />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-[15px] font-semibold tracking-tight text-white">{row.name}</h2>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#fff] shadow-sm">
              <ShieldCheck className="h-3 w-3" /> Staff
            </span>
          </div>
          <div className="mt-0.5 truncate text-xs text-slate-500">{row.email}</div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${status.tone}`}>{status.label}</span>
            <span className="text-[11px] text-slate-500">{row.last_login_at ? `Signed in ${relativeTime(row.last_login_at)}` : "Never signed in"}</span>
          </div>
        </div>
      </div>

      <div className="relative mt-5 grid grid-cols-3 gap-2">
        <Stat icon={<TrendingUp className="h-3.5 w-3.5" />} label="7 days" value={formatCompact(row.reviews_7d)} />
        <Stat icon={<ClipboardCheck className="h-3.5 w-3.5" />} label="All time" value={formatCompact(row.reviews_total)} />
        <Stat icon={<Clock className="h-3.5 w-3.5" />} label="Last review" value={row.last_review_at ? relativeTime(row.last_review_at) : "—"} small />
      </div>

      <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-sky-400/10" title={`${row.reviews_7d} reviews in the last 7 days`}>
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-violet-400"
          initial={{ width: 0 }}
          animate={{ width: `${Math.max(row.reviews_7d ? 6 : 0, (row.reviews_7d / max7d) * 100)}%` }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
        />
      </div>

      <div className="relative mt-5 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
        <span className="text-[11px] text-slate-500">Joined {formatDate(row.joined_at)}</span>
        <Link
          href={href}
          aria-label={`Open ${row.name}'s workspace`}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition duration-300 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/60 ${CTA}`}
        >
          Workspace
          <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </Link>
      </div>
    </motion.article>
  );
}

function Stat({ icon, label, value, small = false }: { icon: React.ReactNode; label: string; value: string; small?: boolean }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-black/10 px-2.5 py-2">
      <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
        <span className="text-sky-300">{icon}</span>
        {label}
      </div>
      <div className={`mt-1 truncate font-semibold tabular-nums text-white ${small ? "text-xs" : "text-base"}`}>{value}</div>
    </div>
  );
}
