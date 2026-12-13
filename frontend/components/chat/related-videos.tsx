"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ExternalLink, PlayCircle, Youtube } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { ApiError, errorMessage } from "@/lib/api/errors";
import type { ChatLanguage } from "@/lib/chat/types";
import { youtubeApi } from "@/lib/youtube/api";
import type { Video } from "@/lib/youtube/types";

type State = { kind: "idle" } | { kind: "loading" } | { kind: "ready"; videos: Video[] } | { kind: "error"; message: string };

/**
 * Supplementary YouTube lessons for the question, fetched only on request (they are not the tutoring source
 * and do not use the daily AI question allowance).
 */
export function RelatedVideos({ question, language }: { question: string; language: ChatLanguage }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [playing, setPlaying] = useState<Video | null>(null);

  const load = async () => {
    setState({ kind: "loading" });
    try {
      const result = await youtubeApi.recommend({ query: question.slice(0, 300), language, limit: 3 });
      setState({ kind: "ready", videos: result.results });
    } catch (error) {
      const unavailable = error instanceof ApiError && error.status === 503;
      setState({ kind: "error", message: unavailable ? "Video suggestions are not available right now." : errorMessage(error) });
    }
  };

  if (question.trim().length < 2) return null;

  return (
    <div className="mt-2">
      {state.kind === "idle" && (
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3.5 py-1.5 text-[12.5px] font-medium text-slate-300 transition hover:border-rose-300/30 hover:text-white"
        >
          <Youtube className="h-4 w-4 text-rose-400" /> Watch related videos
        </button>
      )}

      {state.kind === "loading" && (
        <div className="mt-1 grid gap-2 sm:grid-cols-3" aria-busy="true" aria-label="Finding videos">
          {[0, 1, 2].map((item) => <div key={item} className="shimmer aspect-video rounded-xl" />)}
        </div>
      )}

      {state.kind === "error" && (
        <p className="text-xs text-slate-500">
          {state.message}{" "}
          <button type="button" onClick={() => void load()} className="font-medium text-slate-300 underline underline-offset-2">Try again</button>
        </p>
      )}

      {state.kind === "ready" && (
        <AnimatePresence>
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              <Youtube className="h-3.5 w-3.5 text-rose-400" /> Related videos · from YouTube, not NCERT
            </div>
            {state.videos.length === 0 ? (
              <p className="text-xs text-slate-500">No suitable educational videos were found for this question.</p>
            ) : (
              <ul className="grid gap-2.5 sm:grid-cols-3">
                {state.videos.map((video, index) => (
                  <motion.li key={video.video_id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.07 }}>
                    <button
                      type="button"
                      onClick={() => setPlaying(video)}
                      className="group block w-full overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.03] text-left transition hover:border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50"
                    >
                      <span className="relative block aspect-video overflow-hidden bg-black/40">
                        {video.thumbnail_url && (
                          <img src={video.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                        )}
                        <span className="absolute inset-0 grid place-items-center bg-black/20 opacity-90 transition group-hover:bg-black/10">
                          <PlayCircle className="h-9 w-9 text-white drop-shadow-lg transition group-hover:scale-110" />
                        </span>
                      </span>
                      <span className="block p-2.5">
                        <span className="line-clamp-2 text-[12.5px] font-medium leading-snug text-slate-100">{video.title}</span>
                        <span className="mt-1 block truncate text-[11px] text-slate-500">{video.channel_title}</span>
                      </span>
                    </button>
                  </motion.li>
                ))}
              </ul>
            )}
          </motion.div>
        </AnimatePresence>
      )}

      <Modal
        open={playing !== null}
        onClose={() => setPlaying(null)}
        title={<span className="line-clamp-1 block pr-10 text-base">{playing?.title ?? "Video"}</span>}
        className="!max-w-3xl"
      >
        {playing && (
          <div className="p-6 pt-4">
            <div className="aspect-video overflow-hidden rounded-xl bg-black">
              <iframe
                src={`${playing.embed_url}${playing.embed_url.includes("?") ? "&" : "?"}autoplay=1&rel=0`}
                title={playing.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full"
              />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 text-xs text-slate-400">
              <span className="truncate">{playing.channel_title}</span>
              <a href={playing.video_url} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-slate-300 hover:text-white">
                Open on YouTube <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
