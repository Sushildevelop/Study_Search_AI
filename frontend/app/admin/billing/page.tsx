"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CreditCard, RefreshCw, RotateCcw, Search, Webhook, X } from "lucide-react";
import { StatusPill } from "@/components/billing/status-pill";
import { PageHeader } from "@/components/layout/page-header";
import { Avatar } from "@/components/dashboard/primitives";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { errorMessage } from "@/lib/api/errors";
import { adminBillingApi, type SubscriptionFilters, type WebhookFilters } from "@/lib/billing/api";
import { formatDate, formatMoney, SUBSCRIPTION_STATUS } from "@/lib/billing/format";
import type { AdminSubscription, Page, SubscriptionStatus, WebhookEvent, WebhookEventStatus } from "@/lib/billing/types";

type Tab = "subscriptions" | "webhooks";

const PAGE_SIZE = 25;
const WEBHOOK_STATUS: Record<WebhookEventStatus, { label: string; tone: "emerald" | "slate" | "rose" | "amber" }> = {
  processed: { label: "Processed", tone: "emerald" },
  ignored: { label: "Ignored", tone: "slate" },
  failed: { label: "Failed", tone: "rose" },
  processing: { label: "Processing", tone: "amber" },
};

export default function AdminBillingPage() {
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => (params.get("tab") === "webhooks" ? "webhooks" : "subscriptions"));
  const [reconciling, setReconciling] = useState(false);
  const [banner, setBanner] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const reconcile = async () => {
    setReconciling(true);
    setBanner(null);
    try {
      const report = await adminBillingApi.reconcile();
      setBanner({
        tone: report.failed ? "error" : "success",
        message: `Reconcile finished: ${report.checked} checked, ${report.updated} updated, ${report.expired_checkouts} expired checkouts closed, ${report.failed} failed.`,
      });
      setReloadKey((value) => value + 1);
    } catch (err) {
      setBanner({ tone: "error", message: errorMessage(err) });
    } finally {
      setReconciling(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-7 sm:px-8 sm:py-9">
      <div>
        <PageHeader
          eyebrow="Administration"
          title="Billing"
          description="Razorpay subscriptions and webhook deliveries. Sync pulls the latest state from Razorpay."
          actions={
            <Button variant="secondary" onClick={() => void reconcile()} loading={reconciling}>
              {!reconciling && <RefreshCw className="h-4 w-4" />} Run reconcile
            </Button>
          }
        />

        {banner && (
          <div className="mt-5">
            <Alert tone={banner.tone}>{banner.message}</Alert>
          </div>
        )}

        <div className="mt-6 inline-flex app-card rounded-2xl border border-white/8 bg-white/[0.03] p-1" role="tablist">
          {(
            [
              ["subscriptions", "Subscriptions", CreditCard],
              ["webhooks", "Webhook events", Webhook],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={`relative flex items-center gap-2 rounded-xl px-4 py-2 text-sm transition ${tab === value ? "text-cyan-100" : "text-slate-500 hover:text-slate-300"}`}
            >
              {tab === value && <motion.span layoutId="billing-tab" className="absolute inset-0 rounded-xl bg-cyan-300/10 ring-1 ring-cyan-300/15" transition={{ type: "spring", stiffness: 400, damping: 34 }} />}
              <Icon className="relative h-4 w-4" />
              <span className="relative">{label}</span>
            </button>
          ))}
        </div>

        <AnimatePresence mode="wait">
          <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
            {tab === "subscriptions" ? <SubscriptionsPanel reloadKey={reloadKey} /> : <WebhooksPanel reloadKey={reloadKey} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function usePaged<T, F extends { page: number }>(fetcher: (filters: F) => Promise<Page<T>>, filters: F, reloadKey: number) {
  const [data, setData] = useState<Page<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fetcher(filters));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [fetcher, filters]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  return { data, setData, loading, error, setError, reload: load };
}

function SubscriptionsPanel({ reloadKey }: { reloadKey: number }) {
  const [filters, setFilters] = useState<SubscriptionFilters>({ page: 1, page_size: PAGE_SIZE });
  const [userSearch, setUserSearch] = useState("");
  const [selected, setSelected] = useState<AdminSubscription | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const { data, setData, loading, error, setError } = usePaged(adminBillingApi.subscriptions, filters, reloadKey);

  useEffect(() => {
    const timer = setTimeout(() => {
      const value = userSearch.trim() || undefined;
      setFilters((current) => (current.q === value ? current : { ...current, q: value, page: 1 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [userSearch]);

  const sync = async (subscription: AdminSubscription) => {
    setSyncingId(subscription.id);
    try {
      const updated = await adminBillingApi.sync(subscription.id);
      setData((current) => current && { ...current, items: current.items.map((item) => (item.id === updated.id ? updated : item)) });
      setSelected((current) => (current?.id === updated.id ? updated : current));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSyncingId(null);
    }
  };

  return (
    <section className="mt-4 overflow-hidden app-card rounded-2xl border border-white/8 bg-white/[0.03]">
      <div className="flex flex-col gap-3 border-b border-white/8 p-4 sm:flex-row">
        <label className="flex flex-1 items-center gap-2 rounded-xl border border-white/8 bg-black/10 px-3">
          <Search className="h-4 w-4 text-slate-600" />
          <span className="sr-only">Search subscriptions</span>
          <input
            value={userSearch}
            onChange={(event) => setUserSearch(event.target.value)}
            placeholder="Search by customer email, name or Razorpay ID"
            maxLength={120}
            className="w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-slate-700"
          />
        </label>
        <select
          aria-label="Status"
          value={filters.status ?? ""}
          onChange={(event) => setFilters({ ...filters, status: (event.target.value || undefined) as SubscriptionStatus | undefined, page: 1 })}
          className="rounded-xl border border-white/8 bg-black/10 px-3 py-2 text-sm text-slate-300 outline-none"
        >
          <option value="" className="bg-slate-900">All statuses</option>
          {Object.entries(SUBSCRIPTION_STATUS).map(([value, meta]) => (
            <option key={value} value={value} className="bg-slate-900">
              {meta.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="p-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[1120px] text-left text-sm">
          <thead className="bg-black/10 text-xs uppercase tracking-wider text-slate-600">
            <tr>
              <th className="px-5 py-4">Customer</th>
              <th className="px-5 py-4">Subscription</th>
              <th className="px-5 py-4">Status</th>
              <th className="px-5 py-4">Amount</th>
              <th className="px-5 py-4">Paid cycles</th>
              <th className="px-5 py-4">Access until</th>
              <th className="px-5 py-4">Created</th>
              <th className="px-5 py-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            {data?.items.map((sub) => (
              <tr key={sub.id} className="cursor-pointer border-t border-white/6 transition hover:bg-white/[0.02]" onClick={() => setSelected(sub)}>
                <td className="px-5 py-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={sub.user_name} email={sub.user_email} id={sub.user_id} size={30} />
                    <div className="min-w-0">
                      <div className="truncate text-slate-200">{sub.user_name ?? "Deleted account"}</div>
                      <div className="truncate text-xs text-slate-500">{sub.user_email ?? sub.user_id}</div>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-4">
                  <div className="font-mono text-xs text-slate-200">{sub.provider_subscription_id}</div>
                  <div className="mt-0.5 text-[11px] capitalize text-slate-600">{sub.plan_code} plan</div>
                </td>
                <td className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusPill {...SUBSCRIPTION_STATUS[sub.status]} />
                    {sub.is_trial && <span className="rounded-full bg-cyan-300/10 px-2 py-0.5 text-[10px] text-cyan-200">trial</span>}
                    {sub.cancel_at_period_end && <span className="rounded-full bg-amber-300/10 px-2 py-0.5 text-[10px] text-amber-200">cancels</span>}
                  </div>
                </td>
                <td className="px-5 py-4 tabular-nums text-slate-300">{formatMoney(sub.amount_paise, sub.currency)}</td>
                <td className="px-5 py-4 tabular-nums text-slate-400">{sub.paid_count}</td>
                <td className="px-5 py-4 text-slate-400">{formatDate(sub.access_until, true)}</td>
                <td className="px-5 py-4 text-slate-500">{formatDate(sub.created_at)}</td>
                <td className="px-5 py-4 text-right">
                  <Button
                    variant="ghost"
                    className="text-xs"
                    loading={syncingId === sub.id}
                    onClick={(event) => {
                      event.stopPropagation();
                      void sync(sub);
                    }}
                  >
                    {syncingId !== sub.id && <RefreshCw className="h-3.5 w-3.5" />} Sync
                  </Button>
                </td>
              </tr>
            ))}
            {data && data.items.length === 0 && <EmptyRow colSpan={8} text="No subscriptions match these filters." />}
            {!data && loading && <EmptyRow colSpan={8} text="Loading subscriptions…" />}
          </tbody>
        </table>
      </div>
      <Pagination page={filters.page} pageSize={filters.page_size} total={data?.total ?? null} noun="subscription" disabled={loading} onPageChange={(page) => setFilters({ ...filters, page })} />

      <SubscriptionDrawer subscription={selected} syncing={syncingId === selected?.id} onSync={(sub) => void sync(sub)} onClose={() => setSelected(null)} />
    </section>
  );
}

function SubscriptionDrawer({
  subscription,
  syncing,
  onSync,
  onClose,
}: {
  subscription: AdminSubscription | null;
  syncing: boolean;
  onSync: (subscription: AdminSubscription) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!subscription) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [subscription, onClose]);

  const rows: [string, string][] = subscription
    ? [
        ["Local ID", subscription.id],
        ["Razorpay ID", subscription.provider_subscription_id],
        ["Customer", subscription.user_name ? `${subscription.user_name} (${subscription.user_email})` : "Deleted account"],
        ["User ID", subscription.user_id],
        ["Customer ID", subscription.provider_customer_id ?? "—"],
        ["Plan", subscription.plan_code],
        ["Amount", formatMoney(subscription.amount_paise, subscription.currency)],
        ["Trial", subscription.is_trial ? `Yes, ends ${formatDate(subscription.trial_end, true)}` : "No"],
        ["Scheduled start", formatDate(subscription.starts_at, true)],
        ["Current period", subscription.current_period_start ? `${formatDate(subscription.current_period_start)} – ${formatDate(subscription.current_period_end)}` : "—"],
        ["Paid cycles", String(subscription.paid_count)],
        ["Paid through", formatDate(subscription.paid_through, true)],
        ["Access until", formatDate(subscription.access_until, true)],
        ["Cancel at period end", subscription.cancel_at_period_end ? "Yes" : "No"],
        ["Cancelled at", formatDate(subscription.cancelled_at, true)],
        ["Last webhook", formatDate(subscription.last_event_at, true)],
        ["Last synced", formatDate(subscription.last_synced_at, true)],
        ["Created", formatDate(subscription.created_at, true)],
      ]
    : [];

  return (
    <AnimatePresence>
      {subscription && (
        <>
          <motion.div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} aria-hidden />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Subscription details"
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-white/10 bg-[var(--app-pop,#0a1422)] shadow-2xl"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 340, damping: 36 }}
          >
            <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
              <div>
                <div className="text-xs uppercase tracking-[.16em] text-slate-600">Subscription</div>
                <div className="mt-1 flex items-center gap-2">
                  <StatusPill {...SUBSCRIPTION_STATUS[subscription.status]} />
                </div>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-white/[0.06] hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="flex-1 overflow-y-auto px-5 py-3">
              {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 border-b border-white/[0.05] py-2.5 text-sm last:border-0">
                  <dt className="shrink-0 text-slate-500">{label}</dt>
                  <dd className="break-all text-right font-mono text-xs leading-5 text-slate-200">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="border-t border-white/8 p-4">
              <Button fullWidth onClick={() => onSync(subscription)} loading={syncing}>
                {!syncing && <RefreshCw className="h-4 w-4" />} Sync from Razorpay
              </Button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function WebhooksPanel({ reloadKey }: { reloadKey: number }) {
  const [filters, setFilters] = useState<WebhookFilters>({ page: 1, page_size: PAGE_SIZE });
  const [typeSearch, setTypeSearch] = useState("");
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const { data, setData, loading, error, setError } = usePaged(adminBillingApi.webhookEvents, filters, reloadKey);

  useEffect(() => {
    const timer = setTimeout(() => {
      const value = typeSearch.trim() || undefined;
      setFilters((current) => (current.event_type === value ? current : { ...current, event_type: value, page: 1 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [typeSearch]);

  const replay = async (event: WebhookEvent) => {
    if (!window.confirm(`Re-process ${event.event_type} (${event.event_id})? Handlers are idempotent, so this is safe.`)) return;
    setReplayingId(event.event_id);
    try {
      const updated = await adminBillingApi.replay(event.event_id);
      setData((current) => current && { ...current, items: current.items.map((item) => (item.id === updated.id ? updated : item)) });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setReplayingId(null);
    }
  };

  return (
    <section className="mt-4 overflow-hidden app-card rounded-2xl border border-white/8 bg-white/[0.03]">
      <div className="flex flex-col gap-3 border-b border-white/8 p-4 sm:flex-row">
        <label className="flex flex-1 items-center gap-2 rounded-xl border border-white/8 bg-black/10 px-3">
          <Search className="h-4 w-4 text-slate-600" />
          <span className="sr-only">Filter by event type</span>
          <input
            value={typeSearch}
            onChange={(event) => setTypeSearch(event.target.value)}
            placeholder="Event type, e.g. subscription.charged"
            maxLength={64}
            className="w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-slate-700"
          />
        </label>
        <select
          aria-label="Status"
          value={filters.status ?? ""}
          onChange={(event) => setFilters({ ...filters, status: (event.target.value || undefined) as WebhookEventStatus | undefined, page: 1 })}
          className="rounded-xl border border-white/8 bg-black/10 px-3 py-2 text-sm text-slate-300 outline-none"
        >
          <option value="" className="bg-slate-900">All statuses</option>
          {Object.entries(WEBHOOK_STATUS).map(([value, meta]) => (
            <option key={value} value={value} className="bg-slate-900">
              {meta.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="p-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-black/10 text-xs uppercase tracking-wider text-slate-600">
            <tr>
              <th className="px-5 py-4">Event</th>
              <th className="px-5 py-4">Status</th>
              <th className="px-5 py-4">Attempts</th>
              <th className="px-5 py-4">Received</th>
              <th className="px-5 py-4">Result</th>
              <th className="px-5 py-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            {data?.items.map((event) => {
              const note = event.last_error ?? event.result;
              const open = expanded === event.id;
              return (
                <tr key={event.id} className="border-t border-white/6 align-top">
                  <td className="px-5 py-4">
                    <div className="font-medium text-slate-200">{event.event_type}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-600">{event.event_id}</div>
                  </td>
                  <td className="px-5 py-4">
                    <StatusPill {...WEBHOOK_STATUS[event.status]} />
                  </td>
                  <td className="px-5 py-4 tabular-nums text-slate-400">{event.attempts}</td>
                  <td className="px-5 py-4 text-slate-500">{formatDate(event.received_at, true)}</td>
                  <td className="max-w-[320px] px-5 py-4">
                    {note ? (
                      <button
                        type="button"
                        onClick={() => setExpanded(open ? null : event.id)}
                        className={`text-left text-xs leading-5 ${event.last_error ? "text-rose-300/80" : "text-slate-500"} ${open ? "whitespace-pre-wrap break-words" : "line-clamp-2"}`}
                      >
                        {note}
                      </button>
                    ) : (
                      <span className="text-xs text-slate-700">—</span>
                    )}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Button variant="ghost" className="text-xs" loading={replayingId === event.event_id} onClick={() => void replay(event)}>
                      {replayingId !== event.event_id && <RotateCcw className="h-3.5 w-3.5" />} Replay
                    </Button>
                  </td>
                </tr>
              );
            })}
            {data && data.items.length === 0 && <EmptyRow colSpan={6} text="No webhook events match these filters." />}
            {!data && loading && <EmptyRow colSpan={6} text="Loading webhook events…" />}
          </tbody>
        </table>
      </div>
      <Pagination page={filters.page} pageSize={filters.page_size} total={data?.total ?? null} noun="event" disabled={loading} onPageChange={(page) => setFilters({ ...filters, page })} />
    </section>
  );
}

function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-5 py-12 text-center text-slate-500">
        {text}
      </td>
    </tr>
  );
}
