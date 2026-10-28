"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { FullPageSpinner } from "@/components/ui/full-page-spinner";
import { useAuth, type AuthStatus } from "@/lib/auth/auth-context";
import { postLoginPath } from "@/lib/auth/routes";

/**
 * Sends people who are already signed in away from sign-in/sign-up screens. Only the first resolved
 * auth state counts, so a successful sign-in on the page itself keeps control of its own redirect.
 */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const router = useRouter();
  const [initialStatus, setInitialStatus] = useState<AuthStatus | null>(null);

  useEffect(() => {
    if (initialStatus === null && status !== "loading") setInitialStatus(status);
  }, [initialStatus, status]);

  const redirecting = initialStatus === "authenticated";

  useEffect(() => {
    if (redirecting && user) router.replace(postLoginPath(user));
  }, [redirecting, user, router]);

  if (initialStatus === null || redirecting) return <FullPageSpinner />;
  return <>{children}</>;
}
