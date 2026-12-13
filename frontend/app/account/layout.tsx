import type { Viewport } from "next";
import { AccountFrame } from "@/components/layout/account-frame";

export const viewport: Viewport = { themeColor: "#f6f6ff" };

// `app-light` puts account pages on the same bright theme as the dashboards (see globals.css).
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-light">
      <AccountFrame>{children}</AccountFrame>
    </div>
  );
}
