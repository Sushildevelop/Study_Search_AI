export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#06111f] text-slate-100">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_80%_10%,rgba(34,211,238,.12),transparent_32%)]" aria-hidden />
      <div className="relative mx-auto max-w-4xl px-5 py-5 sm:px-8">{children}</div>
    </main>
  );
}
