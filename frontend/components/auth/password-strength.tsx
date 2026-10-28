import { passwordStrength } from "@/lib/auth/validation";

const BAR_COLORS = ["bg-rose-400", "bg-rose-400", "bg-amber-300", "bg-cyan-300", "bg-emerald-300"];

export function PasswordStrength({ password }: { password: string }) {
  const { score, label } = passwordStrength(password);
  if (!password) return <span>At least 8 characters, with a letter and a number.</span>;
  return (
    <div className="flex items-center gap-3" aria-live="polite">
      <div className="flex flex-1 gap-1">
        {[1, 2, 3, 4].map((step) => (
          <span key={step} className={`h-1 flex-1 rounded-full ${step <= score ? BAR_COLORS[score] : "bg-white/10"}`} />
        ))}
      </div>
      <span className="w-16 text-right">{label}</span>
    </div>
  );
}
