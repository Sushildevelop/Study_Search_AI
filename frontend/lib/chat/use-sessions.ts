"use client";

import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "@/lib/api/errors";
import { chatApi } from "./api";
import type { ChatSession } from "./types";

const PAGE_SIZE = 50;

/** The signed-in user's conversations for the sidebar (archived ones hidden). */
export function useChatSessions() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const load = useCallback(async (target: number) => {
    setLoading(true);
    try {
      const items = await chatApi.sessions(target, PAGE_SIZE);
      setSessions((current) => {
        const merged = target === 1 ? items : [...current, ...items.filter((item) => !current.some((c) => c.id === item.id))];
        return merged.filter((item) => item.status === "active");
      });
      setHasMore(items.length === PAGE_SIZE);
      setPage(target);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1);
  }, [load]);

  const add = useCallback((session: ChatSession) => {
    setSessions((current) => [session, ...current.filter((item) => item.id !== session.id)]);
  }, []);

  /** Move a conversation to the top after a new answer. */
  const touch = useCallback((id: string) => {
    const now = new Date().toISOString();
    setSessions((current) => {
      const target = current.find((item) => item.id === id);
      return target ? [{ ...target, last_message_at: now, updated_at: now }, ...current.filter((item) => item.id !== id)] : current;
    });
  }, []);

  const rename = useCallback(async (id: string, title: string) => {
    const updated = await chatApi.updateSession(id, { title });
    setSessions((current) => current.map((item) => (item.id === id ? updated : item)));
  }, []);

  const archive = useCallback(async (id: string) => {
    await chatApi.updateSession(id, { status: "archived" });
    setSessions((current) => current.filter((item) => item.id !== id));
  }, []);

  return { sessions, loading, error, hasMore, loadMore: () => load(page + 1), reload: () => load(1), add, touch, rename, archive };
}
