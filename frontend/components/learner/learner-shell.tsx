"use client";

import { ClipboardCheck, CreditCard, GraduationCap, KeyRound, LayoutDashboard, MessageSquareText, ScanSearch, ShieldCheck, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { PlanBadge } from "@/components/billing/plan-badge";
import { ConsoleShell, type ConsoleSection } from "@/components/layout/console-shell";
import { useAuth } from "@/lib/auth/auth-context";
import { ROUTES } from "@/lib/auth/routes";
import { BILLING_ROUTES } from "@/lib/billing/routes";

/** Learner workspace frame: the same sidebar as the admin and staff consoles, in its brighter "vibrant" style. */
export function LearnerShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const role = user?.role;

  const sections: ConsoleSection[] = [
    {
      title: "Learn",
      links: [
        { href: "/dashboard", label: "Overview", icon: LayoutDashboard, tone: "indigo" },
        { href: "/chat", label: "AI tutor", icon: MessageSquareText, tone: "violet" },
        { href: "/check", label: "Mistake detector", icon: ScanSearch, tone: "cyan" },
      ],
    },
    {
      title: "Account",
      links: [
        ...(role === "CUSTOMER" ? [{ href: BILLING_ROUTES.billing, label: "Plan & billing", icon: CreditCard, tone: "amber" as const }] : []),
        { href: ROUTES.account, label: "Account & sessions", icon: UserRound, tone: "emerald" },
        { href: ROUTES.changePassword, label: "Change password", icon: KeyRound, tone: "rose" },
      ],
    },
    // Staff and admins can preview the learner workspace; give them a way back to their console.
    ...(role === "STAFF" || role === "ADMIN"
      ? [
          {
            title: "Consoles",
            links: [
              ...(role === "ADMIN" ? [{ href: "/admin", label: "Admin console", icon: ShieldCheck, tone: "fuchsia" as const }] : []),
              { href: "/staff", label: "Staff workspace", icon: ClipboardCheck, tone: "sky" as const },
            ],
          },
        ]
      : []),
  ];

  return (
    <ConsoleShell
      variant="vibrant"
      home="/dashboard"
      title="StudySearch AI"
      subtitle="Learner workspace"
      icon={GraduationCap}
      sections={sections}
      footer={role === "CUSTOMER" ? "Learner" : role === "ADMIN" ? "Admin · preview" : "Staff · preview"}
      extra={role === "CUSTOMER" ? <PlanBadge /> : undefined}
    >
      {children}
    </ConsoleShell>
  );
}
