import type { Comparison } from "@/lib/admin/types";
import type { UserStatus } from "@/lib/auth/types";
import type { ChatLanguage } from "@/lib/chat/types";
import type { LanguageCount, TopicCount } from "@/lib/usage/types";

export type StaffRange = "7d" | "30d";
export type Resolution = "resolved" | "dismissed";
export type ReviewFilter = "open" | "resolved" | "dismissed" | "all";

export type ReviewItem = {
  id: string;
  value: "positive" | "negative";
  reason: string | null;
  comment: string | null;
  created_at: string;
  learner_id: string;
  learner_name: string | null;
  learner_email: string | null;
  message_id: string;
  question: string;
  answer: string;
  grounded: boolean;
  language: ChatLanguage;
  sources: { index: number; book_name: string; chapter_name: string | null; page_number: number | null }[];
  resolution: Resolution | null;
  review_note: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
};

export type ReviewList = { items: ReviewItem[]; page: number; page_size: number; total: number; open_total: number };

export type QualityDay = { date: string; questions: number; answers: number; grounded: number; negative_feedback: number };

export type StaffOverview = {
  generated_at: string;
  range: StaffRange;
  range_start: string;
  questions: Comparison;
  learners: Comparison;
  grounded_rate: { current: number | null; previous: number | null };
  avg_latency_ms: number | null;
  open_reviews: number;
  resolved_reviews: number;
  learners_at_limit_today: number;
  series: QualityDay[];
  topics: TopicCount[];
  languages: LanguageCount[];
  review_preview: ReviewItem[];
  ingestion: {
    jobs: Record<"pending" | "processing" | "completed" | "failed" | "cancelled", number>;
    recent_failures: { id: string; book_name: string | null; error: string | null; attempts: number; updated_at: string }[];
  };
};

export type LearnerRow = {
  user_id: string;
  name: string;
  email: string;
  status: UserStatus;
  plan: "free" | "pro";
  joined_at: string;
  questions_7d: number;
  questions_30d: number;
  last_active_at: string | null;
};

export type LearnerList = { items: LearnerRow[]; page: number; page_size: number; total: number };
