import type { Viewport } from "next";
import { RequireAuth } from "@/components/auth/require-auth";
import { LearnerShell } from "@/components/learner/learner-shell";

export const viewport: Viewport = { themeColor: "#f6f6ff" };

// `app-light` puts billing on the same bright theme as the learner dashboard (see globals.css).
export default function BillingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-light">
      <RequireAuth roles={["CUSTOMER"]}>
        <LearnerShell>
          <div className="relative mx-auto max-w-5xl px-4 pb-4 pt-2 sm:px-8">{children}</div>
        </LearnerShell>
      </RequireAuth>
    </div>
  );
}
