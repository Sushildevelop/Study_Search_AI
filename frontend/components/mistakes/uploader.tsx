"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Camera, ChevronLeft, ChevronRight, FileText, ImagePlus, ScanSearch, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SUBJECTS } from "@/lib/mistakes/meta";
import type { CheckLanguage, NewCheck } from "@/lib/mistakes/types";

export const MAX_FILES = 4;
const MAX_FILE_MB = 12;
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

type Item = { id: string; file: File; preview: string | null };

const selectClass =
  "w-full appearance-none rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-slate-100 outline-none transition focus:border-cyan-300/40";

export function Uploader({ onSubmit, disabled }: { onSubmit: (check: NewCheck) => Promise<void>; disabled?: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [subject, setSubject] = useState("");
  const [classLevel, setClassLevel] = useState(0);
  const [language, setLanguage] = useState<CheckLanguage>("en");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Release object URLs when the component goes away.
  useEffect(() => () => itemsRef.current.forEach((item) => item.preview && URL.revokeObjectURL(item.preview)), []);

  const add = (files: FileList | File[] | null) => {
    if (!files) return;
    setError("");
    const incoming: Item[] = [];
    for (const file of Array.from(files)) {
      if (!ACCEPT.split(",").includes(file.type)) {
        setError("Please add photos (JPG, PNG, WEBP) or a PDF. iPhone users: the camera button saves a JPG automatically.");
        continue;
      }
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        setError(`${file.name} is over ${MAX_FILE_MB} MB.`);
        continue;
      }
      incoming.push({ id: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`, file, preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : null });
    }
    setItems((current) => {
      const next = [...current, ...incoming];
      if (next.length > MAX_FILES) {
        setError(`Up to ${MAX_FILES} pages per check — check longer answers in parts.`);
        next.slice(MAX_FILES).forEach((item) => item.preview && URL.revokeObjectURL(item.preview));
      }
      return next.slice(0, MAX_FILES);
    });
  };

  const remove = (id: string) =>
    setItems((current) => {
      const target = current.find((item) => item.id === id);
      if (target?.preview) URL.revokeObjectURL(target.preview);
      return current.filter((item) => item.id !== id);
    });

  const move = (index: number, by: number) =>
    setItems((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(Math.max(0, Math.min(next.length, index + by)), 0, item);
      return next;
    });

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    add(event.dataTransfer.files);
  };

  const submit = async () => {
    if (!items.length) return;
    setSubmitting(true);
    setError("");
    try {
      await onSubmit({ files: items.map((item) => item.file), subject: subject || undefined, classLevel: classLevel || undefined, note, language });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`glow-border relative overflow-hidden rounded-[26px] bg-ink-900/90 transition-transform duration-300 ${dragging ? "scale-[1.01]" : ""}`}
      >
        <div className={`scan-grid absolute inset-0 transition-opacity duration-500 ${dragging ? "opacity-100" : "opacity-40"}`} />
        <div aria-hidden className="pointer-events-none absolute -left-20 -top-20 h-60 w-60 rounded-full bg-glow-300/10 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 -right-16 h-64 w-64 rounded-full bg-accent-500/15 blur-3xl" />

        <div className="relative p-5 sm:p-8">
          <AnimatePresence mode="popLayout">
            {items.length === 0 ? (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center py-6 text-center sm:py-10">
                <motion.span
                  animate={{ y: [0, -6, 0] }}
                  transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
                  className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-glow-300/25 to-accent-500/25 ring-1 ring-white/15"
                >
                  <ScanSearch className="h-8 w-8 text-cyan-100" />
                </motion.span>
                <h2 className="mt-5 text-lg font-semibold text-white">{dragging ? "Drop to add your pages" : "Add a photo or PDF of your answer"}</h2>
                <p className="mt-1.5 max-w-sm text-sm leading-6 text-slate-400">Maths, science, diagrams, theory — any subject. Up to {MAX_FILES} pages.</p>
                <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                  <Button onClick={() => cameraInput.current?.click()}>
                    <Camera className="h-4 w-4" /> Take a photo
                  </Button>
                  <Button variant="secondary" onClick={() => fileInput.current?.click()}>
                    <ImagePlus className="h-4 w-4" /> Choose files
                  </Button>
                </div>
              </motion.div>
            ) : (
              <motion.div key="files" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <AnimatePresence>
                    {items.map((item, index) => (
                      <motion.figure
                        key={item.id}
                        layout
                        initial={{ opacity: 0, scale: 0.85, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        transition={{ type: "spring", stiffness: 380, damping: 28 }}
                        className="group relative aspect-[3/4] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30"
                      >
                        {item.preview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.preview} alt={`Page ${index + 1}`} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center">
                            <FileText className="h-9 w-9 text-rose-300" />
                            <span className="line-clamp-2 break-all text-[11px] text-slate-400">{item.file.name}</span>
                          </div>
                        )}
                        {/* Literal black/white: these sit on the photo, whatever the theme. */}
                        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-[rgb(0_0_0/.8)] to-transparent p-2 pt-6">
                          <span className="rounded-md bg-[rgb(0_0_0/.5)] px-1.5 py-0.5 text-[10px] font-semibold text-[#fff]">{item.preview ? `Page ${index + 1}` : "PDF"}</span>
                          <span className="flex gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                            <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move earlier" className="grid h-6 w-6 place-items-center rounded-md bg-[rgb(0_0_0/.5)] text-[#fff] disabled:opacity-30">
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" onClick={() => move(index, 1)} disabled={index === items.length - 1} aria-label="Move later" className="grid h-6 w-6 place-items-center rounded-md bg-[rgb(0_0_0/.5)] text-[#fff] disabled:opacity-30">
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => remove(item.id)}
                          aria-label={`Remove ${item.file.name}`}
                          className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-[rgb(0_0_0/.6)] text-[#fff] backdrop-blur transition hover:bg-rose-500"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </motion.figure>
                    ))}
                  </AnimatePresence>
                  {items.length < MAX_FILES && (
                    <motion.button
                      layout
                      type="button"
                      onClick={() => fileInput.current?.click()}
                      className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 text-xs text-slate-400 transition hover:border-cyan-300/40 hover:bg-cyan-300/[0.04] hover:text-cyan-100"
                    >
                      <ImagePlus className="h-6 w-6" /> Add page
                    </motion.button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <input ref={fileInput} type="file" accept={ACCEPT} multiple hidden onChange={(event) => { add(event.target.files); event.target.value = ""; }} />
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(event) => { add(event.target.files); event.target.value = ""; }} />
      </div>

      <div className="app-card grid gap-3 rounded-[22px] border border-white/[0.07] bg-white/[0.025] p-4 sm:grid-cols-3 sm:p-5">
        <label className="block text-sm">
          <span className="mb-1.5 block text-xs font-medium text-slate-400">Subject</span>
          <select value={subject} onChange={(event) => setSubject(event.target.value)} className={selectClass}>
            {SUBJECTS.map(([value, label]) => <option key={value} value={value} className="bg-slate-900">{label}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block text-xs font-medium text-slate-400">Class</span>
          <select value={classLevel} onChange={(event) => setClassLevel(Number(event.target.value))} className={selectClass}>
            <option value={0} className="bg-slate-900">Auto-detect</option>
            {Array.from({ length: 7 }, (_, index) => index + 6).map((level) => <option key={level} value={level} className="bg-slate-900">Class {level}</option>)}
          </select>
        </label>
        <div className="text-sm">
          <span className="mb-1.5 block text-xs font-medium text-slate-400">Explain in</span>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
            {([["en", "English"], ["hi", "हिंदी"], ["hinglish", "Hinglish"]] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setLanguage(value)}
                aria-pressed={language === value}
                className={`relative rounded-lg py-1.5 text-xs font-medium transition ${language === value ? "text-slate-950" : "text-slate-400 hover:text-white"}`}
              >
                {language === value && <motion.span layoutId="language-pill" className="absolute inset-0 rounded-lg bg-cyan-300" transition={{ type: "spring", stiffness: 500, damping: 35 }} />}
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>
        </div>
        <label className="block text-sm sm:col-span-3">
          <span className="mb-1.5 block text-xs font-medium text-slate-400">The question <span className="text-slate-600">(optional — helps when it isn&apos;t written on the page)</span></span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value.slice(0, 1000))}
            rows={2}
            placeholder="e.g. Q5. Find the roots of 2x² − 7x + 3 = 0"
            className="w-full resize-none rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-cyan-300/40"
          />
        </label>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-5 text-slate-500">Tip: shoot straight from above in good light, with the whole answer in frame.</p>
        <Button onClick={() => void submit()} loading={submitting} disabled={!items.length || disabled} className="!px-6 !py-3 text-[15px] shadow-lg shadow-cyan-500/20">
          <Sparkles className="h-4 w-4" /> {submitting ? "Uploading…" : "Find my mistakes"}
        </Button>
      </div>
    </div>
  );
}
