import type { ReactNode } from "react";

/** Content frame for the mistake detector. The sidebar comes from `RoleShell` in app/check/layout.tsx. */
export function CheckShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative overflow-x-clip">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-[-10%] h-[520px] w-[720px] rounded-full bg-glow-300/[0.07] blur-[120px]" />
        <div className="absolute bottom-[-20%] right-[0%] h-[480px] w-[620px] rounded-full bg-accent-500/[0.12] blur-[120px]" />
      </div>
      <div className="relative mx-auto max-w-7xl px-4 pb-14 pt-6 sm:px-8 sm:pt-8">{children}</div>
    </div>
  );
}
