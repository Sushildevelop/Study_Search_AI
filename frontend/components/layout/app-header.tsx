import Link from "next/link";
import type { ReactNode } from "react";
import { BrainCircuit } from "lucide-react";
import { UserMenu } from "@/components/auth/user-menu";

/** `actions` render beside the user menu, e.g. a plan badge. */
export function AppHeader({ subtitle, actions }: { subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="flex items-center justify-between app-card rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur-xl">
      <Link href="/" className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-400/15 ring-1 ring-cyan-300/25">
          <BrainCircuit className="h-5 w-5 text-cyan-300" />
        </span>
        <span>
          <span className="block font-semibold tracking-tight">StudySearch AI</span>
          {subtitle && <span className="block text-xs text-slate-400">{subtitle}</span>}
        </span>
      </Link>
      <div className="flex items-center gap-2">
        {actions}
        <UserMenu />
      </div>
    </header>
  );
}
