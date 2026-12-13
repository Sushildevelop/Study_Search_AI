import { apiRequest } from "@/lib/api/client";
import type { LearningInsights, UsageStatus } from "./types";

export const usageApi = {
  me: () => apiRequest<UsageStatus>("/usage/me"),
  insights: () => apiRequest<LearningInsights>("/usage/insights"),
};
