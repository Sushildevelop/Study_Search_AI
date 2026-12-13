"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { AppBackdrop } from "./app-backdrop";
import { RoleShell } from "./role-shell";

/**
 * Frame for /account pages. Signed-in users get their role's sidebar; while auth is loading, or when an
 * admin-issued password still has to be replaced, the page stays bare so there is nowhere else to wander off to.
 */
export function AccountFrame({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const content = <div className="relative mx-auto max-w-4xl px-4 pb-4 pt-2 sm:px-8">{children}</div>;

  if (status === "authenticated" && user && !user.must_change_password) return <RoleShell>{content}</RoleShell>;

  return (
    <main className="relative min-h-screen bg-ink-950 text-slate-100">
      <AppBackdrop />
      <div className="relative mx-auto max-w-4xl px-5 py-5 sm:px-8">{children}</div>
    </main>
  );
}
