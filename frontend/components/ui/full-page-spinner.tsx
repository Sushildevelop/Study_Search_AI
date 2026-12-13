import { Loader2 } from "lucide-react";

export function FullPageSpinner({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="grid min-h-screen place-items-center bg-[var(--app-bg,#040b14)] text-slate-400" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-sm">
        <Loader2 className="h-5 w-5 animate-spin text-cyan-300" aria-hidden />
        {label}
      </div>
    </div>
  );
}
