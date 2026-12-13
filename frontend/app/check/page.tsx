"use client";

import { motion } from "framer-motion";
import { BadgeCheck, Calculator, Crosshair, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { rise, stagger } from "@/components/dashboard/primitives";
import { CheckShell } from "@/components/mistakes/check-shell";
import { AllowanceMeter, CheckHistory } from "@/components/mistakes/history";
import { Uploader } from "@/components/mistakes/uploader";
import { ApiError, errorMessage } from "@/lib/api/errors";
import { mistakesApi } from "@/lib/mistakes/api";
import { shrinkImage } from "@/lib/mistakes/shrink";
import type { CheckAllowance, CheckSummary, NewCheck } from "@/lib/mistakes/types";

const PROMISES = [
  { icon: Crosshair, title: "Pinned on your page", detail: "Every mistake is circled exactly where you made it." },
  { icon: Calculator, title: "Maths re-computed", detail: "A maths engine re-checks each calculation and chemical equation, so these are proven, not guessed." },
  { icon: ShieldCheck, title: "No false alarms", detail: "Correct alternative methods are accepted; unsure points are flagged as unsure." },
  { icon: BadgeCheck, title: "Learn, don't copy", detail: "A hint first, then the correction, then practice questions." },
];

export default function CheckPage() {
  const router = useRouter();
  const [allowance, setAllowance] = useState<CheckAllowance | null>(null);
  const [history, setHistory] = useState<CheckSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    mistakesApi.allowance().then((value) => !cancelled && setAllowance(value), () => undefined);
    mistakesApi.list().then(
      (result) => !cancelled && setHistory(result.items),
      () => undefined,
    ).finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const submit = async (check: NewCheck) => {
    try {
      const files = await Promise.all(check.files.map(shrinkImage));
      const created = await mistakesApi.create({ ...check, files });
      router.push(`/check/${created.id}`);
    } catch (error) {
      if (error instanceof ApiError && error.code === "mistake_check_quota_exceeded") {
        mistakesApi.allowance().then(setAllowance, () => undefined);
      }
      throw new Error(errorMessage(error));
    }
  };

  return (
    <CheckShell>
      <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-10">
        <div className="grid gap-8 lg:grid-cols-[1fr_380px] lg:items-start">
          <div className="space-y-6">
            <motion.div variants={rise}>
              <span className="inline-flex items-center gap-2 rounded-full border border-glow-300/20 bg-glow-300/[0.06] px-3 py-1 text-xs font-medium text-cyan-100">
                <span className="relative flex h-2 w-2"><span className="live-ping absolute inset-0 rounded-full bg-glow-300" /><span className="relative h-2 w-2 rounded-full bg-glow-300" /></span>
                AI Mistake Detector
              </span>
              <h1 className="mt-4 text-[34px] font-semibold leading-[1.08] tracking-[-0.035em] sm:text-5xl">
                Find every mistake.{" "}
                <span className="bg-gradient-to-r from-glow-300 via-accent-300 to-violet-300 bg-clip-text text-transparent">Learn from each one.</span>
              </h1>
              <p className="mt-3 max-w-xl text-[15px] leading-7 text-slate-400">
                Snap your written answer. We read it line by line, solve the question ourselves, prove each calculation, and pin every mistake on your page.
              </p>
            </motion.div>
            <motion.div variants={rise}>
              <Uploader onSubmit={submit} disabled={allowance !== null && !allowance.unlimited && allowance.remaining === 0} />
            </motion.div>
          </div>

          <motion.aside variants={rise} className="space-y-3 lg:sticky lg:top-6">
            <AllowanceMeter allowance={allowance} />
            <div className="app-card rounded-[22px] border border-white/[0.07] bg-white/[0.025] p-2">
              {PROMISES.map(({ icon: Icon, title, detail }, index) => (
                <motion.div
                  key={title}
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.25 + index * 0.08 }}
                  className="flex gap-3 rounded-2xl p-3 transition hover:bg-white/[0.03]"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-500/15 text-accent-200 ring-1 ring-accent-300/15">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-white">{title}</div>
                    <p className="mt-0.5 text-xs leading-5 text-slate-400">{detail}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.aside>
        </div>

        <motion.div variants={rise}>
          <CheckHistory items={history} loading={loading} />
        </motion.div>
      </motion.div>
    </CheckShell>
  );
}
