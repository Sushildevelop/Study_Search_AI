"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Eye, EyeOff, HelpCircle } from "lucide-react";
import { useState } from "react";
import type { Box, Finding } from "@/lib/mistakes/types";

export type Pin = Finding & { number: number; anchor: Box | null };

const pct = (value: number) => `${value / 10}%`;

function boxStyle(box: Box) {
  return { left: pct(box[0]), top: pct(box[1]), width: pct(box[2] - box[0]), height: pct(box[3] - box[1]) };
}

/**
 * The student's own page with each mistake outlined and pinned. Selecting a pin (or its card) spotlights that
 * region and dims the rest of the page.
 */
export function PageViewer({ images, sizes, pins, unreadable, page, onPage, selected, onSelect }: {
  images: (string | null)[];
  sizes: { width: number; height: number }[];
  pins: Pin[];
  unreadable: { page: number; box: Box | null }[];
  page: number;
  onPage: (page: number) => void;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [marks, setMarks] = useState(true);
  const size = sizes[page - 1] ?? { width: 3, height: 4 };
  const onPage_ = pins.filter((pin) => pin.page === page && pin.anchor);
  const image = images[page - 1];

  return (
    <div className="overflow-hidden rounded-[22px] border border-white/[0.08] bg-ink-900/80 shadow-2xl shadow-black/40">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-2.5">
        <div className="text-xs text-slate-400">
          Page <span className="font-semibold text-slate-200">{page}</span> of {images.length}
          <span className="mx-2 text-slate-600">·</span>
          {onPage_.length === 0 ? "no mistakes pinned here" : `${onPage_.length} mistake${onPage_.length === 1 ? "" : "s"} pinned`}
        </div>
        <button
          type="button"
          onClick={() => setMarks((value) => !value)}
          aria-pressed={marks}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
        >
          {marks ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} {marks ? "Hide marks" : "Show marks"}
        </button>
      </div>

      <div className="relative bg-black/30 p-3 sm:p-4">
        <div className="relative mx-auto overflow-hidden rounded-xl bg-white/[0.03]" style={{
            aspectRatio: `${size.width} / ${size.height}`,
            // Cap by height without breaking the aspect ratio, so the overlay boxes stay aligned with the image.
            width: `min(100%, calc(78vh * ${size.width / size.height}))`,
          }}>
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- private data URL, not an optimisable asset
            <img src={image} alt={`Your answer, page ${page}`} className="h-full w-full select-none object-contain" draggable={false} />
          ) : (
            <div className="shimmer absolute inset-0" aria-label="Loading page" />
          )}

          <AnimatePresence>
            {marks && image && (
              <motion.div key={`marks-${page}`} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                {unreadable.filter((region) => region.page === page && region.box).map((region, index) => (
                  <div
                    key={`unreadable-${index}`}
                    className="absolute grid place-items-center rounded-md border border-dashed border-slate-300/40 bg-[repeating-linear-gradient(135deg,rgb(148_163_184/.12)_0_6px,transparent_6px_12px)]"
                    style={boxStyle(region.box!)}
                    title="We couldn't read this part"
                  >
                    <HelpCircle className="h-4 w-4 text-slate-300/70" />
                  </div>
                ))}

                {onPage_.map((pin, index) => {
                  const active = selected === pin.id;
                  const major = pin.severity === "major" && !pin.disputed;
                  const tone = pin.disputed ? "slate" : major ? "rose" : "amber";
                  return (
                    <motion.button
                      key={pin.id}
                      type="button"
                      onClick={() => onSelect(active ? null : pin.id)}
                      aria-label={`Mistake ${pin.number}: ${pin.title}`}
                      className={`group absolute rounded-md border-2 outline-none transition-[background-color,border-color] duration-300 ${
                        tone === "rose" ? "border-rose-400/80 hover:bg-rose-400/10" : tone === "amber" ? "border-amber-300/80 hover:bg-amber-300/10" : "border-slate-400/60"
                      } ${active ? (tone === "rose" ? "bg-rose-400/[0.14]" : "bg-amber-300/[0.12]") : "bg-transparent"}`}
                      style={{
                        ...boxStyle(pin.anchor!),
                        // Spotlight: a huge shadow dims everything outside the selected region.
                        boxShadow: active ? "0 0 0 9999px rgb(2 6 23 / 0.5), 0 0 24px 2px rgb(251 113 133 / 0.35)" : undefined,
                        zIndex: active ? 20 : 10,
                      }}
                      initial={{ opacity: 0, scale: 1.08 }}
                      animate={{ opacity: selected && !active ? 0.45 : 1, scale: 1 }}
                      transition={{ delay: 0.25 + index * 0.12, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    >
                      <motion.span
                        className={`absolute -left-3 -top-3 grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold text-[#fff] shadow-lg ring-2 ring-ink-950 ${
                          tone === "rose" ? "bg-rose-500" : tone === "amber" ? "bg-amber-500" : "bg-slate-500"
                        } ${pin.first_error && !active ? "error-pulse" : ""}`}
                        initial={{ y: -22, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        transition={{ delay: 0.35 + index * 0.12, type: "spring", stiffness: 520, damping: 18 }}
                      >
                        {pin.number}
                      </motion.span>
                    </motion.button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto border-t border-white/[0.06] p-3">
          {images.map((src, index) => {
            const count = pins.filter((pin) => pin.page === index + 1).length;
            return (
              <button
                key={index}
                type="button"
                onClick={() => onPage(index + 1)}
                aria-current={page === index + 1 ? "page" : undefined}
                className={`relative h-16 w-12 shrink-0 overflow-hidden rounded-lg border transition ${
                  page === index + 1 ? "border-accent-300/70 ring-2 ring-accent-400/30" : "border-white/10 opacity-60 hover:opacity-100"
                }`}
              >
                {src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt={`Page ${index + 1}`} className="h-full w-full object-cover" />
                ) : (
                  <span className="shimmer absolute inset-0" />
                )}
                {count > 0 && (
                  <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-[#fff]">{count}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
