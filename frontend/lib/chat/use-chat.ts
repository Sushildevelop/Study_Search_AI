"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { chatApi } from "./api";
import { describeChatError, describeThrown, titleFromQuestion, type ChatErrorInfo } from "./format";
import type { AnswerStage, ChatLanguage, ChatMessage, ChatSession, Citation, StreamDone } from "./types";
import type { UsageStatus } from "@/lib/usage/types";

export type ViewMessage = {
  /** Stable React key; survives the swap from the optimistic message to the server's. */
  key: string;
  id: string | null;
  role: "user" | "assistant";
  content: string;
  status: "complete" | "streaming" | "failed" | "stopped";
  citations: Citation[];
  grounded: boolean;
  stage: AnswerStage | null;
  passages: number | null;
  /** For assistant messages: the question it answers (retry, excerpt highlighting). */
  question?: string;
  error?: ChatErrorInfo;
  feedback?: "positive" | "negative";
  /** Assistant answers: the language it was written in, and whether an animated explainer exists. */
  language?: ChatLanguage;
  hasExplainer?: boolean;
};

export type SendOptions = { language: ChatLanguage; classLevel: number | null; subject: string | null };

/** What the page does after a failed send: show `error`, and put `draft` back in the composer. */
export type SendOutcome = { ok: true } | { ok: false; error: ChatErrorInfo; draft?: string };

const HISTORY_PAGE = 100;
let keySeed = 0;
const newKey = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(keySeed++).toString(36)}`;

function fromServer(message: ChatMessage, question?: string): ViewMessage {
  return {
    key: message.id,
    id: message.id,
    role: message.role,
    content: message.content,
    status: message.status === "failed" ? "failed" : "complete",
    citations: message.citations,
    grounded: message.grounded,
    stage: null,
    passages: null,
    question,
    error: message.status === "failed" ? describeChatError(500, null) : undefined,
    language: message.language,
    hasExplainer: Boolean(message.has_explainer),
    feedback: message.feedback ?? undefined,
  };
}

type Callbacks = {
  onSessionCreated: (session: ChatSession) => void;
  onAnswered: (sessionId: string) => void;
  onQuota: (quota: UsageStatus) => void;
};

export function useChat({ onSessionCreated, onAnswered, onQuota }: Callbacks) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ViewMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<ChatErrorInfo | null>(null);
  const [olderHidden, setOlderHidden] = useState(0);

  const activeRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const loadToken = useRef(0);
  const callbacks = useRef({ onSessionCreated, onAnswered, onQuota });
  useEffect(() => {
    callbacks.current = { onSessionCreated, onAnswered, onQuota };
  }, [onSessionCreated, onAnswered, onQuota]);

  // Streamed text is buffered and flushed once per animation frame: one render per frame, not per token.
  const pending = useRef<{ key: string; text: string } | null>(null);
  const frame = useRef<number | null>(null);
  const flush = useCallback(() => {
    frame.current = null;
    const chunk = pending.current;
    pending.current = null;
    if (!chunk || !chunk.text) return;
    setMessages((current) => current.map((m) => (m.key === chunk.key ? { ...m, content: m.content + chunk.text, stage: "writing" } : m)));
  }, []);
  const queueToken = useCallback(
    (key: string, text: string) => {
      pending.current = { key, text: (pending.current?.key === key ? pending.current.text : "") + text };
      if (frame.current === null) frame.current = requestAnimationFrame(flush);
    },
    [flush],
  );
  const flushNow = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    flush();
  }, [flush]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  const patch = useCallback((key: string, update: Partial<ViewMessage>) => {
    setMessages((current) => current.map((m) => (m.key === key ? { ...m, ...update } : m)));
  }, []);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const open = useCallback(
    async (sessionId: string | null) => {
      abortRef.current?.abort();
      const token = ++loadToken.current;
      activeRef.current = sessionId;
      setActiveId(sessionId);
      setHistoryError(null);
      setOlderHidden(0);
      if (!sessionId) {
        setMessages([]);
        return;
      }
      setLoadingHistory(true);
      setMessages([]);
      try {
        let page = await chatApi.history(sessionId, 1, HISTORY_PAGE);
        // Long conversations: show the most recent page.
        if (page.total > HISTORY_PAGE) page = await chatApi.history(sessionId, Math.ceil(page.total / HISTORY_PAGE), HISTORY_PAGE);
        if (token !== loadToken.current) return;
        let lastQuestion: string | undefined;
        setMessages(
          page.items.map((item) => {
            if (item.role === "user") lastQuestion = item.content;
            return fromServer(item, item.role === "assistant" ? lastQuestion : undefined);
          }),
        );
        setOlderHidden(Math.max(0, page.total - page.items.length));
      } catch (error) {
        if (token === loadToken.current) setHistoryError(describeThrown(error));
      } finally {
        if (token === loadToken.current) setLoadingHistory(false);
      }
    },
    [],
  );

  const send = useCallback(
    async (text: string, options: SendOptions): Promise<SendOutcome> => {
      const question = text.trim();
      if (!question || busyRef.current) return { ok: true };
      busyRef.current = true;
      setBusy(true);
      const userKey = newKey("user");
      const assistantKey = newKey("assistant");
      setMessages((current) => [
        ...current,
        { key: userKey, id: null, role: "user", content: question, status: "complete", citations: [], grounded: false, stage: null, passages: null },
        { key: assistantKey, id: null, role: "assistant", content: "", status: "streaming", citations: [], grounded: false, stage: null, passages: null, question },
      ]);
      const discard = () => setMessages((current) => current.filter((m) => m.key !== userKey && m.key !== assistantKey));

      let sessionId = activeRef.current;
      try {
        if (!sessionId) {
          const session = await chatApi.createSession({
            title: titleFromQuestion(question),
            language: options.language,
            class_level: options.classLevel,
            subject: options.subject,
          });
          sessionId = session.id;
          activeRef.current = session.id;
          setActiveId(session.id);
          callbacks.current.onSessionCreated(session);
        }
        const controller = new AbortController();
        abortRef.current = controller;
        let outcome: SendOutcome | null = null;

        await chatApi.ask(sessionId, { content: question, language: options.language }, controller.signal, ({ event, data }) => {
          const payload = data as Record<string, unknown>;
          if (event === "stage") {
            patch(assistantKey, { stage: payload.stage as AnswerStage, passages: (payload.passages as number | undefined) ?? null });
          } else if (event === "token") {
            queueToken(assistantKey, String(payload.text ?? ""));
          } else if (event === "done") {
            flushNow();
            const done = data as StreamDone;
            setMessages((current) =>
              current.map((m) => {
                if (m.key === userKey) return { ...m, id: done.user_message.id };
                if (m.key === assistantKey) return { ...fromServer(done.assistant_message, question), key: assistantKey };
                return m;
              }),
            );
            callbacks.current.onQuota(done.quota);
            callbacks.current.onAnswered(sessionId!);
            outcome = { ok: true };
          } else if (event === "error") {
            flushNow();
            const info = describeChatError(Number(payload.status_code) || 500, payload.detail, payload.code as string | undefined);
            if (info.kind === "quota" || info.kind === "rate") {
              // Rejected before the question was saved: give the text back instead of a dead message.
              discard();
              outcome = { ok: false, error: info, draft: question };
            } else {
              patch(assistantKey, { status: "failed", error: info, stage: null });
              outcome = { ok: true };
            }
          }
        });
        if (!outcome) {
          flushNow();
          patch(assistantKey, { status: "failed", error: describeChatError(null, null), stage: null });
          return { ok: true };
        }
        return outcome;
      } catch (error) {
        flushNow();
        if (error instanceof DOMException && error.name === "AbortError") {
          patch(assistantKey, { status: "stopped", stage: null });
          return { ok: true };
        }
        const info = describeThrown(error);
        // Nothing reached the server's message history (session creation or the request itself failed).
        discard();
        return { ok: false, error: info, draft: question };
      } finally {
        abortRef.current = null;
        busyRef.current = false;
        setBusy(false);
      }
    },
    [flushNow, patch, queueToken],
  );

  /** Ask a failed or stopped question again as a new turn. */
  const retry = useCallback(
    (assistantKey: string, options: SendOptions) => {
      const target = messages.find((m) => m.key === assistantKey);
      if (!target?.question) return Promise.resolve<SendOutcome>({ ok: true });
      const index = messages.findIndex((m) => m.key === assistantKey);
      const userKey = messages[index - 1]?.role === "user" ? messages[index - 1].key : null;
      setMessages((current) => current.filter((m) => m.key !== assistantKey && m.key !== userKey));
      return send(target.question, options);
    },
    [messages, send],
  );

  const rate = useCallback(
    async (key: string, value: "positive" | "negative", details?: { reason?: string; comment?: string }) => {
      const target = messages.find((m) => m.key === key);
      if (!target?.id) return;
      const previous = target.feedback;
      patch(key, { feedback: value });
      try {
        await chatApi.feedback(target.id, value, details);
      } catch {
        patch(key, { feedback: previous });
      }
    },
    [messages, patch],
  );

  return { activeId, messages, busy, loadingHistory, historyError, olderHidden, open, send, stop, retry, rate };
}
