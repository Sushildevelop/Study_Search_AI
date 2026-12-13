"use client";

import { BookOpen, CreditCard, GraduationCap, LayoutDashboard, MessageSquareText, ScanSearch, ScrollText, ShieldCheck, UserCog, Users } from "lucide-react";
import type { ReactNode } from "react";
import { ConsoleShell, type ConsoleSection } from "@/components/layout/console-shell";

const SECTIONS: ConsoleSection[] = [
  {
    title: "Manage",
    links: [
      { href: "/admin", label: "Overview", icon: LayoutDashboard },
      { href: "/admin/users", label: "Users", icon: Users },
      { href: "/admin/billing", label: "Billing", icon: CreditCard },
      { href: "/admin/library", label: "NCERT library", icon: BookOpen },
      { href: "/admin/audit", label: "Audit log", icon: ScrollText },
    ],
  },
  {
    title: "Product",
    links: [
      // Each lists people; "Workspace" on a card opens that person's own view, read-only.
      { href: "/admin/staff-members", label: "Staff workspace", icon: UserCog },
      { href: "/admin/students", label: "Student workspace", icon: GraduationCap },
      // Hidden from the admin menu for now; /staff itself still works for admins (e.g. "Team queue" links).
      // { href: "/staff", label: "Staff console", icon: ClipboardCheck },
      { href: "/chat", label: "AI tutor", icon: MessageSquareText },
      { href: "/check", label: "Mistake detector", icon: ScanSearch },
    ],
  },
];

export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <ConsoleShell home="/admin" title="StudySearch AI" subtitle="Admin control center" icon={ShieldCheck} sections={SECTIONS} footer="Signed in as admin">
      {children}
    </ConsoleShell>
  );
}
