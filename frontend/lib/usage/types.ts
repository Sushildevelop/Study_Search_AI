import type { Comparison } from "@/lib/admin/types";
import type { ChatLanguage } from "@/lib/chat/types";

export type UsageStatus = { used: number; limit: number; remaining: number; reset_at: string };

export type TopicCount = { book: string; chapter: string | null; questions: number };
export type LanguageCount = { language: ChatLanguage; answers: number };

export type LearningInsights = {
  generated_at: string;
  streak: { current: number; longest: number; active_today: boolean };
  questions_total: number;
  week: Comparison;
  chats_total: number;
  explainers_total: number;
  grounded_rate: number | null;
  /** The last 84 days, oldest first (UTC days). */
  activity: { date: string; questions: number }[];
  topics: TopicCount[];
  languages: LanguageCount[];
  recent_sessions: { id: string; title: string; last_message_at: string | null }[];
};
