import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import type { ReactNode } from "react";

type Tone = "error" | "success" | "info";

const TONES: Record<Tone, { box: string; icon: ReactNode }> = {
  error: { box: "border-rose-400/20 bg-rose-400/[0.07] text-rose-200", icon: <AlertCircle className="h-4 w-4" /> },
  success: { box: "border-emerald-300/20 bg-emerald-300/[0.07] text-emerald-200", icon: <CheckCircle2 className="h-4 w-4" /> },
  info: { box: "border-cyan-300/20 bg-cyan-300/[0.06] text-cyan-100", icon: <Info className="h-4 w-4" /> },
};

export function Alert({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  if (!children) return null;
  const { box, icon } = TONES[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex gap-2.5 rounded-xl border px-3.5 py-3 text-sm ${box}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="leading-6">{children}</div>
    </div>
  );
}
