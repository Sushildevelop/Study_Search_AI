"use client";

import { ArrowUpRight, ClipboardCheck, LayoutDashboard, MessageSquareText, ScanSearch, ShieldCheck, Users } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { ConsoleShell, type ConsoleSection } from "@/components/layout/console-shell";
import { useAuth } from "@/lib/auth/auth-context";
import { staffApi } from "@/lib/staff/api";

export function StaffShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [openReviews, setOpenReviews] = useState(0);

  // The queue badge: one light request on load (a page of one item carries the open total).
  useEffect(() => {
    let cancelled = false;
    staffApi.reviews("open", 1, 1).then((list) => !cancelled && setOpenReviews(list.open_total), () => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const sections: ConsoleSection[] = [
    {
      title: "Workspace",
      links: [
        { href: "/staff", label: "Overview", icon: LayoutDashboard },
        { href: "/staff/queue", label: "Review queue", icon: ClipboardCheck, badge: openReviews },
        { href: "/staff/learners", label: "Learners", icon: Users },
      ],
    },
    {
      title: "Product",
      links: [
        ...(user?.role === "ADMIN" ? [{ href: "/admin", label: "Admin console", icon: ShieldCheck }] : []),
        { href: "/chat", label: "AI tutor", icon: MessageSquareText },
        { href: "/check", label: "Mistake detector", icon: ScanSearch },
        { href: "/dashboard", label: "Student workspace", icon: ArrowUpRight },
      ],
    },
  ];

  return (
    <ConsoleShell home="/staff" title="StudySearch AI" subtitle="Staff workspace" icon={ClipboardCheck} sections={sections} footer={user?.role === "ADMIN" ? "Admin" : "Staff"}>
      {children}
    </ConsoleShell>
  );
}
