import { apiRequest } from "@/lib/api/client";
import type { Explainer } from "./types";

const path = (messageId: string) => `/chat/messages/${encodeURIComponent(messageId)}/explainer`;

export const explainerApi = {
  /** The saved explainer; free to replay. 404 when none has been made yet. */
  get: (messageId: string) => apiRequest<Explainer>(path(messageId)),
  /** Builds one from a grounded answer (costs one AI question), or returns the saved one. */
  create: (messageId: string) => apiRequest<Explainer>(path(messageId), { method: "POST" }),
};
