import type { Metadata, Viewport } from "next";
import { Fraunces, Inter, Noto_Sans_Devanagari } from "next/font/google";
import { AuthProvider } from "@/lib/auth/auth-context";
import "./globals.css";

// Self-hosted at build time by next/font: no requests to Google from students' browsers.
const sans = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const display = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap", axes: ["opsz"] });
// Hindi answers and questions render with a matching Devanagari face instead of a system fallback.
const devanagari = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-noto-devanagari", display: "swap" });

export const metadata: Metadata = {
  title: "StudySearch AI — Learn from NCERT with grounded AI",
  description: "Bilingual NCERT-grounded AI learning workspace for focused study, visual explanations, and educational videos.",
};

export const viewport: Viewport = {
  themeColor: "#050a14",
  // Lets the chat composer sit above the on-screen keyboard on mobile.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${devanagari.variable}`}>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
