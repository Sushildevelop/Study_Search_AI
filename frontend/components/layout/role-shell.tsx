"use client";

import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { LearnerShell } from "@/components/learner/learner-shell";
import { StaffShell } from "@/components/staff/staff-shell";
import { useAuth } from "@/lib/auth/auth-context";

/**
 * Sidebar frame for pages every role can open (account, mistake detector): each person sees their own menu.
 * Render it inside an auth guard; without a user it shows the page bare.
 */
export function RoleShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return <>{children}</>;
  if (user.role === "ADMIN") return <AdminShell>{children}</AdminShell>;
  if (user.role === "STAFF") return <StaffShell>{children}</StaffShell>;
  return <LearnerShell>{children}</LearnerShell>;
}
