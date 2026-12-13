import { parseDate } from "@/lib/billing/format";
import type { Comparison } from "./types";

const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("en-IN");

/** 950 → "950", 12,400 → "12.4K", 1,24,000 → "1.2L" (Indian grouping, as admins read revenue). */
export function formatCompact(value: number): string {
  return Math.abs(value) < 10_000 ? whole.format(value) : compact.format(value);
}

export function formatCount(value: number): string {
  return whole.format(value);
}

/** Money in paise → "₹1,200" or, from ₹1 lakh up, "₹1.2L". */
export function formatMoneyCompact(paise: number, currency = "INR"): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    notation: Math.abs(rupees) >= 100_000 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(rupees) >= 100_000 || Number.isInteger(rupees) ? 1 : 2,
    minimumFractionDigits: 0,
  }).format(rupees);
}

export function formatPercent(ratio: number | null, digits = 1): string {
  return ratio === null ? "—" : `${(ratio * 100).toFixed(digits).replace(/\.0$/, "")}%`;
}

export type Change = { pct: number | null; direction: "up" | "down" | "flat" };

/** Change against the previous range. `pct` is null when there is nothing to compare against. */
export function change({ current, previous }: Comparison): Change {
  if (current === previous) return { pct: current === 0 ? null : 0, direction: "flat" };
  const direction = current > previous ? "up" : "down";
  if (previous === 0) return { pct: null, direction };
  return { pct: ((current - previous) / previous) * 100, direction };
}

export function formatChange(value: Change): string {
  if (value.pct === null) return value.direction === "flat" ? "No activity" : "New";
  const rounded = Math.abs(value.pct) >= 10 ? Math.round(value.pct) : Math.round(value.pct * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  const date = parseDate(iso);
  if (!date) return "—";
  const seconds = Math.round((now - date.getTime()) / 1000);
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** "2026-10-30" (UTC day) → "30 Oct". */
export function dayLabel(isoDay: string, withWeekday = false): string {
  const date = new Date(`${isoDay}T00:00:00Z`);
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    ...(withWeekday ? { weekday: "short" } : {}),
  });
}

/** "billing.subscription_cancelled" → { area: "billing", label: "Subscription cancelled" }. */
export function describeAction(action: string): { area: string; label: string } {
  const [area, ...rest] = action.split(".");
  const raw = (rest.length ? rest.join(" ") : area).replace(/[_.]+/g, " ").trim();
  return { area: rest.length ? area : "system", label: raw.charAt(0).toUpperCase() + raw.slice(1) };
}

export function initials(name: string | null, email: string | null): string {
  const source = (name || email || "?").trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[1][0] : "")).toUpperCase();
}
