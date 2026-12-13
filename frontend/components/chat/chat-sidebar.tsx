"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Archive, Check, LayoutDashboard, MessageSquare, MoreHorizontal, PanelLeftClose, Pencil, Plus, ScanSearch, Search, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { UserMenu } from "@/components/auth/user-menu";
import { useAuth } from "@/lib/auth/auth-context";
import { homeFor } from "@/lib/auth/routes";
import { groupSessions } from "@/lib/chat/format";
import type { ChatSession } from "@/lib/chat/types";

type Props = {
  sessions: ChatSession[];
  loading: boolean;
  error: string;
  hasMore: boolean;
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onArchive: (id: string) => Promise<void>;
  onLoadMore: () => void;
  onRetry: () => void;
  onClose?: () => void;
};

function SessionItem({ session, active, onSelect, onRename, onArchive }: {
  session: ChatSession;
  active: boolean;
  onSelect: () => void;
  onRename: (title: string) => Promise<void>;
  onArchive: () => Promise<void>;
}) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(session.title);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLLIElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    const next = title.trim();
    if (!next || next === session.title) {
      setEditing(false);
      setTitle(session.title);
      return;
    }
    setBusy(true);
    try {
      await onRename(next.slice(0, 120));
      setEditing(false);
    } catch {
      setTitle(session.title);
      setEditing(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li ref={root} className="relative">
      {editing ? (
        <form onSubmit={(event) => void save(event)} className="flex items-center gap-1 rounded-xl bg-white/[0.06] px-2 py-1.5">
          <input
            ref={input}
            value={title}
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={() => void save()}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setTitle(session.title);
                setEditing(false);
              }
            }}
            aria-label="Chat title"
            disabled={busy}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none"
          />
          <button type="submit" aria-label="Save title" className="grid h-6 w-6 place-items-center rounded-md text-emerald-300 hover:bg-white/10">
            <Check className="h-3.5 w-3.5" />
          </button>
        </form>
      ) : (
        <div className="group relative">
          {active && (
            <motion.span
              layoutId="active-chat"
              className="absolute inset-0 rounded-xl bg-gradient-to-r from-accent-500/20 to-white/[0.03] ring-1 ring-accent-300/15"
              transition={{ type: "spring", stiffness: 420, damping: 36 }}
            />
          )}
          <button
            type="button"
            onClick={onSelect}
            aria-current={active ? "page" : undefined}
            className={`relative flex w-full items-center gap-2.5 rounded-xl py-2 pl-2.5 pr-9 text-left text-[13px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50 ${
              active ? "text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
            }`}
          >
            <MessageSquare className={`h-3.5 w-3.5 shrink-0 ${active ? "text-accent-300" : "text-slate-600"}`} />
            <span className="truncate">{session.title}</span>
          </button>
          <button
            type="button"
            onClick={() => setMenu((value) => !value)}
            aria-label={`Options for ${session.title}`}
            aria-haspopup="menu"
            aria-expanded={menu}
            className={`absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-slate-500 transition hover:bg-white/10 hover:text-white focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50 ${
              menu || active ? "opacity-100" : "opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
            }`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>
      )}
      <AnimatePresence>
        {menu && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 top-full z-40 mt-1 w-40 rounded-xl border border-white/10 bg-ink-800/95 p-1 shadow-2xl shadow-black/50 backdrop-blur-xl"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false);
                setEditing(true);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] text-slate-200 hover:bg-white/[0.06]"
            >
              <Pencil className="h-3.5 w-3.5 text-slate-500" /> Rename
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={async () => {
                setMenu(false);
                setBusy(true);
                try {
                  await onArchive();
                } finally {
                  setBusy(false);
                }
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] text-rose-200 hover:bg-rose-400/10"
            >
              <Archive className="h-3.5 w-3.5" /> Archive
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

export function ChatSidebar({ sessions, loading, error, hasMore, activeId, onSelect, onNew, onRename, onArchive, onLoadMore, onRetry, onClose }: Props) {
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? sessions.filter((session) => session.title.toLowerCase().includes(needle)) : sessions;
  }, [query, sessions]);
  const groups = useMemo(() => groupSessions(filtered), [filtered]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 pb-3 pt-4">
        <Link href="/chat" onClick={onNew} className="flex items-center gap-2.5 rounded-xl px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-accent-400 via-indigo-500 to-glow-300 shadow-lg shadow-indigo-900/40">
            <Sparkles className="h-4 w-4 text-white" />
          </span>
          <span>
            <span className="block text-[13.5px] font-semibold tracking-tight text-white">StudySearch AI</span>
            <span className="block text-[11px] text-slate-500">NCERT tutor</span>
          </span>
        </Link>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close sidebar" className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.06] hover:text-white">
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="space-y-2 px-3">
        <button
          type="button"
          onClick={onNew}
          className="group flex w-full items-center gap-2 rounded-xl border border-white/10 bg-gradient-to-r from-white/[0.07] to-white/[0.02] px-3 py-2.5 text-[13px] font-medium text-white shadow-lg shadow-black/20 transition hover:border-accent-300/30 hover:from-accent-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50"
        >
          <span className="grid h-5 w-5 place-items-center rounded-md bg-accent-500/25 text-accent-300 transition group-hover:rotate-90 group-hover:bg-accent-500/40">
            <Plus className="h-3.5 w-3.5" />
          </span>
          New chat
        </button>
        <label className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-black/10 px-2.5 transition focus-within:border-accent-300/30">
          <Search className="h-3.5 w-3.5 text-slate-500" />
          <span className="sr-only">Search chats</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search chats"
            className="w-full bg-transparent py-2 text-[13px] text-slate-200 outline-none placeholder:text-slate-600"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="text-slate-500 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
      </div>

      <nav aria-label="Chat history" className="chat-scroll mt-4 flex-1 overflow-y-auto px-3 pb-4">
        {loading && sessions.length === 0 && (
          <div className="space-y-2 px-1">
            {[0, 1, 2, 3, 4].map((item) => (
              <div key={item} className="shimmer h-8 rounded-lg" style={{ width: `${88 - item * 9}%` }} />
            ))}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-300/15 bg-rose-400/[0.06] p-3 text-xs text-rose-200">
            {error}{" "}
            <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">Retry</button>
          </div>
        )}
        {!loading && !error && sessions.length === 0 && (
          <p className="px-2 py-6 text-center text-xs leading-5 text-slate-600">Your conversations will appear here.</p>
        )}
        {query && filtered.length === 0 && sessions.length > 0 && (
          <p className="px-2 py-6 text-center text-xs text-slate-600">No chats match “{query}”.</p>
        )}
        {groups.map((group) => (
          <section key={group.label} className="mb-4">
            <h3 className="px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-600">{group.label}</h3>
            <ul className="space-y-0.5">
              {group.items.map((session) => (
                <SessionItem
                  key={session.id}
                  session={session}
                  active={session.id === activeId}
                  onSelect={() => onSelect(session.id)}
                  onRename={(title) => onRename(session.id, title)}
                  onArchive={() => onArchive(session.id)}
                />
              ))}
            </ul>
          </section>
        ))}
        {hasMore && !query && (
          <button type="button" onClick={onLoadMore} disabled={loading} className="w-full rounded-lg py-2 text-xs text-slate-500 transition hover:bg-white/[0.04] hover:text-slate-200 disabled:opacity-50">
            {loading ? "Loading…" : "Show older chats"}
          </button>
        )}
      </nav>

      <div className="flex items-center gap-2 border-t border-white/[0.06] p-3">
        <Link
          href={user ? homeFor(user) : "/dashboard"}
          className="flex flex-1 items-center gap-2 rounded-xl px-2.5 py-2 text-[13px] text-slate-400 transition hover:bg-white/[0.04] hover:text-white"
        >
          <LayoutDashboard className="h-4 w-4" /> Workspace
        </Link>
        <Link
          href="/check"
          title="Mistake detector"
          aria-label="Mistake detector"
          className="grid h-9 w-9 place-items-center rounded-xl text-slate-400 transition hover:bg-glow-300/10 hover:text-glow-300"
        >
          <ScanSearch className="h-4 w-4" />
        </Link>
        <UserMenu placement="up" />
      </div>
    </div>
  );
}
