import { apiRequest } from "@/lib/api/client";
import type { UsageStatus } from "./types";

export const usageApi = {
  me: () => apiRequest<UsageStatus>("/usage/me"),
};
