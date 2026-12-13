export type PlanCode = "free" | "pro";

export type SubscriptionStatus =
  | "created"
  | "authenticated"
  | "active"
  | "pending"
  | "halted"
  | "paused"
  | "cancelled"
  | "completed"
  | "expired";

export type PaymentStatus = "created" | "authorized" | "captured" | "refunded" | "failed";
export type PaymentPurpose = "authorization" | "charge";
export type WebhookEventStatus = "processing" | "processed" | "ignored" | "failed";

export type Plan = {
  code: PlanCode;
  name: string;
  description: string;
  amount_paise: number;
  currency: string;
  interval: string | null;
  trial_days: number;
  daily_ai_question_limit: number;
  features: string[];
};

export type PlanList = { items: Plan[]; billing_enabled: boolean };

export type Subscription = {
  id: string;
  plan_code: PlanCode;
  status: SubscriptionStatus;
  provider_subscription_id: string;
  amount_paise: number;
  currency: string;
  is_trial: boolean;
  trial_end: string | null;
  starts_at: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  paid_through: string | null;
  access_until: string | null;
  cancel_at_period_end: boolean;
  cancelled_at: string | null;
  created_at: string;
};

export type BillingStatus = {
  plan: Plan;
  is_trial: boolean;
  access_until: string | null;
  subscription: Subscription | null;
  trial_eligible: boolean;
  can_checkout: boolean;
  can_cancel: boolean;
  billing_enabled: boolean;
};

export type CheckoutSession = {
  key_id: string;
  subscription_id: string;
  plan: Plan;
  amount_paise: number;
  currency: string;
  is_trial: boolean;
  trial_end: string | null;
  starts_at: string | null;
  expires_at: string | null;
  checkout_url: string | null;
  name: string;
  description: string;
  prefill: { name: string; email: string };
};

export type CheckoutResult = {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
};

export type Payment = {
  id: string;
  provider_payment_id: string;
  subscription_id: string | null;
  purpose: PaymentPurpose;
  status: PaymentStatus;
  amount_paise: number;
  amount_refunded_paise: number;
  currency: string;
  method: string | null;
  error_description: string | null;
  created_at: string;
  captured_at: string | null;
};

export type Page<T> = { items: T[]; page: number; page_size: number; total: number };

export type AdminSubscription = Subscription & {
  user_id: string;
  provider_customer_id: string | null;
  paid_count: number;
  last_event_at: string | null;
  last_synced_at: string | null;
  user_name: string | null;
  user_email: string | null;
};

export type WebhookEvent = {
  id: string;
  event_id: string;
  event_type: string;
  status: WebhookEventStatus;
  attempts: number;
  result: string | null;
  last_error: string | null;
  provider_created_at: string | null;
  received_at: string;
  processed_at: string | null;
};

export type ReconcileReport = { checked: number; updated: number; expired_checkouts: number; failed: number };
