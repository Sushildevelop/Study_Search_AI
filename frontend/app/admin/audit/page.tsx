"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Globe2, ScrollText, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar, Empty } from "@/components/dashboard/primitives";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Pagination } from "@/components/ui/pagination";
import { adminDashboardApi, type AuditFilters } from "@/lib/admin/api";
import { describeAction, relativeTime } from "@/lib/admin/format";
import type { AuditEntry } from "@/lib/admin/types";
import { errorMessage } from "@/lib/api/errors";
import { formatDate, parseDate } from "@/lib/billing/format";
import type { Page } from "@/lib/billing/types";

const PAGE_SIZE = 40;
const AREAS = [
  { value: "", label: "All events" },
  { value: "auth.", label: "Sign-in & security" },
  { value: "admin.", label: "Admin actions" },
  { value: "billing.", label: "Billing" },
] as const;
const AREA_DOT: Record<string, string> = { billing: "bg-emerald-300", auth: "bg-sky-300", admin: "bg-indigo-300" };
// Security-sensitive events stand out in the timeline.
const SENSITIVE = new Set(["auth.login_failed", "auth.account_locked", "billing.checkout.signature_invalid", "admin.sessions_revoked"]);

function dayHeading(iso: string): string {
  const date = parseDate(iso);
  if (!date) return "";
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
}

export default function AdminAuditPage() {
  const [filters, setFilters] = useState<AuditFilters>({ page: 1, page_size: PAGE_SIZE });
  const [data, setData] = useState<Page<AuditEntry> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async (current: AuditFilters) => {
    setLoading(true);
    try {
      setData(await adminDashboardApi.auditLogs(current));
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

  const groups = useMemo(() => {
    const result: { heading: string; items: AuditEntry[] }[] = [];
    for (const entry of data?.items ?? []) {
      const heading = dayHeading(entry.created_at);
      const last = result[result.length - 1];
      if (last?.heading === heading) last.items.push(entry);
      else result.push({ heading, items: [entry] });
    }
    return result;
  }, [data]);

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Security & compliance"
        title="Audit log"
        description="Every sign-in, privileged change and billing event, newest first. Entries are kept for review and cannot be edited."
      />

      <div className="mt-6 flex flex-wrap gap-2" role="radiogroup" aria-label="Event type">
        {AREAS.map((area) => {
          const active = (filters.action ?? "") === area.value;
          return (
            <button
              key={area.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setFilters({ ...filters, action: area.value || undefined, page: 1 })}
              className={`relative rounded-full px-3.5 py-1.5 text-xs font-medium transition ${active ? "text-white" : "text-slate-400 hover:text-slate-200"}`}
            >
              {active && <motion.span layoutId="audit-area" className="absolute inset-0 rounded-full bg-accent-500/25 ring-1 ring-accent-300/30" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
              <span className="relative">{area.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mt-5">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      <section className={`mt-5 rounded-[22px] border border-white/[0.07] app-card bg-gradient-to-b from-white/[0.04] to-white/[0.01] transition-opacity ${loading ? "opacity-60" : ""}`}>
        {!data && loading && (
          <div className="space-y-3 p-6">
            {[0, 1, 2, 3, 4, 5].map((item) => <div key={item} className="shimmer h-12 rounded-xl" />)}
          </div>
        )}
        {data && data.items.length === 0 && (
          <div className="p-6">
            <Empty icon={<ScrollText className="h-5 w-5" />} title="No events match this filter" />
          </div>
        )}
        {groups.map((group) => (
          <div key={group.heading} className="px-4 pb-2 pt-5 sm:px-6">
            <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{group.heading}</h2>
            <ol className="relative">
              <span aria-hidden className="absolute bottom-4 left-[15px] top-4 w-px bg-white/[0.07]" />
              {group.items.map((entry) => {
                const { area, label } = describeAction(entry.action);
                const open = expanded === entry.id;
                const sensitive = SENSITIVE.has(entry.action);
                const details = Object.entries(entry.metadata ?? {});
                return (
                  <li key={entry.id} className="relative">
                    <button
                      type="button"
                      onClick={() => setExpanded(open ? null : entry.id)}
                      aria-expanded={open}
                      className="flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left transition hover:bg-white/[0.025]"
                    >
                      <span className="relative grid h-[30px] w-[30px] shrink-0 place-items-center">
                        {entry.actor_user_id ? (
                          <Avatar name={entry.actor_name} email={entry.actor_email} id={entry.actor_user_id} size={30} />
                        ) : (
                          <span className="grid h-[30px] w-[30px] place-items-center rounded-full bg-white/[0.06] text-slate-400"><Globe2 className="h-3.5 w-3.5" /></span>
                        )}
                        <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-ink-900 ${AREA_DOT[area] ?? "bg-slate-400"}`} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-sm text-slate-100">
                          {label}
                          {sensitive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-300/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                              <ShieldAlert className="h-3 w-3" /> Review
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">
                          <span className="capitalize">{area}</span> · {entry.actor_name ?? entry.actor_email ?? "System"}
                          {entry.target_type && <> · {entry.target_type}</>}
                          {entry.ip_address && <> · {entry.ip_address}</>}
                        </span>
                      </span>
                      <time className="shrink-0 text-[11px] text-slate-500" dateTime={entry.created_at} title={formatDate(entry.created_at, true)}>
                        {relativeTime(entry.created_at)}
                      </time>
                      <ChevronDown className={`h-4 w-4 shrink-0 text-slate-600 transition ${open ? "rotate-180" : ""}`} />
                    </button>
                    <AnimatePresence initial={false}>
                      {open && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                          <dl className="mb-3 ml-[42px] grid gap-x-6 gap-y-1.5 rounded-xl border border-white/[0.06] bg-black/20 p-3.5 text-xs sm:grid-cols-2">
                            {[
                              ["Action", entry.action],
                              ["When", formatDate(entry.created_at, true)],
                              ["Actor", entry.actor_email ?? entry.actor_user_id ?? "System"],
                              ["Target", entry.target_id ? `${entry.target_type ?? "item"} ${entry.target_id}` : "—"],
                              ...details.map(([key, value]) => [key.replace(/_/g, " "), typeof value === "string" ? value : JSON.stringify(value)]),
                            ].map(([key, value]) => (
                              <div key={key} className="flex min-w-0 gap-2">
                                <dt className="shrink-0 capitalize text-slate-500">{key}</dt>
                                <dd className="min-w-0 break-all font-mono text-slate-300">{value}</dd>
                              </div>
                            ))}
                          </dl>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
        {data && data.total > 0 && (
          <Pagination page={filters.page} pageSize={filters.page_size} total={data.total} noun="event" disabled={loading} onPageChange={(page) => setFilters({ ...filters, page })} />
        )}
      </section>
    </div>
  );
}
