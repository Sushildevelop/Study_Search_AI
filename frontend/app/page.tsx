import type { Viewport } from "next";
import { MarketingShell } from "@/components/marketing/marketing-shell";

// The landing page is the one bright screen, so the browser chrome matches it here only.
export const viewport: Viewport = { themeColor: "#f6f6ff" };

export default function HomePage() {
  return <MarketingShell />;
}
