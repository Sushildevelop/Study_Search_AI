import type { Viewport } from "next";
import { RequireAuth } from "@/components/auth/require-auth";
import { RoleShell } from "@/components/layout/role-shell";

export const viewport: Viewport = { themeColor: "#f6f6ff" };

// Every role can use the mistake detector, so each sees their own sidebar here.
// `app-light` puts it on the same bright theme as the dashboards (see globals.css).
export default function CheckLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-light">
      <RequireAuth>
        <RoleShell>{children}</RoleShell>
      </RequireAuth>
    </div>
  );
}
