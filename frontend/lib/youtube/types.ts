import type { ChatLanguage } from "@/lib/chat/types";

export type Video = {
  video_id: string;
  title: string;
  description: string;
  channel_id: string;
  channel_title: string;
  published_at: string;
  thumbnail_url: string | null;
  video_url: string;
  embed_url: string;
  relevance_score: number;
  reason: string;
};

export type VideoRequest = { query: string; language?: ChatLanguage; subject?: string | null; class_level?: number | null; limit?: number };
export type VideoResults = { query: string; language: string; results: Video[]; cached: boolean; total: number };
