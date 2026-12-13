import type { Viewport } from "next";
import { RequireAuth } from "@/components/auth/require-auth";
import { LearnerShell } from "@/components/learner/learner-shell";

export const viewport: Viewport = { themeColor: "#f6f6ff" };

// `app-light` switches the learner dashboard to the bright theme (see globals.css).
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-light">
      <RequireAuth>
        <LearnerShell>{children}</LearnerShell>
      </RequireAuth>
    </div>
  );
}
