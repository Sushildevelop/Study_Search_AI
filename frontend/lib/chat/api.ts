import { apiRequest, apiStream, type StreamEvent } from "@/lib/api/client";
import type { ChatHistory, ChatLanguage, ChatSession, NewSession } from "./types";

const path = (id: string) => `/chat/sessions/${encodeURIComponent(id)}`;

export const chatApi = {
  sessions: (page = 1, page_size = 50) => apiRequest<ChatSession[]>("/chat/sessions", { query: { page, page_size } }),
  createSession: (body: NewSession) => apiRequest<ChatSession>("/chat/sessions", { body }),
  updateSession: (id: string, body: { title?: string; status?: "active" | "archived"; language?: ChatLanguage }) =>
    apiRequest<ChatSession>(path(id), { method: "PATCH", body }),
  history: (id: string, page = 1, page_size = 100) =>
    apiRequest<ChatHistory>(`${path(id)}/messages`, { query: { page, page_size } }),
  feedback: (messageId: string, value: "positive" | "negative", details: { reason?: string; comment?: string } = {}) =>
    apiRequest<{ success: boolean }>(`/chat/messages/${encodeURIComponent(messageId)}/feedback`, { body: { value, ...details } }),
  /** Streams one answer: `start`, `stage`, `token`, then `done` or `error`. */
  ask: (id: string, body: { content: string; language?: ChatLanguage }, signal: AbortSignal, onEvent: (event: StreamEvent) => void) =>
    apiStream(`${path(id)}/messages/stream`, { body, signal }, onEvent),
};
