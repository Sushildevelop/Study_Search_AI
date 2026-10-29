import { ApiError } from "@/lib/api/errors";
import type { ChatMessage, ChatSession, Citation } from "./types";

export const MAX_QUESTION_LENGTH = 10_000;

const DAY = 86_400_000;

export function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export type SessionGroup = { label: string; items: ChatSession[] };

/** Recent-first groups for the history sidebar: Today, Yesterday, Previous 7 days, Previous 30 days, Older. */
export function groupSessions(sessions: ChatSession[], now = new Date()): SessionGroup[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const buckets: [string, (time: number) => boolean][] = [
    ["Today", (t) => t >= startOfToday],
    ["Yesterday", (t) => t >= startOfToday - DAY],
    ["Previous 7 days", (t) => t >= startOfToday - 7 * DAY],
    ["Previous 30 days", (t) => t >= startOfToday - 30 * DAY],
    ["Older", () => true],
  ];
  const groups = new Map<string, ChatSession[]>();
  for (const session of sessions) {
    const time = (parseDate(session.last_message_at ?? session.updated_at) ?? new Date(0)).getTime();
    const [label] = buckets.find(([, test]) => test(time))!;
    groups.set(label, [...(groups.get(label) ?? []), session]);
  }
  return buckets.filter(([label]) => groups.has(label)).map(([label]) => ({ label, items: groups.get(label)! }));
}

/** A readable chat title from the first question, cut at a word boundary. */
export function titleFromQuestion(question: string, max = 60): string {
  const clean = question.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 30 ? cut.lastIndexOf(" ") : max).trim()}…`;
}

const CITATION = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

/**
 * Turn "[1]" / "[1, 2]" markers into markdown links (`#cite-1`) so the renderer can draw citation chips.
 * Fenced code blocks and inline code are left untouched.
 */
export function linkCitations(markdown: string): string {
  return markdown
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(CITATION, (_, numbers: string) =>
            numbers.split(",").map((n) => `[${n.trim()}](#cite-${n.trim()})`).join(""),
          ),
    )
    .join("");
}

/** Citation number as shown in the text; old answers without stored numbers fall back to list position. */
export function citationNumber(citation: Citation, position: number): number {
  return citation.index > 0 ? citation.index : position + 1;
}

export function citationPages(citation: Citation): string | null {
  if (!citation.page_number) return null;
  return citation.page_end && citation.page_end !== citation.page_number
    ? `pp. ${citation.page_number}–${citation.page_end}`
    : `p. ${citation.page_number}`;
}

export function citationLocation(citation: Citation): string {
  return [citation.chapter_name, citation.section_name !== citation.chapter_name ? citation.section_name : null]
    .filter(Boolean)
    .join(" · ");
}

export type Evidence = "verified" | "partial" | "none";

/**
 * Only what the server reports: `grounded` (evidence checked and cited), cited sources without verification,
 * or no textbook sources at all.
 */
export function evidenceOf(message: Pick<ChatMessage, "grounded" | "citations">): Evidence {
  if (message.grounded) return "verified";
  return message.citations.length > 0 ? "partial" : "none";
}

/** Words from the question worth highlighting in a source excerpt. */
export function highlightTerms(question: string | undefined): string[] {
  if (!question) return [];
  const words = question.toLowerCase().match(/[\p{L}\p{M}\p{N}]{4,}/gu) ?? [];
  return [...new Set(words)].slice(0, 12);
}

export type ChatErrorInfo = {
  kind: "quota" | "rate" | "auth" | "archived" | "network" | "server" | "invalid";
  title: string;
  message: string;
  retryable: boolean;
  resetAt?: string;
};

/** Friendly copy for every failure the chat endpoints can produce. Never exposes internals. */
export function describeChatError(status: number | null, detail: unknown, code?: string): ChatErrorInfo {
  const detailCode = typeof detail === "object" && detail ? (detail as { code?: string }).code : undefined;
  const effective = code ?? detailCode;
  if (status === 429 && effective === "DAILY_AI_QUOTA_EXCEEDED") {
    return {
      kind: "quota",
      title: "You've used today's questions",
      message: "Your daily AI question limit is reached. It resets at midnight UTC.",
      retryable: false,
      resetAt: (detail as { reset_at?: string }).reset_at,
    };
  }
  if (status === 429) return { kind: "rate", title: "Slow down a little", message: "Too many requests at once. Wait a few seconds and try again.", retryable: true };
  if (status === 401 || status === 403) return { kind: "auth", title: "Please sign in again", message: "Your session has ended.", retryable: false };
  if (status === 409) return { kind: "archived", title: "This chat is archived", message: "Start a new chat to keep asking questions.", retryable: false };
  if (status === 422) return { kind: "invalid", title: "That question couldn't be sent", message: typeof detail === "string" ? detail : "Check the question and try again.", retryable: false };
  if (status === null) return { kind: "network", title: "Connection lost", message: "Check your internet connection and try again.", retryable: true };
  return { kind: "server", title: "Something went wrong", message: "The tutor couldn't finish this answer. Please try again.", retryable: true };
}

export function describeThrown(error: unknown): ChatErrorInfo {
  if (error instanceof ApiError) return describeChatError(error.status, error.message, error.code);
  return describeChatError(null, null);
}
