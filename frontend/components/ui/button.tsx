import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-cyan-300 text-slate-950 hover:bg-cyan-200 focus-visible:ring-cyan-200/60",
  secondary: "border border-white/10 bg-white/[0.05] text-slate-100 hover:bg-white/[0.08] focus-visible:ring-white/30",
  ghost: "text-slate-300 hover:bg-white/[0.05] hover:text-white focus-visible:ring-white/30",
  danger: "border border-rose-300/20 bg-rose-400/10 text-rose-200 hover:bg-rose-400/15 focus-visible:ring-rose-300/40",
};

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  loading?: boolean;
  fullWidth?: boolean;
};

export function Button({
  variant = "primary",
  loading = false,
  fullWidth = false,
  disabled,
  className = "",
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${fullWidth ? "w-full" : ""} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
