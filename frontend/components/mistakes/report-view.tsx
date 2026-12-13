"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  BadgeCheck, Calculator, Check, ChevronDown, CircleDashed, Lightbulb, PartyPopper, ShieldCheck, Sparkles, Target, Trash2, Upload, X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { rise, stagger } from "@/components/dashboard/primitives";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { categoryMeta, TONE_CHIP, TONE_FILL, VERDICTS } from "@/lib/mistakes/meta";
import type { CheckDetail, QuestionResult, Report } from "@/lib/mistakes/types";
import { FindingCard } from "./finding-card";
import { PageViewer, type Pin } from "./page-viewer";
import { ScoreRing } from "./score-ring";

const title = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function headline(report: Report): { text: string; tone: string } {
  const live = report.findings.filter((finding) => !finding.disputed);
  if (live.length === 0) return { text: "No mistakes found. Brilliant work!", tone: "from-emerald-300 via-teal-200 to-glow-300" };
  const major = live.filter((finding) => finding.severity === "major").length;
  if (major === 0) return { text: `Almost perfect — ${live.length} small thing${live.length === 1 ? "" : "s"} to polish`, tone: "from-amber-200 via-yellow-100 to-emerald-200" };
  return { text: `${live.length} mistake${live.length === 1 ? "" : "s"} found — each one is a lesson`, tone: "from-rose-300 via-orange-200 to-amber-200" };
}

/** Stacked bar of mistake kinds, with a legend. */
function MistakeMix({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  if (!total) return null;
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-white/[0.05]">
        {entries.map(([category, count], index) => (
          <motion.span
            key={category}
            className="h-full first:rounded-l-full last:rounded-r-full"
            style={{ background: TONE_FILL[categoryMeta(category).tone] }}
            initial={{ width: 0 }}
            animate={{ width: `${(count / total) * 100}%` }}
            transition={{ delay: 0.3 + index * 0.08, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
            title={`${categoryMeta(category).label}: ${count}`}
          />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {entries.map(([category, count]) => {
          const meta = categoryMeta(category);
          const Icon = meta.icon;
          return (
            <span key={category} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${TONE_CHIP[meta.tone]}`}>
              <Icon className="h-3 w-3" /> {meta.label} <span className="tabular-nums opacity-70">{count}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function QuestionCard({ question, flagged, onStep }: { question: QuestionResult; flagged: Map<string, number>; onStep: (stepId: string) => void }) {
  const [open, setOpen] = useState(false);
  const verdict = VERDICTS[question.verdict] ?? VERDICTS.partially_correct;
  return (
    <motion.section variants={rise} className="rounded-[22px] border border-white/[0.07] bg-gradient-to-b from-white/[0.04] to-white/[0.01] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            {question.number ? `Question ${question.number}` : "Question"}{question.topic && ` · ${question.topic}`}
          </div>
          {question.question_text && <p className="mt-1.5 text-[15px] font-medium leading-6 text-white">{question.question_text}</p>}
        </div>
        <div className="flex items-center gap-2">
          {question.marks_total !== null && question.marks_awarded !== null && (
            <span className="rounded-full bg-white/[0.05] px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-200 ring-1 ring-white/10">
              {question.marks_awarded} / {question.marks_total} marks
            </span>
          )}
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${verdict.chip}`}>{verdict.label}</span>
        </div>
      </div>

      {question.steps.length > 0 && (
        <div className="mt-5">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Your working</div>
          <ol className="space-y-1">
            {question.steps.map((step) => {
              const number = flagged.get(step.id);
              return (
                <li key={step.id}>
                  <button
                    type="button"
                    onClick={() => number && onStep(step.id)}
                    className={`flex w-full items-start gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition ${
                      number ? "bg-rose-400/[0.06] text-rose-50 hover:bg-rose-400/[0.1]" : "cursor-default text-slate-300"
                    }`}
                  >
                    <span
                      className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${
                        step.ok === false ? "bg-rose-500/90 text-[#fff]" : step.ok ? "bg-emerald-400/90 text-ink-950" : "bg-white/[0.07] text-slate-500"
                      }`}
                    >
                      {step.ok === false ? <X className="h-3 w-3" strokeWidth={3} /> : step.ok ? <Check className="h-3 w-3" strokeWidth={3} /> : <CircleDashed className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 flex-1 break-words font-mono text-[13px] leading-6">{step.text}</span>
                    {number && <span className="shrink-0 rounded-full bg-rose-500 px-1.5 text-[10px] font-bold leading-5 text-[#fff]">{number}</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {(question.final_answer || question.reference_answer) && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-white/[0.06] bg-black/20 px-3.5 py-2.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-500">Your answer</div>
            <div className="mt-0.5 text-sm text-slate-100">{question.final_answer || "—"}</div>
          </div>
          <div className="rounded-xl border border-emerald-300/15 bg-emerald-300/[0.04] px-3.5 py-2.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-emerald-300/80">Expected answer</div>
            <div className="mt-0.5 text-sm text-emerald-50">{question.reference_answer || "—"}</div>
          </div>
        </div>
      )}

      {question.reference_steps.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-accent-300 transition hover:bg-accent-400/10"
          >
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} /> {open ? "Hide" : "See"} the full solution
          </button>
          <AnimatePresence initial={false}>
            {open && (
              <motion.ol
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="mt-2 space-y-1.5 overflow-hidden"
              >
                {question.reference_steps.map((line, index) => (
                  <motion.li
                    key={index}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.06 }}
                    className="flex gap-3 rounded-xl bg-white/[0.025] px-3 py-2 text-sm leading-6 text-slate-200"
                  >
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent-500/20 text-[10px] font-bold text-accent-200">{index + 1}</span>
                    <span className="min-w-0 break-words">{line}</span>
                  </motion.li>
                ))}
              </motion.ol>
            )}
          </AnimatePresence>
        </div>
      )}

      {question.strengths.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5">
          {question.strengths.map((strength) => (
            <li key={strength} className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/[0.07] px-2.5 py-1 text-xs text-emerald-100 ring-1 ring-emerald-300/15">
              <Sparkles className="h-3 w-3 text-emerald-300" /> {strength}
            </li>
          ))}
        </ul>
      )}
    </motion.section>
  );
}

function PracticeCard({ question, answer, index }: { question: string; answer: string; index: number }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setFlipped((value) => !value)}
      aria-pressed={flipped}
      className="group relative h-44 w-full text-left [perspective:1000px]"
    >
      <motion.div className="relative h-full w-full [transform-style:preserve-3d]" animate={{ rotateY: flipped ? 180 : 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
        <div className="absolute inset-0 flex flex-col rounded-[20px] border border-white/[0.08] bg-gradient-to-br from-accent-500/[0.12] via-white/[0.03] to-glow-300/[0.05] p-4 [backface-visibility:hidden]">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-accent-300">Practice {index + 1}</span>
          <p className="mt-2 line-clamp-4 text-sm leading-6 text-slate-100">{question}</p>
          <span className="mt-auto text-[11px] text-slate-500 transition group-hover:text-slate-300">Tap to see the answer</span>
        </div>
        <div className="absolute inset-0 flex flex-col rounded-[20px] border border-emerald-300/20 bg-gradient-to-br from-emerald-400/[0.12] to-white/[0.02] p-4 [backface-visibility:hidden] [transform:rotateY(180deg)]">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-emerald-300">Answer</span>
          <p className="mt-2 line-clamp-5 text-sm leading-6 text-emerald-50">{answer || "Try it, then check with your tutor."}</p>
        </div>
      </motion.div>
    </button>
  );
}

export function ReportView({ check, images, onDispute, onDelete }: {
  check: CheckDetail;
  images: (string | null)[];
  onDispute: (findingId: string, disputed: boolean) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const report = check.report!;
  const [selected, setSelected] = useState<string | null>(null);
  const [page, setPage] = useState(report.findings[0]?.page ?? 1);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const cards = useRef(new Map<string, HTMLElement>());
  const viewer = useRef<HTMLDivElement>(null);

  const questions = useMemo(() => new Map(report.questions.map((question) => [question.id, question])), [report.questions]);
  const pins: Pin[] = useMemo(
    () => report.findings.map((finding, index) => ({
      ...finding, number: index + 1, anchor: finding.box ?? questions.get(finding.question_id)?.box ?? null,
    })),
    [report.findings, questions],
  );
  const flagged = useMemo(() => {
    const map = new Map<string, number>();
    pins.forEach((pin) => pin.step_id && !map.has(pin.step_id) && map.set(pin.step_id, pin.number));
    return map;
  }, [pins]);
  const { text, tone } = headline(report);
  const live = report.findings.filter((finding) => !finding.disputed);

  const selectPin = (id: string | null) => {
    setSelected(id);
    if (id) cards.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const selectCard = (pin: Pin) => {
    setSelected(pin.id);
    setPage(pin.page);
    // On small screens the page sits above the list: bring it back into view.
    if (window.innerWidth < 1024) viewer.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const selectStep = (stepId: string) => {
    const pin = pins.find((item) => item.step_id === stepId);
    if (pin) {
      selectCard(pin);
      cards.current.get(pin.id)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-5">
      {/* Summary */}
      <motion.section
        variants={rise}
        className="relative overflow-hidden rounded-[26px] border border-white/[0.08] bg-gradient-to-br from-white/[0.06] via-white/[0.02] to-transparent p-5 sm:p-7"
      >
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent-500/15 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center">
          <ScoreRing score={report.score} size={148} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              <span>{title(check.subject ?? report.subject)}</span>
              {(check.class_level ?? report.class_level) && <><span className="text-slate-700">·</span><span>Class {check.class_level ?? report.class_level}</span></>}
              <span className="text-slate-700">·</span>
              <span>{check.page_count} page{check.page_count === 1 ? "" : "s"}</span>
            </div>
            <h1 className={`mt-2 bg-gradient-to-r ${tone} bg-clip-text text-2xl font-semibold leading-tight tracking-[-0.025em] text-transparent sm:text-[32px]`}>
              {live.length === 0 && <PartyPopper className="mr-2 inline h-7 w-7 text-emerald-300" />}
              {text}
            </h1>
            {report.summary && <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">{report.summary}</p>}
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-black/20 px-3 py-1.5 text-slate-300">
                <Calculator className="h-3.5 w-3.5 text-glow-300" /> {report.stats.lines_checked} line{report.stats.lines_checked === 1 ? "" : "s"} re-computed by the maths engine
              </span>
              {report.stats.verified > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/15 bg-emerald-400/[0.06] px-3 py-1.5 text-emerald-200">
                  <BadgeCheck className="h-3.5 w-3.5" /> {report.stats.verified} mistake{report.stats.verified === 1 ? "" : "s"} proven, not guessed
                </span>
              )}
              {report.stats.overruled > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-black/20 px-3 py-1.5 text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-accent-300" /> {report.stats.overruled} false alarm{report.stats.overruled === 1 ? "" : "s"} caught and removed
                </span>
              )}
            </div>
          </div>
        </div>
        {live.length > 0 && <div className="relative mt-6 border-t border-white/[0.06] pt-5"><MistakeMix counts={report.counts} /></div>}
      </motion.section>

      {/* Page + findings */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <motion.div variants={rise} ref={viewer} className="scroll-mt-4 lg:sticky lg:top-4 lg:self-start">
          <PageViewer
            images={images}
            sizes={check.page_sizes}
            pins={pins}
            unreadable={report.unreadable}
            page={page}
            onPage={setPage}
            selected={selected}
            onSelect={selectPin}
          />
          {report.unreadable.length > 0 && (
            <p className="mt-2 px-1 text-xs text-slate-500">Hatched areas couldn&apos;t be read clearly, so they weren&apos;t checked.</p>
          )}
        </motion.div>

        <motion.div variants={stagger} className="space-y-3">
          {pins.length === 0 ? (
            <motion.div variants={rise} className="rounded-[22px] border border-emerald-300/15 bg-emerald-400/[0.05] p-8 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-emerald-400/15 text-emerald-300">
                <Check className="h-6 w-6" strokeWidth={3} />
              </span>
              <h2 className="mt-4 text-lg font-semibold text-white">Every step checks out</h2>
              <p className="mt-1 text-sm text-slate-400">Try the practice questions below to lock it in.</p>
            </motion.div>
          ) : (
            pins.map((pin) => {
              const question = questions.get(pin.question_id);
              return (
                <FindingCard
                  key={pin.id}
                  ref={(node) => {
                    if (node) cards.current.set(pin.id, node);
                    else cards.current.delete(pin.id);
                  }}
                  pin={pin}
                  active={selected === pin.id}
                  onSelect={() => selectCard(pin)}
                  onDispute={(disputed) => onDispute(pin.id, disputed)}
                  questionLabel={report.questions.length > 1 && question ? (question.number ? `Q${question.number}` : question.topic) : undefined}
                />
              );
            })
          )}
        </motion.div>
      </div>

      {/* Questions */}
      {report.questions.length > 0 && (
        <div className="space-y-4 pt-2">
          <h2 className="flex items-center gap-2 px-1 text-sm font-semibold uppercase tracking-[0.14em] text-slate-400">
            <Target className="h-4 w-4 text-accent-300" /> Question by question
          </h2>
          <motion.div variants={stagger} className="grid gap-4 xl:grid-cols-2">
            {report.questions.map((question) => <QuestionCard key={question.id} question={question} flagged={flagged} onStep={selectStep} />)}
          </motion.div>
        </div>
      )}

      {/* Focus + practice */}
      {(report.focus_tips.length > 0 || report.practice.length > 0) && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
          {report.focus_tips.length > 0 && (
            <motion.section variants={rise} className="rounded-[22px] border border-amber-300/10 bg-gradient-to-br from-amber-300/[0.07] to-transparent p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-white">
                <Lightbulb className="h-4 w-4 text-amber-300" /> What to focus on next
              </h2>
              <ul className="mt-4 space-y-2.5">
                {report.focus_tips.map((tip, index) => (
                  <li key={tip} className="flex gap-3 text-sm leading-6 text-slate-200">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber-300/15 text-[10px] font-bold text-amber-200">{index + 1}</span>
                    {tip}
                  </li>
                ))}
              </ul>
            </motion.section>
          )}
          {report.practice.length > 0 && (
            <motion.section variants={rise} className={report.focus_tips.length ? "" : "lg:col-span-2"}>
              <h2 className="mb-3 flex items-center gap-2 px-1 text-[15px] font-semibold text-white">
                <Sparkles className="h-4 w-4 text-accent-300" /> Practise the fix
              </h2>
              <div className="grid gap-3 sm:grid-cols-3">
                {report.practice.map((item, index) => <PracticeCard key={item.question} {...item} index={index} />)}
              </div>
            </motion.section>
          )}
        </div>
      )}

      <motion.div variants={rise} className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-5">
        <p className="text-xs text-slate-500">
          {check.cached ? "You'd checked these exact pages before, so this report cost nothing. " : ""}
          Pages are private and deleted automatically after 30 days.
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
          <Link href="/check" className="inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200">
            <Upload className="h-4 w-4" /> Check another answer
          </Link>
        </div>
      </motion.div>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} locked={deleting} title="Delete this check?">
        <div className="space-y-5 p-6 pt-3">
          <p className="text-sm leading-6 text-slate-400">The page images and the report are removed permanently.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDelete(false)} disabled={deleting}>Cancel</Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={async () => {
                setDeleting(true);
                try {
                  await onDelete();
                } finally {
                  setDeleting(false);
                }
              }}
            >
              Delete
            </Button>
          </div>
        </div>
      </Modal>
    </motion.div>
  );
}
