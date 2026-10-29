"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Check, ChevronDown, Languages, Square } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent } from "react";
import { MAX_QUESTION_LENGTH } from "@/lib/chat/format";
import type { ChatLanguage } from "@/lib/chat/types";
import type { UsageStatus } from "@/lib/usage/types";

export const LANGUAGE_OPTIONS: { value: ChatLanguage; label: string; short: string }[] = [
  { value: "auto", label: "Auto-detect", short: "Auto" },
  { value: "en", label: "English", short: "English" },
  { value: "hi", label: "हिंदी (Hindi)", short: "हिंदी" },
  { value: "hinglish", label: "Hinglish", short: "Hinglish" },
];

const MAX_HEIGHT = 220;
const COUNTER_FROM = MAX_QUESTION_LENGTH - 2000;

export type ComposerHandle = { focus: () => void };

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  busy: boolean;
  language: ChatLanguage;
  onLanguage: (language: ChatLanguage) => void;
  quota: UsageStatus | null;
  placeholder?: string;
  disabled?: boolean;
};

function LanguageMenu({ value, onChange }: { value: ChatLanguage; onChange: (value: ChatLanguage) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = LANGUAGE_OPTIONS.find((option) => option.value === value) ?? LANGUAGE_OPTIONS[0];

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | globalThis.KeyboardEvent) => {
      if (event instanceof globalThis.KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Answer language: ${current.label}`}
        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-slate-300 transition hover:border-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50"
      >
        <Languages className="h-3.5 w-3.5 text-accent-300" />
        {current.short}
        <ChevronDown className={`h-3 w-3 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="absolute bottom-full left-0 z-40 mb-2 w-48 overflow-hidden rounded-2xl border border-white/10 bg-ink-800/95 p-1.5 shadow-2xl shadow-black/50 backdrop-blur-xl"
          >
            <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Answer in</p>
            {LANGUAGE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={option.value === value}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm text-slate-200 transition hover:bg-white/[0.06] focus-visible:bg-white/[0.06] focus-visible:outline-none"
              >
                {option.label}
                {option.value === value && <Check className="h-4 w-4 text-accent-300" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export const Composer = forwardRef<ComposerHandle, Props>(function Composer(
  { value, onChange, onSubmit, onStop, busy, language, onLanguage, quota, placeholder = "Ask anything from your NCERT books…", disabled = false },
  ref,
) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [focused, setFocused] = useState(false);
  useImperativeHandle(ref, () => ({ focus: () => textarea.current?.focus() }), []);

  // Grow with the content up to a cap, then scroll inside.
  useEffect(() => {
    const element = textarea.current;
    if (!element) return;
    element.style.height = "0px";
    element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT)}px`;
  }, [value]);

  const canSend = !busy && !disabled && value.trim().length > 0 && value.length <= MAX_QUESTION_LENGTH;
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // isComposing: never send half-typed text from Hindi/Indic input methods.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (canSend) onSubmit();
    }
  };

  const remaining = quota && quota.limit > 0 ? quota.remaining : null;

  return (
    <div className="relative">
      <div
        className={`absolute -inset-px rounded-[26px] bg-gradient-to-r from-accent-400/60 via-glow-300/40 to-accent-500/60 opacity-0 blur-[1px] transition-opacity duration-500 ${focused ? "opacity-100" : ""}`}
        aria-hidden
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canSend) onSubmit();
        }}
        className="relative rounded-[25px] border border-white/10 bg-ink-850/95 p-2 shadow-2xl shadow-black/40 backdrop-blur-xl"
      >
        <label htmlFor="chat-composer" className="sr-only">
          Your question
        </label>
        <textarea
          id="chat-composer"
          ref={textarea}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          rows={1}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={MAX_QUESTION_LENGTH + 500}
          className="chat-scroll block max-h-[220px] min-h-[52px] w-full resize-none bg-transparent px-3.5 pb-1 pt-3 text-[15.5px] leading-7 text-white outline-none placeholder:text-slate-500 disabled:opacity-60"
        />
        <div className="flex items-center gap-2 px-1.5 pb-0.5 pt-1">
          <LanguageMenu value={language} onChange={onLanguage} />
          <div className="ml-auto flex items-center gap-3">
            {value.length > COUNTER_FROM && (
              <span className={`text-[11px] tabular-nums ${value.length > MAX_QUESTION_LENGTH ? "text-rose-300" : "text-slate-500"}`}>
                {value.length.toLocaleString()} / {MAX_QUESTION_LENGTH.toLocaleString()}
              </span>
            )}
            <AnimatePresence mode="popLayout" initial={false}>
              {busy ? (
                <motion.button
                  key="stop"
                  type="button"
                  onClick={onStop}
                  aria-label="Stop answer"
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.6, opacity: 0 }}
                  className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/60"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </motion.button>
              ) : (
                <motion.button
                  key="send"
                  type="submit"
                  disabled={!canSend}
                  aria-label="Send question"
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.6, opacity: 0 }}
                  whileTap={{ scale: 0.9 }}
                  className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-accent-300 to-accent-500 text-white shadow-lg shadow-indigo-900/50 transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/60 disabled:from-white/10 disabled:to-white/10 disabled:text-slate-500 disabled:shadow-none"
                >
                  <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2.4} />
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </div>
      </form>
      <p className="mt-2 text-center text-[11px] text-slate-500">
        {remaining !== null ? (
          <>
            <span className={remaining <= 5 ? "text-amber-300" : "text-slate-400"}>{remaining}</span> of {quota!.limit} questions left today ·{" "}
          </>
        ) : null}
        Answers come from NCERT textbooks · <kbd className="font-sans">Shift</kbd>+<kbd className="font-sans">Enter</kbd> for a new line
      </p>
    </div>
  );
});
