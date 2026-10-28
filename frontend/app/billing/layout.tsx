import { RequireAuth } from "@/components/auth/require-auth";

export default function BillingLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth roles={["CUSTOMER"]}>
      <main className="min-h-screen bg-[#06111f] text-slate-100">
        <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_85%_5%,rgba(34,211,238,.13),transparent_32%),radial-gradient(circle_at_10%_60%,rgba(99,102,241,.09),transparent_30%)]" aria-hidden />
        <div className="relative mx-auto max-w-5xl px-5 py-5 sm:px-8">{children}</div>
      </main>
    </RequireAuth>
  );
}
