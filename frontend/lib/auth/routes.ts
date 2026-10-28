import type { Role, User } from "./types";

export const ROUTES = {
  login: "/login",
  register: "/register",
  verifyEmail: "/verify-email",
  forgotPassword: "/forgot-password",
  account: "/account",
  changePassword: "/account/password",
} as const;

const HOME_BY_ROLE: Record<Role, string> = {
  ADMIN: "/admin",
  STAFF: "/staff",
  CUSTOMER: "/dashboard",
};

export function homeFor(user: Pick<User, "role">): string {
  return HOME_BY_ROLE[user.role];
}

/** Only allow same-site relative paths as post-login destinations (prevents open redirects). */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  return next;
}

export function postLoginPath(user: User, next?: string | null): string {
  if (user.must_change_password) return `${ROUTES.changePassword}?required=1`;
  return safeNextPath(next) ?? homeFor(user);
}

export function loginPath(next?: string): string {
  return next ? `${ROUTES.login}?next=${encodeURIComponent(next)}` : ROUTES.login;
}

export function verifyEmailPath(email: string, next?: string | null): string {
  const params = new URLSearchParams({ email });
  const safe = safeNextPath(next);
  if (safe) params.set("next", safe);
  return `${ROUTES.verifyEmail}?${params.toString()}`;
}
