"use client";

import { Check, Copy } from "lucide-react";
import { memo, useMemo, useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { linkCitations } from "@/lib/chat/format";
import { CitationChip } from "./sources";

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "props" in node) return textOf((node as { props: { children?: ReactNode } }).props.children);
  return "";
}

function CodeBlock({ language, children }: { language: string | null; children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(textOf(children).replace(/\n$/, ""));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard can be blocked (insecure context); the code stays selectable.
    }
  };
  return (
    <div className="group/code my-4 overflow-hidden rounded-xl border border-white/[0.08] bg-[var(--app-code,#060c18)]">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-1.5 text-[11px] text-slate-500">
        <span className="font-medium uppercase tracking-wider">{language ?? "code"}</span>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="chat-scroll overflow-x-auto p-4 text-[13px] leading-6 text-slate-200">
        <code className="font-mono">{children}</code>
      </pre>
    </div>
  );
}

const components: Components = {
  a({ href, children }) {
    const cite = href?.match(/^#cite-(\d+)$/);
    if (cite) return <CitationChip number={Number(cite[1])} />;
    return (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">
        {children}
      </a>
    );
  },
  table({ children }) {
    return (
      <div className="chat-scroll my-4 overflow-x-auto rounded-xl border border-white/[0.08]">
        <table>{children}</table>
      </div>
    );
  },
  pre({ children }) {
    // react-markdown wraps fenced code in <pre><code class="language-x">; render the block ourselves.
    const child = Array.isArray(children) ? children[0] : children;
    const className = (child as { props?: { className?: string } })?.props?.className ?? "";
    const language = className.match(/language-([\w-]+)/)?.[1] ?? null;
    return <CodeBlock language={language}>{(child as { props?: { children?: ReactNode } })?.props?.children}</CodeBlock>;
  },
  // Answers never need remote images; skipping them avoids tracking pixels from model output.
  img: () => null,
};

/** Safe Markdown for tutor answers: no raw HTML, GFM tables, citation chips for [n] markers. */
export const AnswerMarkdown = memo(function AnswerMarkdown({ text }: { text: string }) {
  const source = useMemo(() => linkCitations(text), [text]);
  return (
    <div className="answer-prose">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {source}
      </ReactMarkdown>
    </div>
  );
});
