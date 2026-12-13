"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { AlertOctagon, AlertTriangle, ArrowRight, CheckCircle2, ChevronRight, CreditCard, Crown, Info, ReceiptIndianRupee, ScrollText, Users } from "lucide-react";
import { StatusPill } from "@/components/billing/status-pill";
import { describeAction, formatCompact, relativeTime } from "@/lib/admin/format";
import type { AdminDashboard, AttentionItem } from "@/lib/admin/types";
import { formatDate, formatMoney, PAYMENT_STATUS, SUBSCRIPTION_STATUS } from "@/lib/billing/format";
import { Avatar, Empty, Panel, PersonCell } from "@/components/dashboard/primitives";

const row = {
  hidden: { opacity: 0, x: -6 },
  show: (index: number) => ({ opacity: 1, x: 0, transition: { delay: 0.2 + index * 0.04, duration: 0.35 } }),
};

function ViewAll({ href, label = "View all" }: { href: string; label?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-white/[0.05] hover:text-white">
      {label} <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

function renewalText(sub: AdminDashboard["recent_subscriptions"][number]): string {
  if (sub.status === "authenticated" && sub.is_trial) return `Trial ends ${formatDate(sub.trial_end)}`;
  if (sub.status === "active" && sub.cancel_at_period_end) return `Ends ${formatDate(sub.access_until)}`;
  if (sub.status === "active") return `Renews ${formatDate(sub.current_period_end)}`;
  if (sub.access_until) return `Access until ${formatDate(sub.access_until)}`;
  return "—";
}

export function RecentSubscriptions({ data }: { data: AdminDashboard }) {
  const items = data.recent_subscriptions;
  return (
    <Panel eyebrow="Billing" title="Latest subscriptions" action={<ViewAll href="/admin/billing" />} flush>
      {items.length === 0 ? (
        <div className="px-5 pb-6 sm:px-6">
          <Empty icon={<CreditCard className="h-5 w-5" />} title="No subscriptions yet" detail="Completed checkouts appear here as soon as Razorpay confirms them." />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
              <tr className="border-y border-white/[0.06] bg-black/10">
                <th className="px-6 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Next</th>
                <th className="px-6 py-3 text-right font-medium">Started</th>
              </tr>
            </thead>
            <tbody>
              {items.map((sub, index) => (
                <motion.tr key={sub.id} custom={index} variants={row} initial="hidden" animate="show" className="border-b border-white/[0.04] transition last:border-0 hover:bg-white/[0.025]">
                  <td className="px-6 py-3.5">
                    <PersonCell name={sub.name} email={sub.email} id={sub.user_id} />
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill {...SUBSCRIPTION_STATUS[sub.status]} pulse={sub.status === "active" && !sub.cancel_at_period_end} />
                      {sub.is_trial && <span className="rounded-full bg-cyan-300/10 px-2 py-0.5 text-[10px] font-medium text-cyan-200">Trial</span>}
                      {sub.cancel_at_period_end && <span className="rounded-full bg-amber-300/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">Cancels</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 tabular-nums text-slate-200">
                    {formatMoney(sub.amount_paise, sub.currency)}
                    <span className="text-xs text-slate-500"> /mo</span>
                  </td>
                  <td className="px-4 py-3.5 text-slate-400">{renewalText(sub)}</td>
                  <td className="px-6 py-3.5 text-right text-xs text-slate-500" title={formatDate(sub.created_at, true)}>
                    {relativeTime(sub.created_at)}
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export function RecentPayments({ data }: { data: AdminDashboard }) {
  const items = data.recent_payments;
  return (
    <Panel eyebrow="Payments" title="Recent charges">
      {items.length === 0 ? (
        <Empty icon={<ReceiptIndianRupee className="h-5 w-5" />} title="No charges yet" />
      ) : (
        <ul className="-my-1">
          {items.map((payment, index) => {
            const net = payment.amount_paise - payment.amount_refunded_paise;
            return (
              <motion.li key={payment.id} custom={index} variants={row} initial="hidden" animate="show" className="flex items-center gap-3 border-b border-white/[0.05] py-2.5 last:border-0">
                <Avatar name={payment.name} email={payment.email} id={payment.user_id} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-slate-200">{payment.name ?? payment.email ?? "Deleted account"}</div>
                  <div className="text-[11px] text-slate-500">
                    {relativeTime(payment.created_at)}
                    {payment.method && <span className="uppercase"> · {payment.method}</span>}
                  </div>
                </div>
                <div className="text-right">
                  <div className={`text-sm font-medium tabular-nums ${payment.status === "failed" ? "text-slate-500 line-through" : "text-white"}`}>
                    {formatMoney(payment.status === "refunded" ? net : payment.amount_paise, payment.currency)}
                  </div>
                  <div className="mt-0.5">
                    <StatusPill {...PAYMENT_STATUS[payment.status]} />
                  </div>
                </div>
              </motion.li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export function TopLearners({ data }: { data: AdminDashboard }) {
  const items = data.top_learners;
  const max = Math.max(1, ...items.map((item) => item.questions));
  return (
    <Panel eyebrow="Engagement" title="Most active learners" action={<ViewAll href="/admin/users" label="All users" />}>
      {items.length === 0 ? (
        <Empty icon={<Users className="h-5 w-5" />} title="No questions asked in this range" />
      ) : (
        <ol className="space-y-3">
          {items.map((learner, index) => (
            <li key={learner.user_id} className="flex items-center gap-3">
              <span className={`w-5 text-center text-xs font-semibold tabular-nums ${index === 0 ? "text-amber-300" : "text-slate-500"}`}>
                {index === 0 ? <Crown className="mx-auto h-4 w-4" aria-label="First" /> : index + 1}
              </span>
              <Avatar name={learner.name} email={learner.email} id={learner.user_id} size={30} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm text-slate-200">{learner.name ?? learner.email ?? "Deleted account"}</span>
                  <span className="shrink-0 text-xs tabular-nums text-slate-400">{formatCompact(learner.questions)} questions</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-indigo-400/10">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-fuchsia-300"
                    initial={{ width: 0 }}
                    animate={{ width: `${(learner.questions / max) * 100}%` }}
                    transition={{ duration: 0.9, delay: 0.25 + index * 0.08, ease: [0.16, 1, 0.3, 1] }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

const SEVERITY: Record<AttentionItem["severity"], { icon: typeof Info; box: string; label: string }> = {
  critical: { icon: AlertOctagon, box: "bg-rose-400/10 text-rose-300 ring-rose-300/20", label: "Critical" },
  warning: { icon: AlertTriangle, box: "bg-amber-300/10 text-amber-200 ring-amber-300/20", label: "Warning" },
  info: { icon: Info, box: "bg-sky-300/10 text-sky-200 ring-sky-300/20", label: "Info" },
};

export function AttentionQueue({ data }: { data: AdminDashboard }) {
  const items = data.attention;
  return (
    <Panel eyebrow="Operations" title="Needs attention">
      {items.length === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-300/10 bg-emerald-300/[0.04] p-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-300/10 text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div>
            <div className="text-sm font-medium text-emerald-100">All clear</div>
            <div className="text-xs text-slate-400">No failed webhooks, renewals, payments or ingestion jobs.</div>
          </div>
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((item, index) => {
            const { icon: Icon, box, label } = SEVERITY[item.severity];
            return (
              <motion.li key={item.key} custom={index} variants={row} initial="hidden" animate="show">
                <Link href={item.href} className="group flex items-center gap-3 rounded-xl border border-white/[0.05] bg-black/10 p-3 transition hover:border-white/10 hover:bg-white/[0.03]">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ring-1 ${box}`}>
                    <Icon className="h-4 w-4" aria-label={label} />
                  </span>
                  <span className="min-w-0 flex-1 text-sm text-slate-300">{item.label}</span>
                  <span className="text-base font-semibold tabular-nums text-white">{formatCompact(item.count)}</span>
                  <ChevronRight className="h-4 w-4 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-slate-300" />
                </Link>
              </motion.li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

const AREA_DOT: Record<string, string> = {
  billing: "bg-emerald-300",
  auth: "bg-sky-300",
  admin: "bg-indigo-300",
  user: "bg-fuchsia-300",
};

export function RecentActivity({ data }: { data: AdminDashboard }) {
  const items = data.recent_activity;
  return (
    <Panel eyebrow="Audit" title="Recent activity" action={<ViewAll href="/admin/audit" />}>
      {items.length === 0 ? (
        <Empty icon={<ScrollText className="h-5 w-5" />} title="No audit events yet" />
      ) : (
        <ol className="relative">
          <span aria-hidden className="absolute bottom-3 left-[5px] top-3 w-px bg-gradient-to-b from-white/15 via-white/[0.06] to-transparent" />
          {items.map((entry, index) => {
            const { area, label } = describeAction(entry.action);
            return (
              <motion.li key={entry.id} custom={index} variants={row} initial="hidden" animate="show" className="relative flex gap-3 py-2">
                <span className={`relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full ring-[3px] ring-ink-900 ${AREA_DOT[area] ?? "bg-slate-400"}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-slate-200">{label}</div>
                  <div className="mt-0.5 truncate text-xs text-slate-500">
                    <span className="capitalize">{area}</span> · {entry.actor_name ?? entry.actor_email ?? "System"}
                    {entry.target_type && <> · {entry.target_type}</>}
                  </div>
                </div>
                <time className="shrink-0 text-[11px] text-slate-500" dateTime={entry.created_at}>
                  {relativeTime(entry.created_at)}
                </time>
              </motion.li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
