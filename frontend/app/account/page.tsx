"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { KeyRound, LogOut, Monitor, Smartphone, UserRound } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { AppHeader } from "@/components/layout/app-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { errorMessage } from "@/lib/api/errors";
import { authApi } from "@/lib/auth/api";
import { useAuth } from "@/lib/auth/auth-context";
import { ROUTES } from "@/lib/auth/routes";
import type { Session } from "@/lib/auth/types";
import { validateFullName } from "@/lib/auth/validation";

const LANGUAGES = [
  { value: "auto", label: "Auto-detect" },
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "hinglish", label: "Hinglish" },
];

export default function AccountPage() {
  return (
    <RequireAuth>
      <AppHeader subtitle="Account settings" />
      <div className="py-8">
        <h1 className="text-3xl font-semibold tracking-tight">Account</h1>
        <p className="mt-2 text-sm text-slate-400">Manage your profile, password and signed-in devices.</p>
      </div>
      <div className="space-y-5 pb-10">
        <ProfileCard />
        <SecurityCard />
        <SessionsCard />
      </div>
    </RequireAuth>
  );
}

function Card({ icon, title, description, children }: { icon: React.ReactNode; title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-5 sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-cyan-300/10 text-cyan-200 [&>svg]:h-5 [&>svg]:w-5">{icon}</span>
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="mt-0.5 text-sm text-slate-500">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function ProfileCard() {
  const { user, setUser } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [language, setLanguage] = useState(user?.language ?? "en");
  const [nameError, setNameError] = useState<string>();
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  if (!user) return null;
  const dirty = fullName.trim() !== user.full_name || language !== user.language;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const error = validateFullName(fullName);
    setNameError(error);
    setStatus(null);
    if (error) return;
    setSaving(true);
    try {
      setUser(await authApi.updateProfile({ full_name: fullName.trim(), language }));
      setStatus({ tone: "success", message: "Profile updated." });
    } catch (err) {
      setStatus({ tone: "error", message: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card icon={<UserRound />} title="Profile" description="How you appear and the language answers default to.">
      <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {status && (
          <div className="sm:col-span-2">
            <Alert tone={status.tone}>{status.message}</Alert>
          </div>
        )}
        <TextField label="Full name" value={fullName} onChange={(event) => setFullName(event.target.value)} error={nameError} autoComplete="name" />
        <TextField label="Email" value={user.email} disabled hint={user.email_verified ? "Verified" : "Not verified"} />
        <div>
          <label htmlFor="language" className="mb-1.5 block text-sm font-medium text-slate-300">
            Preferred language
          </label>
          <select
            id="language"
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300/40"
          >
            {LANGUAGES.map((option) => (
              <option key={option.value} value={option.value} className="bg-slate-900">
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end justify-end">
          <Button type="submit" loading={saving} disabled={!dirty}>
            Save changes
          </Button>
        </div>
      </form>
    </Card>
  );
}

function SecurityCard() {
  return (
    <Card icon={<KeyRound />} title="Password" description="Use a strong password you don't use anywhere else.">
      <Link href={ROUTES.changePassword} className="inline-flex rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-white/[0.08]">
        Change password
      </Link>
    </Card>
  );
}

function SessionsCard() {
  const { logoutAll } = useAuth();
  const router = useRouter();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [signingOutAll, setSigningOutAll] = useState(false);

  const load = useCallback(async () => {
    try {
      setSessions(await authApi.sessions());
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const revoke = async (id: string) => {
    setBusyId(id);
    try {
      await authApi.revokeSession(id);
      setSessions((current) => current?.filter((session) => session.id !== id) ?? null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const signOutEverywhere = async () => {
    if (!window.confirm("Sign out of all devices, including this one?")) return;
    setSigningOutAll(true);
    try {
      await logoutAll();
    } finally {
      router.replace(ROUTES.login);
    }
  };

  return (
    <Card icon={<Monitor />} title="Signed-in devices" description="Sign out of devices you don't recognise.">
      <Alert tone="error">{error}</Alert>
      {sessions === null && !error && <p className="text-sm text-slate-500">Loading sessions…</p>}
      <ul className="divide-y divide-white/[0.06]">
        {sessions?.map((session) => (
          <li key={session.id} className="flex items-center gap-3 py-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[0.04] text-slate-400">
              {isMobile(session.user_agent) ? <Smartphone className="h-4 w-4" /> : <Monitor className="h-4 w-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm text-slate-200">
                <span className="truncate">{describeDevice(session.user_agent)}</span>
                {session.current && <span className="rounded-full bg-emerald-300/10 px-2 py-0.5 text-[11px] text-emerald-300">This device</span>}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {session.ip_address ?? "Unknown IP"} · Active {formatRelative(session.last_used_at)}
              </div>
            </div>
            {!session.current && (
              <Button variant="ghost" onClick={() => void revoke(session.id)} loading={busyId === session.id} className="text-xs">
                Sign out
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-4 border-t border-white/[0.06] pt-4">
        <Button variant="danger" onClick={signOutEverywhere} loading={signingOutAll}>
          <LogOut className="h-4 w-4" /> Sign out of all devices
        </Button>
      </div>
    </Card>
  );
}

function isMobile(userAgent: string | null): boolean {
  return Boolean(userAgent && /android|iphone|ipad|mobile/i.test(userAgent));
}

function describeDevice(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";
  const browser = /edg\//i.test(userAgent) ? "Edge" : /chrome\//i.test(userAgent) ? "Chrome" : /firefox\//i.test(userAgent) ? "Firefox" : /safari\//i.test(userAgent) ? "Safari" : "Browser";
  const os = /windows/i.test(userAgent) ? "Windows" : /android/i.test(userAgent) ? "Android" : /iphone|ipad/i.test(userAgent) ? "iOS" : /mac os/i.test(userAgent) ? "macOS" : /linux/i.test(userAgent) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

function formatRelative(iso: string): string {
  const timestamp = Date.parse(iso.endsWith("Z") || iso.includes("+") ? iso : `${iso}Z`);
  const minutes = Math.round((Date.now() - timestamp) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}
