"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, GraduationCap, Menu, Plus, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { BILLING_ROUTES } from "@/lib/billing/routes";
import type { ChatErrorInfo } from "@/lib/chat/format";
import type { ChatLanguage, ChatSession } from "@/lib/chat/types";
import { useChat } from "@/lib/chat/use-chat";
import { useChatSessions } from "@/lib/chat/use-sessions";
import { usageApi } from "@/lib/usage/api";
import type { UsageStatus } from "@/lib/usage/types";
import { ThinkingMark } from "./activity-indicator";
import { ChatSidebar } from "./chat-sidebar";
import { Composer, type ComposerHandle } from "./composer";
import { ExplainerProvider } from "@/components/explainer/launcher";
import { MessageList } from "./message-list";
import { ChatWelcome, type Focus } from "./welcome";

const LANGUAGES: ChatLanguage[] = ["auto", "en", "hi", "hinglish"];

function chatUrl(id: string | null): string {
  return id ? `/chat?c=${encodeURIComponent(id)}` : "/chat";
}

function ErrorBanner({ error, isCustomer, onDismiss }: { error: ChatErrorInfo; isCustomer: boolean; onDismiss: () => void }) {
  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0, y: 8, height: 0 }}
      animate={{ opacity: 1, y: 0, height: "auto" }}
      exit={{ opacity: 0, y: 8, height: 0 }}
      className="overflow-hidden"
    >
      <div className={`mb-3 flex items-start gap-3 rounded-2xl border p-3.5 text-sm ${error.kind === "quota" ? "border-amber-300/20 bg-amber-300/[0.07]" : "border-rose-300/15 bg-rose-400/[0.07]"}`}>
        <AlertCircle className={`mt-0.5 h-4 w-4 shrink-0 ${error.kind === "quota" ? "text-amber-300" : "text-rose-300"}`} />
        <div className="flex-1">
          <p className="font-medium text-white">{error.title}</p>
          <p className="mt-0.5 text-slate-300/80">{error.message}</p>
          {error.kind === "quota" && isCustomer && (
            <Link href={BILLING_ROUTES.pricing} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-accent-400 to-accent-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110">
              <Sparkles className="h-3.5 w-3.5" /> Get more questions with Pro
            </Link>
          )}
          {error.kind === "auth" && (
            <Link href="/login" className="mt-2 inline-flex text-xs font-semibold text-accent-300 underline underline-offset-2">Sign in again</Link>
          )}
        </div>
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="grid h-6 w-6 place-items-center rounded-md text-slate-500 transition hover:bg-white/10 hover:text-white">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </motion.div>
  );
}

export function ChatApp() {
  const { user } = useAuth();
  const params = useSearchParams();
  const isCustomer = user?.role === "CUSTOMER";
  const sessions = useChatSessions();
  const [quota, setQuota] = useState<UsageStatus | null>(null);
  const [draft, setDraft] = useState("");
  const [language, setLanguage] = useState<ChatLanguage>(() =>
    LANGUAGES.includes(user?.language as ChatLanguage) ? (user!.language as ChatLanguage) : "auto",
  );
  const [focus, setFocus] = useState<Focus>({ classLevel: null, subject: null });
  const [banner, setBanner] = useState<ChatErrorInfo | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const composer = useRef<ComposerHandle>(null);

  const onSessionCreated = useCallback(
    (session: ChatSession) => {
      sessions.add(session);
      window.history.replaceState(null, "", chatUrl(session.id));
    },
    [sessions],
  );
  const chat = useChat({ onSessionCreated, onAnswered: sessions.touch, onQuota: setQuota });
  const { open, send } = chat;

  // Initial state from the URL: an existing conversation (?c=) or a question handed over from the dashboard (?q=).
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const id = params.get("c");
    const question = params.get("q");
    const lang = params.get("lang") as ChatLanguage | null;
    if (id) void open(id);
    else if (question?.trim()) {
      const chosen = lang && LANGUAGES.includes(lang) ? lang : language;
      if (lang) setLanguage(chosen);
      window.history.replaceState(null, "", "/chat");
      void send(question, { language: chosen, classLevel: null, subject: null }).then((outcome) => {
        if (!outcome.ok) {
          setBanner(outcome.error);
          if (outcome.draft) setDraft(outcome.draft);
        }
      });
    }
  }, [params, open, send, language]);

  // Browser back/forward moves between conversations.
  useEffect(() => {
    const onPop = () => void open(new URLSearchParams(window.location.search).get("c"));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open]);

  useEffect(() => {
    if (!isCustomer) return;
    let cancelled = false;
    usageApi.me().then((usage) => !cancelled && setQuota(usage), () => undefined);
    return () => {
      cancelled = true;
    };
  }, [isCustomer]);

  // Screen readers hear when an answer is ready, not every streamed word.
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !chat.busy) setAnnouncement("Answer ready.");
    if (!wasBusy.current && chat.busy) setAnnouncement("Working on your answer.");
    wasBusy.current = chat.busy;
  }, [chat.busy]);

  const select = (id: string) => {
    setDrawer(false);
    setBanner(null);
    if (id === chat.activeId) return;
    window.history.pushState(null, "", chatUrl(id));
    void open(id);
  };

  const startNew = () => {
    setDrawer(false);
    setBanner(null);
    if (chat.activeId) window.history.pushState(null, "", "/chat");
    void open(null);
    window.setTimeout(() => composer.current?.focus(), 60);
  };

  const submit = async (text: string = draft) => {
    if (!text.trim() || chat.busy) return;
    setBanner(null);
    setDraft("");
    const outcome = await send(text, { language, classLevel: focus.classLevel, subject: focus.subject });
    if (!outcome.ok) {
      setBanner(outcome.error);
      // A rejected question goes back into the composer: never lose what the student typed.
      if (outcome.draft) setDraft((current) => current || outcome.draft!);
    }
  };

  const retry = async (key: string) => {
    setBanner(null);
    const outcome = await chat.retry(key, { language, classLevel: focus.classLevel, subject: focus.subject });
    if (!outcome.ok) setBanner(outcome.error);
  };

  const activeSession = useMemo(() => sessions.sessions.find((s) => s.id === chat.activeId) ?? null, [sessions.sessions, chat.activeId]);
  const showWelcome = !chat.activeId && chat.messages.length === 0;
  const quotaBlocked = isCustomer && quota !== null && quota.limit > 0 && quota.remaining <= 0;

  const composerElement = (
    <Composer
      ref={composer}
      value={draft}
      onChange={setDraft}
      onSubmit={() => void submit()}
      onStop={chat.stop}
      busy={chat.busy}
      language={language}
      onLanguage={setLanguage}
      quota={isCustomer ? quota : null}
      placeholder={showWelcome ? "Ask anything — in English, हिंदी or Hinglish…" : "Ask a follow-up…"}
    />
  );

  const sidebar = (closeable: boolean) => (
    <ChatSidebar
      sessions={sessions.sessions}
      loading={sessions.loading}
      error={sessions.error}
      hasMore={sessions.hasMore}
      activeId={chat.activeId}
      onSelect={select}
      onNew={startNew}
      onRename={sessions.rename}
      onArchive={async (id) => {
        await sessions.archive(id);
        if (id === chat.activeId) startNew();
      }}
      onLoadMore={() => void sessions.loadMore()}
      onRetry={() => void sessions.reload()}
      onClose={closeable ? () => setDrawer(false) : undefined}
    />
  );

  return (
    <div className="relative flex h-dvh overflow-hidden bg-ink-950 text-slate-100">
      {/* Ambient light: two static gradients, no animation cost. */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute -top-40 left-1/3 h-[480px] w-[720px] rounded-full bg-indigo-600/[0.13] blur-[120px]" />
        <div className="absolute -bottom-40 right-0 h-[420px] w-[520px] rounded-full bg-cyan-500/[0.07] blur-[120px]" />
      </div>
      <p className="sr-only" aria-live="polite">{announcement}</p>

      <aside className="relative z-10 hidden w-[272px] shrink-0 border-r border-white/[0.06] bg-ink-900/70 backdrop-blur-xl lg:block">{sidebar(false)}</aside>

      <AnimatePresence>
        {drawer && (
          <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDrawer(false)} aria-hidden />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
              className="absolute inset-y-0 left-0 w-[86vw] max-w-[300px] border-r border-white/[0.08] bg-ink-900"
              aria-label="Chat navigation"
            >
              {sidebar(true)}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-white/[0.05] px-3 sm:px-5">
          <button type="button" onClick={() => setDrawer(true)} aria-label="Open chat history" className="grid h-9 w-9 place-items-center rounded-xl text-slate-400 transition hover:bg-white/[0.06] hover:text-white lg:hidden">
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={chat.activeId ?? "new"} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }} className="flex min-w-0 items-center gap-2">
                <h1 className="truncate text-sm font-medium text-slate-200">{activeSession?.title ?? (chat.activeId ? "Conversation" : "New chat")}</h1>
                {(activeSession?.class_level || activeSession?.subject) && (
                  <span className="hidden shrink-0 items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[11px] text-slate-400 sm:inline-flex">
                    <GraduationCap className="h-3 w-3 text-accent-300" />
                    {[activeSession.class_level && `Class ${activeSession.class_level}`, activeSession.subject].filter(Boolean).join(" · ")}
                  </span>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
          {!showWelcome && (
            <button type="button" onClick={startNew} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/[0.08] px-3 text-xs font-medium text-slate-300 transition hover:border-white/15 hover:bg-white/[0.05] hover:text-white">
              <Plus className="h-3.5 w-3.5" /> <span className="hidden sm:inline">New chat</span>
            </button>
          )}
        </header>

        {showWelcome ? (
          <div className="chat-scroll flex-1 overflow-y-auto">
            <ChatWelcome
              name={user?.full_name ?? null}
              focus={focus}
              onFocus={setFocus}
              disabled={chat.busy || quotaBlocked}
              onPrompt={(text) => void submit(text)}
              composer={
                <>
                  <AnimatePresence>{banner && <ErrorBanner error={banner} isCustomer={isCustomer} onDismiss={() => setBanner(null)} />}</AnimatePresence>
                  {composerElement}
                </>
              }
            />
          </div>
        ) : chat.loadingHistory ? (
          <div className="flex flex-1 items-center justify-center gap-3 text-sm text-slate-500" role="status">
            <ThinkingMark /> Loading conversation…
          </div>
        ) : chat.historyError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="text-sm text-slate-300">{chat.historyError.title}</p>
            <p className="text-xs text-slate-500">This conversation may have been archived or you may be offline.</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => void open(chat.activeId)} className="rounded-xl border border-white/10 px-3 py-2 text-xs text-white hover:bg-white/[0.06]">Try again</button>
              <button type="button" onClick={startNew} className="rounded-xl bg-accent-500/80 px-3 py-2 text-xs font-medium text-white hover:bg-accent-500">New chat</button>
            </div>
          </div>
        ) : (
          <>
            <ExplainerProvider onQuota={setQuota} isCustomer={isCustomer}>
              <MessageList messages={chat.messages} olderHidden={chat.olderHidden} onRetry={(key) => void retry(key)} onRate={(key, value, details) => void chat.rate(key, value, details)} />
            </ExplainerProvider>
            <div className="shrink-0 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-2 sm:px-6">
              <div className="mx-auto w-full max-w-3xl">
                <AnimatePresence>{banner && <ErrorBanner error={banner} isCustomer={isCustomer} onDismiss={() => setBanner(null)} />}</AnimatePresence>
                {composerElement}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
