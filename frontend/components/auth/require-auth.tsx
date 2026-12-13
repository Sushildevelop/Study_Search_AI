"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { FullPageSpinner } from "@/components/ui/full-page-spinner";
import { useAuth } from "@/lib/auth/auth-context";
import { homeFor, loginPath, ROUTES } from "@/lib/auth/routes";
import type { Role } from "@/lib/auth/types";

type RequireAuthProps = {
  children: ReactNode;
  roles?: Role[];
  /** Render for accounts that still have to replace an admin-issued password. */
  allowPasswordChange?: boolean;
};

/**
 * Client-side route guard. It only shapes the UI — every protected API call is authorised by the
 * backend regardless of what the browser renders.
 */
export function RequireAuth({ children, roles, allowPasswordChange = false }: RequireAuthProps) {
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const mustChangePassword = Boolean(user?.must_change_password) && !allowPasswordChange;

  useEffect(() => {
    if (status === "unauthenticated") router.replace(loginPath(pathname));
    else if (mustChangePassword) router.replace(`${ROUTES.changePassword}?required=1`);
  }, [status, mustChangePassword, pathname, router]);

  if (status !== "authenticated" || !user || mustChangePassword) return <FullPageSpinner />;

  if (roles && !roles.includes(user.role)) {
    return (
      <main className="grid min-h-screen place-items-center bg-[var(--app-bg,#040b14)] px-5 text-white">
        <div className="max-w-md text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-400/10 text-rose-300">
            <ShieldAlert className="h-6 w-6" />
          </span>
          <h1 className="mt-5 text-2xl font-semibold">You don&apos;t have access to this page</h1>
          <p className="mt-2 text-sm text-slate-400">Your account does not have permission to view this area.</p>
          <Link href={homeFor(user)} className="mt-6 inline-flex rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-semibold text-slate-950">
            Go to my workspace
          </Link>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
