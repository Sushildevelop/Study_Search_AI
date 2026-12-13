import { apiRequest } from "@/lib/api/client";
import type { Page } from "@/lib/billing/types";
import type { AdminDashboard, AuditEntry, DashboardRange, IngestionJob, IngestionStatus, LearnerWorkspace, NCERTBook, NewBook, StaffMemberList, StaffWorkspace } from "./types";

export type StaffMemberFilters = { page: number; page_size: number; q?: string };
export type AuditFilters = { page: number; page_size: number; action?: string; actor_user_id?: string; target_id?: string };
export type BookFilters = { page: number; page_size: number; class_level?: number; active_only: boolean };
export type JobFilters = { page: number; page_size: number; book_id?: string; status?: IngestionStatus };

const books = "/admin/ncert/books";
const ingestion = "/admin/ncert/ingestion";

export const adminDashboardApi = {
  dashboard: (range: DashboardRange) => apiRequest<AdminDashboard>("/admin/dashboard", { query: { range } }),
  auditLogs: (filters: AuditFilters) => apiRequest<Page<AuditEntry>>("/admin/audit-logs", { query: filters }),
  /** One learner's workspace by id (admin only; each view is audited). */
  learnerWorkspace: (userId: string) => apiRequest<LearnerWorkspace>(`/admin/learners/${encodeURIComponent(userId)}/workspace`),
  staffMembers: (filters: StaffMemberFilters) => apiRequest<StaffMemberList>("/admin/staff-members", { query: filters }),
  /** One staff member's review work by id (admin only; each view is audited). */
  staffWorkspace: (userId: string) => apiRequest<StaffWorkspace>(`/admin/staff-members/${encodeURIComponent(userId)}/workspace`),
  books: ({ active_only, ...filters }: BookFilters) =>
    apiRequest<Page<NCERTBook>>(books, { query: { ...filters, active_only: String(active_only) } }),
};

export const libraryApi = {
  createBook: (body: NewBook) => apiRequest<NCERTBook>(books, { body }),
  updateBook: (id: string, body: Partial<Pick<NCERTBook, "name" | "status" | "is_current_version">>) =>
    apiRequest<NCERTBook>(`${books}/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  /** Uploads a text-layer PDF and queues it for chunking and indexing. */
  upload: (bookId: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiRequest<{ job_id: string; document_id: string; status: IngestionStatus }>(
      `${ingestion}/books/${encodeURIComponent(bookId)}/documents`,
      { method: "POST", body: form },
    );
  },
  jobs: (filters: JobFilters) => apiRequest<Page<IngestionJob>>(`${ingestion}/jobs`, { query: filters }),
  retry: (jobId: string) => apiRequest<{ status: IngestionStatus }>(`${ingestion}/jobs/${encodeURIComponent(jobId)}/retry`, { method: "POST" }),
  cancel: (jobId: string) => apiRequest<{ status: IngestionStatus }>(`${ingestion}/jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" }),
};
