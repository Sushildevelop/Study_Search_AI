import { apiRequest } from "@/lib/api/client";
import type {
  AdminSubscription,
  BillingStatus,
  CheckoutResult,
  CheckoutSession,
  Page,
  Payment,
  PlanCode,
  PlanList,
  ReconcileReport,
  SubscriptionStatus,
  WebhookEvent,
  WebhookEventStatus,
} from "./types";

export const billingApi = {
  plans: () => apiRequest<PlanList>("/billing/plans", { auth: false }),
  me: () => apiRequest<BillingStatus>("/billing/me"),
  checkout: (plan_code: PlanCode = "pro") => apiRequest<CheckoutSession>("/billing/checkout", { body: { plan_code } }),
  verify: (body: CheckoutResult) => apiRequest<BillingStatus>("/billing/checkout/verify", { body }),
  cancel: () => apiRequest<BillingStatus>("/billing/subscription/cancel", { method: "POST" }),
  payments: (page: number, page_size: number) =>
    apiRequest<Page<Payment>>("/billing/payments", { query: { page, page_size } }),
};

export type SubscriptionFilters = { page: number; page_size: number; status?: SubscriptionStatus; user_id?: string; q?: string };
export type WebhookFilters = { page: number; page_size: number; status?: WebhookEventStatus; event_type?: string };

export const adminBillingApi = {
  subscriptions: (filters: SubscriptionFilters) =>
    apiRequest<Page<AdminSubscription>>("/admin/billing/subscriptions", { query: filters }),
  subscription: (id: string) => apiRequest<AdminSubscription>(`/admin/billing/subscriptions/${encodeURIComponent(id)}`),
  sync: (id: string) =>
    apiRequest<AdminSubscription>(`/admin/billing/subscriptions/${encodeURIComponent(id)}/sync`, { method: "POST" }),
  reconcile: () => apiRequest<ReconcileReport>("/admin/billing/reconcile", { method: "POST" }),
  webhookEvents: (filters: WebhookFilters) =>
    apiRequest<Page<WebhookEvent>>("/admin/billing/webhook-events", { query: filters }),
  replay: (eventId: string) =>
    apiRequest<WebhookEvent>(`/admin/billing/webhook-events/${encodeURIComponent(eventId)}/replay`, { method: "POST" }),
};
