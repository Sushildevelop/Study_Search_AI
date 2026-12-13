import type { UserStatus } from "@/lib/auth/types";
import type { PaymentPurpose, PaymentStatus, PlanCode, SubscriptionStatus } from "@/lib/billing/types";
import type { ReviewItem } from "@/lib/staff/types";
import type { LearningInsights, UsageStatus } from "@/lib/usage/types";

/** `GET /admin/learners/{id}/workspace`: one learner's dashboard, as that learner sees it. */
export type LearnerWorkspace = {
  learner: {
    user_id: string;
    name: string;
    email: string;
    status: UserStatus;
    plan: "free" | "pro";
    language: string;
    email_verified: boolean;
    joined_at: string;
    last_login_at: string | null;
  };
  insights: LearningInsights;
  usage: UsageStatus;
};

export type DashboardRange = "7d" | "30d" | "90d";

/** A value for the selected range and for the same-length range before it. */
export type Comparison = { current: number; previous: number };

export type UsersSummary = {
  total: number;
  customers: number;
  staff: number;
  admins: number;
  active: number;
  suspended: number;
  unverified: number;
  new: Comparison;
};

export type EngagementSummary = {
  questions: Comparison;
  learners: Comparison;
  chat_sessions: number;
  answers: number;
  grounded_rate: number | null;
  avg_latency_ms: number | null;
  feedback_positive: number;
  feedback_negative: number;
};

export type RevenueSummary = {
  currency: string;
  mrr_paise: number;
  revenue: Comparison;
  refunds_paise: number;
  paying: number;
  trialing: number;
  cancelling: number;
  at_risk: number;
  new_subscriptions: Comparison;
  cancellations: number;
  conversion_rate: number | null;
  arpu_paise: number | null;
};

export type DailyPoint = {
  date: string;
  signups: number;
  questions: number;
  learners: number;
  revenue_paise: number;
  new_subscriptions: number;
};

type UserRef = { user_id: string; name: string | null; email: string | null };

export type SubscriptionRow = UserRef & {
  id: string;
  plan_code: PlanCode;
  status: SubscriptionStatus;
  amount_paise: number;
  currency: string;
  is_trial: boolean;
  cancel_at_period_end: boolean;
  trial_end: string | null;
  current_period_end: string | null;
  access_until: string | null;
  created_at: string;
};

export type PaymentRow = UserRef & {
  id: string;
  status: PaymentStatus;
  purpose: PaymentPurpose;
  amount_paise: number;
  amount_refunded_paise: number;
  currency: string;
  method: string | null;
  created_at: string;
};

export type TopLearner = UserRef & { questions: number };

export type KnowledgeSummary = {
  books: number;
  active_books: number;
  documents: number;
  indexed_documents: number;
  chunks: number;
  jobs: Record<"pending" | "processing" | "completed" | "failed" | "cancelled", number>;
};

export type AttentionItem = {
  key: string;
  label: string;
  count: number;
  severity: "info" | "warning" | "critical";
  href: string;
};

export type AuditEntry = {
  id: string;
  action: string;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  target_type: string | null;
  target_id: string | null;
  ip_address: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type ServiceHealth = { name: "mongodb" | "redis" | "qdrant"; status: "ok" | "error"; latency_ms: number | null };

export type AdminDashboard = {
  generated_at: string;
  range: DashboardRange;
  range_start: string;
  users: UsersSummary;
  engagement: EngagementSummary;
  revenue: RevenueSummary;
  subscription_statuses: { status: SubscriptionStatus; count: number }[];
  series: DailyPoint[];
  recent_subscriptions: SubscriptionRow[];
  recent_payments: PaymentRow[];
  top_learners: TopLearner[];
  knowledge: KnowledgeSummary;
  attention: AttentionItem[];
  recent_activity: AuditEntry[];
  health: ServiceHealth[];
};

export type NCERTBook = {
  id: string;
  name: string;
  code: string;
  class_level: number;
  subject: string;
  language: string;
  version: string;
  status: "active" | "inactive" | "archived";
  is_current_version: boolean;
};

export type NewBook = {
  name: string;
  code: string;
  class_level: number;
  subject: string;
  language: "en" | "hi";
  version: string;
  edition?: string;
  description?: string;
};

export type IngestionStatus = "pending" | "processing" | "completed" | "failed" | "cancelled";

export type IngestionJob = {
  id: string;
  book_id: string;
  book_name: string | null;
  document_id: string | null;
  filename: string | null;
  status: IngestionStatus;
  progress_percent: number;
  pages_processed: number;
  chunks_created: number;
  chunks_embedded: number;
  attempts: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

/** `GET /admin/staff-members`: staff accounts with how much review work each has done. */
export type StaffMemberRow = {
  user_id: string;
  name: string;
  email: string;
  status: UserStatus;
  joined_at: string;
  last_login_at: string | null;
  reviews_7d: number;
  reviews_30d: number;
  reviews_total: number;
  last_review_at: string | null;
};

export type StaffMemberList = { items: StaffMemberRow[]; page: number; page_size: number; total: number };

/** `GET /admin/staff-members/{id}/workspace`: one staff member's review work, read-only. */
export type StaffWorkspace = {
  member: {
    user_id: string;
    name: string;
    email: string;
    status: UserStatus;
    email_verified: boolean;
    must_change_password: boolean;
    joined_at: string;
    last_login_at: string | null;
  };
  stats: {
    reviews_total: number;
    resolved_total: number;
    dismissed_total: number;
    week: Comparison;
    avg_review_hours: number | null;
    last_review_at: string | null;
    streak: LearningInsights["streak"];
    open_queue: number;
  };
  activity: LearningInsights["activity"];
  recent_reviews: ReviewItem[];
  recent_actions: AuditEntry[];
};
