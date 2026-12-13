"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, PanelLeftClose, PanelLeftOpen, X, type LucideIcon } from "lucide-react";
import { Suspense, useCallback, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { UserMenu } from "@/components/auth/user-menu";
import { AppBackdrop } from "./app-backdrop";

export type ConsoleTone = "indigo" | "cyan" | "fuchsia" | "amber" | "emerald" | "rose" | "violet" | "sky";
export type ConsoleLink = { href: string; label: string; icon: LucideIcon; badge?: number; /** Icon tile colour in the vibrant variant. */ tone?: ConsoleTone };
export type ConsoleSection = { title: string; links: ConsoleLink[] };

/**
 * Icon tiles for the vibrant variant. These Tailwind colours are remapped by `.app-light`, so the same classes give
 * bright tints on dark screens and deep inks on the light dashboard.
 */
const TONES: Record<ConsoleTone, string> = {
  indigo: "bg-indigo-400/15 text-indigo-300 ring-indigo-300/25",
  cyan: "bg-cyan-400/15 text-cyan-300 ring-cyan-300/25",
  fuchsia: "bg-fuchsia-400/15 text-fuchsia-300 ring-fuchsia-300/25",
  amber: "bg-amber-400/15 text-amber-300 ring-amber-300/25",
  emerald: "bg-emerald-400/15 text-emerald-300 ring-emerald-300/25",
  rose: "bg-rose-400/15 text-rose-300 ring-rose-300/25",
  violet: "bg-violet-400/15 text-violet-300 ring-violet-300/25",
  sky: "bg-sky-400/15 text-sky-300 ring-sky-300/25",
};

type Props = {
  /** `vibrant`: aurora sidebar, coloured icon tiles and a solid gradient pill for the current page. */
  variant?: "default" | "vibrant";
  /** Root route of the console; it is active only on an exact match. */
  home: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  sections: ConsoleSection[];
  footer: string;
  /** Optional block shown above the footer while the sidebar is expanded (e.g. a plan badge). */
  extra?: ReactNode;
  children: ReactNode;
};

const COLLAPSE_KEY = "studysearch.sidebar.collapsed";

function matches(pathname: string, href: string, home: string): boolean {
  return href === home ? pathname === home : pathname === href || pathname.startsWith(`${href}/`);
}

/** The most specific link for the current route, so `/account/password` beats `/account`. */
function activeHref(pathname: string, sections: ConsoleSection[], home: string): string | undefined {
  return sections
    .flatMap((section) => section.links)
    .filter(({ href }) => matches(pathname, href, home))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/** Desktop open/closed state, remembered per browser and shared by every console. */
function useCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(false);

  // Read before paint so a collapsed sidebar never flashes open.
  useLayoutEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* storage blocked: stay expanded */
    }
  }, []);

  const toggle = useCallback(() => {
    setCollapsed((value) => {
      const next = !value;
      try {
        window.localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  return [collapsed, toggle];
}

// Literal colours (not theme tokens): the pill must stay a bright gradient with white text in both themes.
const ACTIVE_PILL = {
  background: "linear-gradient(135deg, #6366f1 0%, #8b5cf6 52%, #06b6d4 100%)",
  boxShadow: "0 12px 28px -12px rgb(99 102 241 / 0.75), 0 0 0 1px rgb(255 255 255 / 0.12) inset",
};

type VibrantLinkProps = {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  tone: ConsoleTone;
  active: boolean;
  collapsed: boolean;
  onNavigate?: () => void;
};

function VibrantLink({ href, label, icon: LinkIcon, badge, tone, active, collapsed, onNavigate }: VibrantLinkProps) {
  const badgeText = badge ? (badge > 99 ? "99+" : String(badge)) : "";
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
      className={`group relative mb-1 flex items-center rounded-2xl text-[13.5px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/60 ${
        collapsed ? "justify-center p-1.5" : "gap-3 py-1.5 pl-1.5 pr-3"
      } ${active ? "text-[#fff]" : "text-slate-300 hover:bg-white/[0.05] hover:text-white"}`}
    >
      {active && (
        <motion.span
          layoutId="console-nav-active"
          className="absolute inset-0 rounded-2xl"
          style={ACTIVE_PILL}
          transition={{ type: "spring", stiffness: 420, damping: 36 }}
        />
      )}
      <span
        className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-xl ring-1 transition duration-300 ${
          active ? "bg-[rgb(255_255_255/0.2)] text-[#fff] ring-[rgb(255_255_255/0.28)]" : `${TONES[tone]} group-hover:scale-105`
        }`}
      >
        <LinkIcon className="h-4 w-4" />
      </span>
      {collapsed ? (
        <>
          {badge ? <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-400 ring-2 ring-ink-950" aria-hidden /> : null}
          <span
            role="tooltip"
            className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-x-1 -translate-y-1/2 whitespace-nowrap rounded-lg border border-white/10 bg-[var(--app-pop,#0b1726)] px-2.5 py-1.5 text-xs font-medium text-slate-100 opacity-0 shadow-xl shadow-black/30 transition duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
          >
            {label}
            {badge ? <span className="ml-1.5 text-rose-300">{badgeText}</span> : null}
          </span>
        </>
      ) : (
        <>
          <span className="relative flex-1 truncate">{label}</span>
          {badge ? (
            <span className={`relative rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${active ? "bg-[rgb(255_255_255/0.22)] text-[#fff]" : "bg-rose-400/15 text-rose-200"}`}>{badgeText}</span>
          ) : null}
        </>
      )}
    </Link>
  );
}

type SidebarProps = Omit<Props, "children"> & {
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
  onToggle?: () => void;
};

function Sidebar({ pathname, collapsed = false, onNavigate, onToggle, variant = "default", home, title, subtitle, icon: Icon, sections, footer, extra }: SidebarProps) {
  const currentHref = activeHref(pathname, sections, home);
  const vibrant = variant === "vibrant";
  return (
    <div className="flex h-full flex-col">
      <div className={`mt-5 flex items-center ${collapsed ? "flex-col gap-3 px-3" : "justify-between gap-2 pl-3 pr-3"}`}>
        <Link
          href={home}
          onClick={onNavigate}
          title={collapsed ? title : undefined}
          className={`flex min-w-0 items-center gap-3 rounded-xl py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50 ${collapsed ? "" : "px-2"}`}
        >
          <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-accent-400 via-indigo-500 to-glow-300 shadow-lg shadow-indigo-900/50">
            <Icon className="h-5 w-5 text-[#fff]" />
          </span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold tracking-tight text-white">{title}</span>
              <span className="block truncate text-[11px] text-slate-500">{subtitle}</span>
            </span>
          )}
        </Link>
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            title={`${collapsed ? "Expand" : "Collapse"} sidebar (Ctrl+B)`}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50"
          >
            {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
          </button>
        )}
      </div>

      {/* Collapsed rails have few links, so they skip scrolling and let tooltips overflow. */}
      <nav aria-label={subtitle} className={`mt-7 flex-1 space-y-0.5 px-3 ${collapsed ? "overflow-visible" : "overflow-y-auto"}`}>
        {sections.map((section, sectionIndex) => (
          <div key={section.title}>
            {collapsed ? (
              sectionIndex > 0 && <div className="mx-auto my-4 h-px w-6 bg-white/[0.08]" aria-hidden />
            ) : vibrant ? (
              <div className={`flex items-center gap-2 px-3 pb-2.5 ${sectionIndex ? "pt-7" : ""}`}>
                <span className="bg-gradient-to-r from-accent-300 to-glow-300 bg-clip-text text-[10.5px] font-bold uppercase tracking-[0.18em] text-transparent">{section.title}</span>
                <span className="h-px flex-1 bg-gradient-to-r from-accent-300/30 to-transparent" aria-hidden />
              </div>
            ) : (
              <div className={`px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-600 ${sectionIndex ? "pt-7" : ""}`}>{section.title}</div>
            )}
            {section.links.map(({ href, label, icon: LinkIcon, badge, tone = "indigo" }) => {
              const active = href === currentHref;
              if (vibrant) {
                return (
                  <VibrantLink
                    key={href}
                    href={href}
                    label={label}
                    icon={LinkIcon}
                    badge={badge}
                    tone={tone}
                    active={active}
                    collapsed={collapsed}
                    onNavigate={onNavigate}
                  />
                );
              }
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  aria-label={collapsed ? label : undefined}
                  className={`group relative flex items-center rounded-xl py-2.5 text-[13.5px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300/50 ${
                    collapsed ? "justify-center px-0" : "gap-3 px-3"
                  } ${active ? "text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}
                >
                  {active && (
                    <motion.span
                      layoutId="console-nav-active"
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-accent-500/25 via-accent-500/10 to-transparent ring-1 ring-accent-300/20"
                      transition={{ type: "spring", stiffness: 420, damping: 36 }}
                    />
                  )}
                  {active && <motion.span layoutId="console-nav-bar" className="absolute -left-3 bottom-2 top-2 w-[3px] rounded-r-full bg-gradient-to-b from-accent-300 to-glow-300" />}
                  <LinkIcon className={`relative h-[18px] w-[18px] shrink-0 transition ${active ? "text-accent-300" : "text-slate-500 group-hover:text-slate-300"}`} />
                  {collapsed ? (
                    <>
                      {badge ? <span className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-rose-400 ring-2 ring-ink-950" aria-hidden /> : null}
                      <span
                        role="tooltip"
                        className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-x-1 -translate-y-1/2 whitespace-nowrap rounded-lg border border-white/10 bg-[var(--app-pop,#0b1726)] px-2.5 py-1.5 text-xs font-medium text-slate-100 opacity-0 shadow-xl shadow-black/30 transition duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
                      >
                        {label}
                        {badge ? <span className="ml-1.5 text-rose-300">{badge > 99 ? "99+" : badge}</span> : null}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="relative flex-1 truncate">{label}</span>
                      {badge ? (
                        <span className="relative rounded-full bg-rose-400/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-rose-200">{badge > 99 ? "99+" : badge}</span>
                      ) : null}
                    </>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {!collapsed && extra && <div className="px-4 pb-3">{extra}</div>}

      <div
        className={`flex items-center ${
          vibrant
            ? `mb-3 rounded-2xl border border-white/[0.08] bg-white/[0.04] py-2.5 ${collapsed ? "mx-2 justify-center px-1" : "mx-3 justify-between pl-3.5 pr-2"}`
            : `border-t border-white/[0.06] py-3 ${collapsed ? "justify-center px-2" : "justify-between px-4"}`
        }`}
      >
        {!collapsed && <span className={`truncate text-[11px] ${vibrant ? "font-medium text-slate-400" : "text-slate-600"}`}>{footer}</span>}
        <UserMenu placement="up" compact={collapsed} align={collapsed ? "left" : "right"} />
      </div>
    </div>
  );
}

/** Frame for the admin, staff and learner consoles: a collapsible sidebar on desktop and a drawer on small screens. */
export function ConsoleShell({ children, ...config }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, toggleCollapsed] = useCollapsed();
  const currentHref = activeHref(pathname, config.sections, config.home);
  const current = config.sections.flatMap((section) => section.links).find(({ href }) => href === currentHref);

  // Close the mobile drawer whenever the route changes (back/forward included).
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  // Ctrl/Cmd+B opens and closes the desktop sidebar.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "b") {
        if (!window.matchMedia("(min-width: 1024px)").matches) return;
        event.preventDefault();
        toggleCollapsed();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [toggleCollapsed]);

  return (
    <div className="relative min-h-screen bg-ink-950 text-slate-100">
      <AppBackdrop />

      <aside
        data-collapsed={collapsed || undefined}
        className={`app-sidebar fixed inset-y-0 left-0 z-30 hidden border-r border-white/[0.06] ${config.variant === "vibrant" ? "console-vibrant" : "bg-ink-950/70 backdrop-blur-xl"} transition-[width] duration-300 ease-[cubic-bezier(.16,1,.3,1)] lg:block ${
          collapsed ? "w-[76px]" : "w-[260px]"
        }`}
      >
        <Sidebar pathname={pathname} collapsed={collapsed} onToggle={toggleCollapsed} {...config} />
      </aside>

      <div className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-white/[0.06] bg-ink-950/80 px-4 py-3 backdrop-blur-xl lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open navigation"
          aria-expanded={open}
          className="grid h-9 w-9 place-items-center rounded-xl text-slate-300 hover:bg-white/[0.06]"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="truncate text-sm font-semibold">{current?.label ?? config.title}</span>
        <UserMenu />
      </div>

      <AnimatePresence>
        {open && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} aria-hidden />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
              className={`fixed inset-y-0 left-0 z-50 w-[280px] max-w-[85vw] border-r border-white/10 ${config.variant === "vibrant" ? "console-vibrant" : "bg-ink-900"} shadow-2xl lg:hidden`}
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
            >
              <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation" className="absolute right-3 top-5 z-10 grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-white/[0.06] hover:text-white">
                <X className="h-4 w-4" />
              </button>
              <Sidebar pathname={pathname} onNavigate={() => setOpen(false)} {...config} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main className={`relative transition-[padding] duration-300 ease-[cubic-bezier(.16,1,.3,1)] ${collapsed ? "lg:pl-[76px]" : "lg:pl-[260px]"}`}>
        {/* Console pages read query parameters (deep links between dashboards). */}
        <Suspense fallback={null}>{children}</Suspense>
      </main>
    </div>
  );
}
