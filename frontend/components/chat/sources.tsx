"use client";

import { AnimatePresence, motion } from "framer-motion";
import { BookMarked, ChevronDown, ChevronLeft, ChevronRight, FileText, X } from "lucide-react";
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { citationLocation, citationNumber, citationPages, highlightTerms } from "@/lib/chat/format";
import type { Citation } from "@/lib/chat/types";

type Numbered = { number: number; citation: Citation };

type SourcesContextValue = { lookup: (number: number) => Numbered | undefined; open: (number: number) => void };
const SourcesContext = createContext<SourcesContextValue | null>(null);

export function numberCitations(citations: Citation[]): Numbered[] {
  return citations.map((citation, position) => ({ number: citationNumber(citation, position), citation })).sort((a, b) => a.number - b.number);
}

/** Makes an answer's citations available to its chips, and owns the preview sheet. */
export function SourcesProvider({ citations, question, children }: { citations: Citation[]; question?: string; children: ReactNode }) {
  const numbered = useMemo(() => numberCitations(citations), [citations]);
  const [openNumber, setOpenNumber] = useState<number | null>(null);
  const value = useMemo<SourcesContextValue>(
    () => ({ lookup: (n) => numbered.find((item) => item.number === n), open: (n) => setOpenNumber(n) }),
    [numbered],
  );
  return (
    <SourcesContext.Provider value={value}>
      {children}
      <SourceSheet
        sources={numbered}
        current={openNumber}
        question={question}
        onNavigate={setOpenNumber}
        onClose={() => setOpenNumber(null)}
      />
    </SourcesContext.Provider>
  );
}

export function useSources() {
  return useContext(SourcesContext);
}

/** Inline [n] marker. Inert (muted) when the number has no source, e.g. while an answer is still streaming. */
export function CitationChip({ number }: { number: number }) {
  const sources = useSources();
  const source = sources?.lookup(number);
  const tooltipId = useId();
  if (!source) {
    return <span className="mx-0.5 inline-flex h-[1.2rem] min-w-[1.2rem] items-center justify-center rounded-md bg-white/[0.05] px-1 align-[0.12em] text-[10px] font-semibold text-slate-500">{number}</span>;
  }
  const pages = citationPages(source.citation);
  return (
    <span className="group/cite relative inline-block align-[0.12em]">
      <button
        type="button"
        onClick={() => sources!.open(number)}
        aria-describedby={tooltipId}
        aria-label={`Source ${number}: ${source.citation.book_name}${pages ? `, ${pages}` : ""}`}
        className="mx-0.5 inline-flex h-[1.2rem] min-w-[1.2rem] items-center justify-center rounded-md border border-accent-400/30 bg-accent-500/15 px-1 text-[10px] font-semibold text-accent-300 transition duration-200 hover:-translate-y-px hover:border-accent-300/60 hover:bg-accent-500/30 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/60"
      >
        {number}
      </button>
      <span
        id={tooltipId}
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 w-max max-w-[16rem] -translate-x-1/2 translate-y-1 rounded-lg border border-white/10 bg-ink-800/95 px-2.5 py-1.5 text-left text-[11px] leading-4 text-slate-300 opacity-0 shadow-xl shadow-black/40 backdrop-blur transition duration-150 group-hover/cite:translate-y-0 group-hover/cite:opacity-100 group-focus-within/cite:translate-y-0 group-focus-within/cite:opacity-100"
      >
        <span className="block font-medium text-white">{source.citation.book_name}</span>
        {[citationLocation(source.citation), pages].filter(Boolean).join(" · ")}
      </span>
    </span>
  );
}

/** Compact list of the answer's sources under the text; collapsed to a row of chips by default. */
export function SourcesPanel({ citations }: { citations: Citation[] }) {
  const sources = useSources();
  const numbered = useMemo(() => numberCitations(citations), [citations]);
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  if (numbered.length === 0) return null;

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="group inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] py-1 pl-1.5 pr-3 text-xs text-slate-300 transition hover:border-white/15 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50"
      >
        <span className="flex -space-x-1.5">
          {numbered.slice(0, 4).map(({ number }) => (
            <span key={number} className="grid h-5 w-5 place-items-center rounded-full border border-ink-900 bg-gradient-to-br from-accent-400/80 to-indigo-600/80 text-[10px] font-semibold text-white">
              {number}
            </span>
          ))}
        </span>
        {numbered.length} NCERT source{numbered.length === 1 ? "" : "s"}
        <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-300 ${expanded ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.ul
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="grid gap-2 overflow-hidden pt-3 sm:grid-cols-2"
          >
            {numbered.map(({ number, citation }) => (
              <li key={`${number}-${citation.chunk_id}`}>
                <button
                  type="button"
                  onClick={() => sources?.open(number)}
                  className="group flex h-full w-full gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 text-left transition duration-200 hover:-translate-y-0.5 hover:border-accent-400/30 hover:bg-white/[0.045] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50"
                >
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-accent-500/15 text-[11px] font-semibold text-accent-300">{number}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium text-slate-100">{citation.book_name}</span>
                    <span className="block truncate text-[11px] text-slate-500">
                      {[citationLocation(citation), citationPages(citation)].filter(Boolean).join(" · ") || "NCERT textbook"}
                    </span>
                    {citation.excerpt && <span className="mt-1.5 line-clamp-2 text-xs leading-5 text-slate-400">{citation.excerpt}</span>}
                  </span>
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  if (terms.length === 0) return <>{text}</>;
  const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(${escaped.join("|")})`, "giu");
  return (
    <>
      {text.split(pattern).map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} className="rounded bg-accent-400/20 px-0.5 text-white">{part}</mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

function SourceSheet({
  sources,
  current,
  question,
  onNavigate,
  onClose,
}: {
  sources: Numbered[];
  current: number | null;
  question?: string;
  onNavigate: (number: number) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const position = sources.findIndex((item) => item.number === current);
  const source = position >= 0 ? sources[position] : null;
  const terms = useMemo(() => highlightTerms(question), [question]);
  const open = source !== null;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus(), 40);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab" || !panel.current) return;
      const focusable = panel.current.querySelectorAll<HTMLElement>("button:not([disabled])");
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {source && (
        <motion.div className="fixed inset-0 z-[90]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-[#02060c]/60 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 36 }}
            className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-3xl border border-white/10 bg-ink-900 shadow-2xl shadow-black/60 sm:inset-y-3 sm:left-auto sm:right-3 sm:max-h-none sm:w-[440px] sm:rounded-3xl"
          >
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-white/15 sm:hidden" aria-hidden />
            <header className="flex items-start gap-3 border-b border-white/[0.07] p-5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent-400/30 to-indigo-600/30 text-accent-300 ring-1 ring-accent-300/20">
                <BookMarked className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-300/80">Source {source.number}</p>
                <h2 id={titleId} className="mt-0.5 text-base font-semibold leading-snug text-white">
                  {source.citation.book_name || "NCERT textbook"}
                </h2>
                {citationLocation(source.citation) && <p className="mt-1 text-xs text-slate-400">{citationLocation(source.citation)}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                data-autofocus
                aria-label="Close source"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50"
              >
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="chat-scroll flex-1 overflow-y-auto p-5">
              {citationPages(source.citation) && (
                <span className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-300">
                  <FileText className="h-3.5 w-3.5 text-slate-500" /> {citationPages(source.citation)}
                </span>
              )}
              {source.citation.excerpt ? (
                <blockquote className="relative rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4 text-[14px] leading-7 text-slate-300">
                  <span className="absolute -left-px top-4 bottom-4 w-0.5 rounded-full bg-gradient-to-b from-accent-400 to-glow-300" aria-hidden />
                  <Highlighted text={source.citation.excerpt} terms={terms} />
                </blockquote>
              ) : (
                <p className="text-sm text-slate-500">The passage text is not available for this older answer.</p>
              )}
              <p className="mt-4 text-[11px] leading-5 text-slate-500">
                This is the textbook passage the answer drew on. Words from your question are highlighted.
              </p>
            </div>
            {sources.length > 1 && (
              <footer className="flex items-center justify-between border-t border-white/[0.07] px-5 py-3 text-xs text-slate-500">
                <button
                  type="button"
                  disabled={position <= 0}
                  onClick={() => onNavigate(sources[position - 1].number)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 transition hover:bg-white/[0.05] hover:text-white disabled:opacity-30"
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </button>
                <span>{position + 1} of {sources.length}</span>
                <button
                  type="button"
                  disabled={position >= sources.length - 1}
                  onClick={() => onNavigate(sources[position + 1].number)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 transition hover:bg-white/[0.05] hover:text-white disabled:opacity-30"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </footer>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
