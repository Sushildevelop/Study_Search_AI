import { apiRequest } from "@/lib/api/client";
import type { VideoRequest, VideoResults } from "./types";

export const youtubeApi = {
  /** Educational videos for a topic. Does not use the daily AI question allowance. */
  recommend: (body: VideoRequest) => apiRequest<VideoResults>("/youtube/recommendations", { body }),
};
