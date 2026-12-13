"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, BookOpen, CheckCircle2, FileUp, Loader2, Plus, RotateCcw, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AddBookDialog } from "@/components/admin/add-book-dialog";
import { StatusPill } from "@/components/billing/status-pill";
import { Empty } from "@/components/dashboard/primitives";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { adminDashboardApi, libraryApi, type BookFilters, type JobFilters } from "@/lib/admin/api";
import { relativeTime } from "@/lib/admin/format";
import type { IngestionJob, IngestionStatus, NCERTBook } from "@/lib/admin/types";
import { errorMessage } from "@/lib/api/errors";
import type { Page } from "@/lib/billing/types";

const PAGE_SIZE = 25;
const JOB_PAGE_SIZE = 10;
const POLL_MS = 4000;
const BOOK_STATUS = {
  active: { label: "Active", tone: "emerald" },
  inactive: { label: "Inactive", tone: "slate" },
  archived: { label: "Archived", tone: "slate" },
} as const;
const JOB_STATUS: Record<IngestionStatus, { label: string; tone: "cyan" | "emerald" | "amber" | "rose" | "slate" }> = {
  pending: { label: "Queued", tone: "slate" },
  processing: { label: "Processing", tone: "cyan" },
  completed: { label: "Indexed", tone: "emerald" },
  failed: { label: "Failed", tone: "rose" },
  cancelled: { label: "Cancelled", tone: "amber" },
};
const LANGUAGE: Record<string, string> = { en: "English", hi: "Hindi" };

type Notice = { tone: "success" | "error"; message: string } | null;

export default function AdminLibraryPage() {
  const [filters, setFilters] = useState<BookFilters>({ page: 1, page_size: PAGE_SIZE, active_only: false });
  const [books, setBooks] = useState<Page<NCERTBook> | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>(null);
  const [adding, setAdding] = useState(false);
  const [busyBook, setBusyBook] = useState<string | null>(null);
  const [jobsKey, setJobsKey] = useState(0);
  const uploadTarget = useRef<NCERTBook | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadBooks = useCallback(async (current: BookFilters) => {
    setLoading(true);
    try {
      setBooks(await adminDashboardApi.books(current));
    } catch (err) {
      setNotice({ tone: "error", message: errorMessage(err) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBooks(filters);
  }, [filters, loadBooks]);

  const replaceBook = (updated: NCERTBook) =>
    setBooks((current) => current && { ...current, items: current.items.map((book) => (book.id === updated.id ? updated : book)) });

  const toggleActive = async (book: NCERTBook) => {
    setBusyBook(book.id);
    try {
      const updated = await libraryApi.updateBook(book.id, { status: book.status === "active" ? "inactive" : "active" });
      replaceBook(updated);
      setNotice({
        tone: "success",
        message: updated.status === "active" ? `${updated.name} is answering questions again.` : `${updated.name} is hidden from the tutor.`,
      });
    } catch (err) {
      setNotice({ tone: "error", message: errorMessage(err) });
    } finally {
      setBusyBook(null);
    }
  };

  const chooseFile = (book: NCERTBook) => {
    uploadTarget.current = book;
    fileInput.current?.click();
  };

  const upload = async (file: File | undefined) => {
    const book = uploadTarget.current;
    if (fileInput.current) fileInput.current.value = "";
    if (!book || !file) return;
    setBusyBook(book.id);
    try {
      await libraryApi.upload(book.id, file);
      setNotice({ tone: "success", message: `${file.name} uploaded. Indexing runs in the background; progress is shown below.` });
      setJobsKey((value) => value + 1);
    } catch (err) {
      setNotice({ tone: "error", message: errorMessage(err) });
    } finally {
      setBusyBook(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Knowledge operations"
        title="NCERT library"
        description="Add books, upload their PDFs and watch them become searchable. Only text-layer PDFs can be indexed; scanned books are rejected with a clear error."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" /> Add book
          </Button>
        }
      />

      <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(event) => void upload(event.target.files?.[0])} />

      <AnimatePresence>
        {notice && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-5">
            <Alert tone={notice.tone}>{notice.message}</Alert>
          </motion.div>
        )}
      </AnimatePresence>

      <section className="mt-6 overflow-hidden rounded-[22px] border border-white/[0.07] app-card bg-gradient-to-b from-white/[0.04] to-white/[0.01]">
        <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center">
          <select
            aria-label="Class"
            value={filters.class_level ?? ""}
            onChange={(event) => setFilters({ ...filters, class_level: event.target.value ? Number(event.target.value) : undefined, page: 1 })}
            className="rounded-xl border border-white/[0.08] bg-black/10 px-3 py-2 text-sm text-slate-300 outline-none"
          >
            <option value="" className="bg-slate-900">All classes</option>
            {Array.from({ length: 12 }, (_, index) => index + 1).map((level) => (
              <option key={level} value={level} className="bg-slate-900">Class {level}</option>
            ))}
          </select>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-400">
            <input
              type="checkbox"
              checked={filters.active_only}
              onChange={() => setFilters({ ...filters, active_only: !filters.active_only, page: 1 })}
              className="h-4 w-4 accent-indigo-400"
            />
            Only current, active books
          </label>
        </div>

        {books && books.items.length === 0 ? (
          <div className="p-6">
            <Empty icon={<BookOpen className="h-5 w-5" />} title="No books yet" detail="Add a book, then upload its PDF to make it searchable by the tutor." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead className="bg-black/10 text-[11px] uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Book</th>
                  <th className="px-4 py-3.5 font-medium">Class</th>
                  <th className="px-4 py-3.5 font-medium">Subject</th>
                  <th className="px-4 py-3.5 font-medium">Medium</th>
                  <th className="px-4 py-3.5 font-medium">Version</th>
                  <th className="px-4 py-3.5 font-medium">Status</th>
                  <th className="px-5 py-3.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className={loading ? "opacity-60" : undefined}>
                {books?.items.map((book) => (
                  <tr key={book.id} className="border-t border-white/[0.05] transition hover:bg-white/[0.02]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-100">{book.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{book.code}</div>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-slate-300">{book.class_level}</td>
                    <td className="px-4 py-3.5 text-slate-300">{book.subject}</td>
                    <td className="px-4 py-3.5 text-slate-400">{LANGUAGE[book.language] ?? book.language}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-400">
                      {book.version}
                      {!book.is_current_version && <span className="ml-2 font-sans text-[10px] text-slate-600">superseded</span>}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusPill {...(BOOK_STATUS[book.status] ?? BOOK_STATUS.inactive)} />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-1.5">
                        <Button variant="secondary" className="!px-3 !py-1.5 text-xs" onClick={() => chooseFile(book)} disabled={busyBook === book.id}>
                          {busyBook === book.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />} Upload PDF
                        </Button>
                        <Button variant="ghost" className="!px-3 !py-1.5 text-xs" onClick={() => void toggleActive(book)} disabled={busyBook === book.id}>
                          {book.status === "active" ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!books && loading && (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-slate-500">Loading books…</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={filters.page} pageSize={filters.page_size} total={books?.total ?? null} noun="book" disabled={loading} onPageChange={(page) => setFilters({ ...filters, page })} />
      </section>

      <IngestionJobs reloadKey={jobsKey} onNotice={setNotice} />

      <AddBookDialog
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(book) => {
          setNotice({ tone: "success", message: `${book.name} created. Upload its PDF to make it searchable.` });
          void loadBooks(filters);
        }}
      />
    </div>
  );
}

function IngestionJobs({ reloadKey, onNotice }: { reloadKey: number; onNotice: (notice: Notice) => void }) {
  const [filters, setFilters] = useState<JobFilters>({ page: 1, page_size: JOB_PAGE_SIZE });
  const [jobs, setJobs] = useState<Page<IngestionJob> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setJobs(await libraryApi.jobs(filters));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [filters]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  // Poll only while something is queued or running.
  const running = jobs?.items.some((job) => job.status === "pending" || job.status === "processing") ?? false;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => document.visibilityState === "visible" && void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [running, load]);

  const act = async (job: IngestionJob, action: "retry" | "cancel") => {
    setBusy(job.id);
    try {
      await (action === "retry" ? libraryApi.retry(job.id) : libraryApi.cancel(job.id));
      onNotice({ tone: "success", message: action === "retry" ? "Job re-queued." : "Job cancelled; partial content is removed." });
      await load();
    } catch (err) {
      onNotice({ tone: "error", message: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mt-6 overflow-hidden rounded-[22px] border border-white/[0.07] app-card bg-gradient-to-b from-white/[0.04] to-white/[0.01]">
      <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[15px] font-semibold text-white">Ingestion jobs</h2>
          <p className="text-xs text-slate-500">{running ? "Updating live while jobs run." : "Newest first."}</p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Job status">
          {([undefined, "processing", "pending", "failed", "completed"] as (IngestionStatus | undefined)[]).map((status) => (
            <button
              key={status ?? "all"}
              type="button"
              role="radio"
              aria-checked={filters.status === status}
              onClick={() => setFilters({ ...filters, status, page: 1 })}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${filters.status === status ? "bg-accent-500/25 text-white ring-1 ring-accent-300/30" : "text-slate-400 hover:text-slate-200"}`}
            >
              {status ? JOB_STATUS[status].label : "All"}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="p-4"><Alert tone="error">{error}</Alert></div>}

      {jobs && jobs.items.length === 0 ? (
        <div className="p-6">
          <Empty icon={<FileUp className="h-5 w-5" />} title="No ingestion jobs" detail="Upload a PDF for a book above to start one." />
        </div>
      ) : (
        <ul>
          {jobs?.items.map((job) => {
            const active = job.status === "pending" || job.status === "processing";
            return (
              <li key={job.id} className="flex flex-col gap-3 border-t border-white/[0.05] px-5 py-4 first:border-0 sm:flex-row sm:items-center">
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${job.status === "failed" ? "bg-rose-400/10 text-rose-300" : job.status === "completed" ? "bg-emerald-300/10 text-emerald-300" : "bg-white/[0.05] text-slate-300"}`}>
                  {job.status === "failed" ? <AlertTriangle className="h-4 w-4" /> : job.status === "completed" ? <CheckCircle2 className="h-4 w-4" /> : active ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-100">{job.book_name ?? "Deleted book"}</span>
                    <StatusPill {...JOB_STATUS[job.status]} pulse={job.status === "processing"} />
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-500">
                    {job.filename ?? "document.pdf"} · {relativeTime(job.updated_at)} · attempt {Math.max(1, job.attempts)}
                    {job.status === "completed" && ` · ${job.pages_processed} pages, ${job.chunks_embedded} chunks indexed`}
                  </div>
                  {active && (
                    <div className="mt-2 flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-cyan-300/10">
                        <motion.div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-indigo-400" initial={false} animate={{ width: `${job.progress_percent}%` }} transition={{ duration: 0.6 }} />
                      </div>
                      <span className="text-[11px] tabular-nums text-slate-400">{job.progress_percent}%</span>
                    </div>
                  )}
                  {job.error_message && <p className="mt-1.5 text-xs text-rose-200/80">{job.error_message}</p>}
                </div>
                <div className="flex shrink-0 gap-1.5">
                  {(job.status === "failed" || job.status === "cancelled") && (
                    <Button variant="secondary" className="!px-3 !py-1.5 text-xs" loading={busy === job.id} onClick={() => void act(job, "retry")}>
                      {busy !== job.id && <RotateCcw className="h-3.5 w-3.5" />} Retry
                    </Button>
                  )}
                  {active && (
                    <Button variant="ghost" className="!px-3 !py-1.5 text-xs" loading={busy === job.id} onClick={() => void act(job, "cancel")}>
                      Cancel
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
          {!jobs && <li className="px-5 py-10 text-center text-sm text-slate-500">Loading jobs…</li>}
        </ul>
      )}
      {jobs && jobs.total > JOB_PAGE_SIZE && (
        <Pagination page={filters.page} pageSize={filters.page_size} total={jobs.total} noun="job" onPageChange={(page) => setFilters({ ...filters, page })} />
      )}
    </section>
  );
}
