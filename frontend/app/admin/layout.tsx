import type { Viewport } from "next";
import { AdminShell } from "@/components/admin/admin-shell";
import { RequireAuth } from "@/components/auth/require-auth";

export const viewport: Viewport = { themeColor: "#f6f6ff" };

// `app-light` switches this console to the bright theme (see globals.css).
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-light">
      <RequireAuth roles={["ADMIN"]}>
        <AdminShell>{children}</AdminShell>
      </RequireAuth>
    </div>
  );
}
