"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, CreditCard, KeyRound, LayoutDashboard, LogOut, ScanSearch, Sparkles, UserRound } from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";
import { homeFor, ROUTES } from "@/lib/auth/routes";
import { BILLING_ROUTES } from "@/lib/billing/routes";

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

type UserMenuProps = {
  /** `"up"` opens the menu above the button (for menus at the bottom of the screen). */
  placement?: "up" | "down";
  /** Avatar only, for narrow spaces such as a collapsed sidebar. */
  compact?: boolean;
  /** Which edge of the button the menu lines up with. */
  align?: "left" | "right";
};

export function UserMenu({ placement = "down", compact = false, align = "right" }: UserMenuProps) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !container.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!user) return null;

  const signOut = async () => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      router.replace(ROUTES.login);
    }
  };

  return (
    <div ref={container} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={compact ? `Account menu for ${user.full_name}` : undefined}
        title={compact ? user.full_name : undefined}
        className={`flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] text-sm text-slate-200 transition hover:bg-white/[0.07] ${compact ? "p-1.5" : "py-1.5 pl-1.5 pr-2.5"}`}
      >
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-cyan-300/15 text-xs font-semibold text-cyan-200">
          {initials(user.full_name)}
        </span>
        {!compact && (
          <>
            <span className="hidden max-w-[140px] truncate sm:block">{user.full_name}</span>
            <ChevronDown className="h-4 w-4 text-slate-500" />
          </>
        )}
      </button>
      {open && (
        <div
          role="menu"
          className={`absolute ${align === "left" ? "left-0" : "right-0"} z-50 w-64 overflow-hidden ${placement === "up" ? "bottom-full mb-2" : "mt-2"} rounded-2xl border border-white/10 bg-[var(--app-pop,#0b1726)] p-1.5 shadow-2xl shadow-black/40`}
        >
          <div className="px-3 py-2.5">
            <div className="truncate text-sm font-medium text-white">{user.full_name}</div>
            <div className="truncate text-xs text-slate-500">{user.email}</div>
            <span className="mt-2 inline-block rounded-full border border-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-slate-400">
              {user.role.toLowerCase()}
            </span>
          </div>
          <div className="my-1 h-px bg-white/[0.06]" />
          <MenuLink href={homeFor(user)} icon={<LayoutDashboard className="h-4 w-4" />} label="My workspace" onSelect={() => setOpen(false)} />
          <MenuLink href="/chat" icon={<Sparkles className="h-4 w-4" />} label="AI tutor" onSelect={() => setOpen(false)} />
          <MenuLink href="/check" icon={<ScanSearch className="h-4 w-4" />} label="Mistake detector" onSelect={() => setOpen(false)} />
          <MenuLink href={ROUTES.account} icon={<UserRound className="h-4 w-4" />} label="Account & sessions" onSelect={() => setOpen(false)} />
          {user.role === "CUSTOMER" && (
            <MenuLink href={BILLING_ROUTES.billing} icon={<CreditCard className="h-4 w-4" />} label="Plan & billing" onSelect={() => setOpen(false)} />
          )}
          {user.role === "ADMIN" && (
            <MenuLink href={BILLING_ROUTES.admin} icon={<CreditCard className="h-4 w-4" />} label="Billing console" onSelect={() => setOpen(false)} />
          )}
          <MenuLink href={ROUTES.changePassword} icon={<KeyRound className="h-4 w-4" />} label="Change password" onSelect={() => setOpen(false)} />
          <div className="my-1 h-px bg-white/[0.06]" />
          <button
            type="button"
            role="menuitem"
            onClick={signOut}
            disabled={signingOut}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-rose-200 transition hover:bg-rose-400/10 disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" /> {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      )}
    </div>
  );
}

function MenuLink({ href, icon, label, onSelect }: { href: string; icon: React.ReactNode; label: string; onSelect: () => void }) {
  return (
    <Link
      href={href}
      role="menuitem"
      onClick={onSelect}
      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-300 transition hover:bg-white/[0.05] hover:text-white"
    >
      <span className="text-slate-500">{icon}</span>
      {label}
    </Link>
  );
}
