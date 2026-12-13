import { apiRequest } from "@/lib/api/client";
import type { LearnerList, Resolution, ReviewFilter, ReviewItem, ReviewList, StaffOverview, StaffRange } from "./types";

export type LearnerFilters = { page: number; page_size: number; q?: string; sort: "recent" | "active" };

export const staffApi = {
  overview: (range: StaffRange) => apiRequest<StaffOverview>("/staff/overview", { query: { range } }),
  reviews: (status: ReviewFilter, page: number, page_size = 20) =>
    apiRequest<ReviewList>("/staff/reviews", { query: { status, page, page_size } }),
  resolve: (id: string, resolution: Resolution, note?: string) =>
    apiRequest<ReviewItem>(`/staff/reviews/${encodeURIComponent(id)}`, { body: { resolution, note: note || undefined } }),
  learners: (filters: LearnerFilters) => apiRequest<LearnerList>("/staff/learners", { query: filters }),
};
