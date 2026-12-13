"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, History } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ViewMessage } from "@/lib/chat/use-chat";
import { AssistantMessage, UserMessage } from "./messages";

// Within this distance of the bottom we keep following the stream; further up, the reader is reading.
const STICK_THRESHOLD = 120;

type Props = {
  messages: ViewMessage[];
  olderHidden: number;
  onRetry: (key: string) => void;
  onRate: (key: string, value: "positive" | "negative", details?: { reason?: string; comment?: string }) => void;
};

export function MessageList({ messages, olderHidden, onRetry, onRate }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const lastUserKey = [...messages].reverse().find((m) => m.role === "user")?.key;

  const scrollToBottom = useCallback((behavior: ScrollBehavior) => {
    const element = scroller.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior });
  }, []);

  const onScroll = () => {
    const element = scroller.current;
    if (!element) return;
    const atBottom = element.scrollHeight - element.scrollTop - element.clientHeight < STICK_THRESHOLD;
    stick.current = atBottom;
    setShowJump(!atBottom);
  };

  // A new question always brings the conversation into view.
  useEffect(() => {
    stick.current = true;
    scrollToBottom("smooth");
  }, [lastUserKey, scrollToBottom]);

  // Streaming text follows only while the reader is at the bottom; scrolling up stops it.
  useLayoutEffect(() => {
    if (stick.current) scrollToBottom("auto");
  }, [messages, scrollToBottom]);

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scroller} onScroll={onScroll} className="chat-scroll h-full overflow-y-auto overscroll-contain">
        <div role="log" aria-label="Conversation" className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 pb-10 pt-8 sm:px-6">
          {olderHidden > 0 && (
            <p className="flex items-center justify-center gap-2 text-xs text-slate-600">
              <History className="h-3.5 w-3.5" /> {olderHidden} earlier message{olderHidden === 1 ? "" : "s"} not shown
            </p>
          )}
          {messages.map((message) =>
            message.role === "user" ? (
              <UserMessage key={message.key} message={message} />
            ) : (
              <AssistantMessage key={message.key} message={message} onRetry={onRetry} onRate={onRate} />
            ),
          )}
        </div>
      </div>
      <AnimatePresence>
        {showJump && (
          <motion.button
            type="button"
            onClick={() => scrollToBottom("smooth")}
            initial={{ opacity: 0, y: 8, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.9 }}
            className="absolute bottom-4 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/10 bg-ink-800/90 px-3 py-1.5 text-xs text-slate-200 shadow-xl shadow-black/40 backdrop-blur-xl transition hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50"
          >
            <ArrowDown className="h-3.5 w-3.5" /> Jump to latest
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
