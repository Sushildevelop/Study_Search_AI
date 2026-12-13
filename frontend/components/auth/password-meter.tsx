"use client";

import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { PASSWORD_MIN_LENGTH, passwordStrength } from "@/lib/auth/validation";

const BAR_COLORS = ["#fb7185", "#fb7185", "#fcd34d", "#67e8f9", "#6ee7b7"];
const LABEL_COLORS = ["text-rose-300", "text-rose-300", "text-amber-200", "text-cyan-200", "text-emerald-200"];

/** Live strength bars plus the three rules the backend enforces, each ticking off as it is met. */
export function PasswordMeter({ password }: { password: string }) {
  const { score, label } = passwordStrength(password);
  const rules = [
    { label: `${PASSWORD_MIN_LENGTH}+ characters`, met: password.length >= PASSWORD_MIN_LENGTH },
    { label: "A letter", met: /[A-Za-z]/.test(password) },
    { label: "A number", met: /\d/.test(password) },
  ];

  return (
    <div className="space-y-2.5 pt-0.5">
      <div className="flex items-center gap-3" aria-live="polite">
        <div className="flex flex-1 gap-1">
          {[1, 2, 3, 4].map((step) => (
            <span key={step} className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
              <motion.span
                className="block h-full w-full origin-left rounded-full"
                initial={false}
                animate={{ scaleX: password && step <= score ? 1 : 0, backgroundColor: BAR_COLORS[score] }}
                transition={{ type: "spring", stiffness: 260, damping: 26, delay: step * 0.04 }}
              />
            </span>
          ))}
        </div>
        <span className={`w-16 text-right font-medium transition-colors duration-300 ${password ? LABEL_COLORS[score] : "text-slate-600"}`}>{password ? label : "Strength"}</span>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {rules.map((rule) => (
          <li
            key={rule.label}
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium ring-1 transition-colors duration-300 ${
              rule.met ? "bg-emerald-400/10 text-emerald-200 ring-emerald-300/25" : "bg-white/[0.03] text-slate-500 ring-white/10"
            }`}
          >
            <span className={`grid h-3.5 w-3.5 place-items-center rounded-full transition-colors duration-300 ${rule.met ? "bg-emerald-400 text-emerald-950" : "bg-white/10 text-transparent"}`}>
              <motion.span initial={false} animate={{ scale: rule.met ? 1 : 0 }} transition={{ type: "spring", stiffness: 500, damping: 18 }}>
                <Check className="h-2.5 w-2.5" strokeWidth={4} />
              </motion.span>
            </span>
            {rule.label}
            <span className="sr-only">{rule.met ? " — met" : " — not met yet"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
