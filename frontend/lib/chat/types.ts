import type { UsageStatus } from "@/lib/usage/types";

export type ChatLanguage = "auto" | "en" | "hi" | "hinglish";

export type ChatSession = {
  id: string;
  title: string;
  language: ChatLanguage;
  class_level: number | null;
  subject: string | null;
  status: "active" | "archived";
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Citation = {
  /** The [n] used in the answer text; 0 on answers saved before numbering existed. */
  index: number;
  chunk_id: string;
  book_name: string;
  chapter_name: string | null;
  section_name: string | null;
  page_number: number | null;
  page_end: number | null;
  score: number;
  excerpt: string | null;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "pending" | "completed" | "failed";
  sequence: number;
  grounded: boolean;
  language: ChatLanguage;
  citations: Citation[];
  /** An animated explainer is ready to replay for this answer. */
  has_explainer?: boolean;
  /** The signed-in learner's own rating of this answer. */
  feedback?: "positive" | "negative" | null;
  created_at: string;
};

export type ChatHistory = { items: ChatMessage[]; page: number; page_size: number; total: number };

/** Real pipeline steps reported by the server while it answers. */
export type AnswerStage = "understanding" | "searching" | "checking" | "writing";

export type StreamDone = {
  user_message: ChatMessage;
  assistant_message: ChatMessage;
  quota: UsageStatus;
  latency_ms: number;
};

export type NewSession = { title?: string; language?: ChatLanguage; class_level?: number | null; subject?: string | null };
