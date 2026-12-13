import type { Viewport } from "next";
import { RequireAuth } from "@/components/auth/require-auth";
import { StaffShell } from "@/components/staff/staff-shell";

export const viewport: Viewport = { themeColor: "#f6f6ff" };

// `app-light` switches this console to the bright theme (see globals.css).
export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-light">
      <RequireAuth roles={["STAFF", "ADMIN"]}>
        <StaffShell>{children}</StaffShell>
      </RequireAuth>
    </div>
  );
}
