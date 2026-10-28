"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Search, UserPlus } from "lucide-react";
import { CreateStaffDialog } from "@/components/admin/create-staff-dialog";
import { UserMenu } from "@/components/auth/user-menu";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { errorMessage } from "@/lib/api/errors";
import { adminApi, type UserFilters } from "@/lib/auth/api";
import { useAuth } from "@/lib/auth/auth-context";
import type { Role, User, UserList, UserStatus } from "@/lib/auth/types";

const PAGE_SIZE = 20;
const STATUS_STYLES: Record<UserStatus, string> = {
  active: "bg-emerald-300/10 text-emerald-300",
  pending_verification: "bg-amber-300/10 text-amber-200",
  suspended: "bg-rose-300/10 text-rose-300",
  inactive: "bg-white/5 text-slate-400",
};
const STATUS_LABELS: Record<UserStatus, string> = {
  active: "Active",
  pending_verification: "Unverified",
  suspended: "Suspended",
  inactive: "Inactive",
};

export default function AdminUsersPage() {
  const [filters, setFilters] = useState<UserFilters>({ page: 1, page_size: PAGE_SIZE });
  const [search, setSearch] = useState("");
  const [data, setData] = useState<UserList | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);

  const load = useCallback(async (current: UserFilters) => {
    setLoading(true);
    try {
      setData(await adminApi.listUsers(current));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(filters);
  }, [filters, load]);

  // Debounce free-text search so typing doesn't fire a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) => (current.q === (search.trim() || undefined) ? current : { ...current, q: search.trim() || undefined, page: 1 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const replaceUser = (updated: User) =>
    setData((current) => current && { ...current, items: current.items.map((item) => (item.id === updated.id ? updated : item)) });

  return (
    <main className="min-h-screen bg-[#050912] p-4 text-slate-100 sm:p-7">
      <div className="mx-auto max-w-[1400px]">
        <div className="mb-6 flex items-center justify-between">
          <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-300">
            <ArrowLeft className="h-4 w-4" /> Control center
          </Link>
          <UserMenu />
        </div>
        <header className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <div className="text-xs uppercase tracking-[.18em] text-slate-600">Administration</div>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">Users</h1>
            <p className="mt-2 text-sm text-slate-500">Customers sign up themselves. Staff and admin accounts are created here.</p>
          </div>
          <Button onClick={() => setDialogOpen(true)}>
            <UserPlus className="h-4 w-4" /> Add staff member
          </Button>
        </header>

        <section className="mt-6 overflow-hidden rounded-2xl border border-white/8 bg-white/[0.03]">
          <div className="flex flex-col gap-3 border-b border-white/8 p-4 sm:flex-row">
            <label className="flex flex-1 items-center gap-2 rounded-xl border border-white/8 bg-black/10 px-3">
              <Search className="h-4 w-4 text-slate-600" />
              <span className="sr-only">Search users</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name or email"
                className="w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-slate-700"
              />
            </label>
            <div className="flex gap-2">
              <FilterSelect
                label="Role"
                value={filters.role ?? ""}
                onChange={(value) => setFilters({ ...filters, role: (value || undefined) as Role | undefined, page: 1 })}
                options={[["", "All roles"], ["CUSTOMER", "Customer"], ["STAFF", "Staff"], ["ADMIN", "Admin"]]}
              />
              <FilterSelect
                label="Status"
                value={filters.status ?? ""}
                onChange={(value) => setFilters({ ...filters, status: (value || undefined) as UserStatus | undefined, page: 1 })}
                options={[["", "All statuses"], ["active", "Active"], ["pending_verification", "Unverified"], ["suspended", "Suspended"], ["inactive", "Inactive"]]}
              />
            </div>
          </div>

          {error && (
            <div className="p-4">
              <Alert tone="error">{error}</Alert>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-black/10 text-xs uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-4">User</th>
                  <th className="px-5 py-4">Role</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Last sign-in</th>
                  <th className="px-5 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={loading ? "opacity-60" : undefined}>
                {data?.items.map((user) => <UserRow key={user.id} user={user} onUpdated={replaceUser} onError={setError} />)}
                {data && data.items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-12 text-center text-slate-500">
                      No users match these filters.
                    </td>
                  </tr>
                )}
                {!data && loading && (
                  <tr>
                    <td colSpan={5} className="px-5 py-12 text-center text-slate-500">
                      Loading users…
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            page={filters.page}
            pageSize={filters.page_size}
            total={data?.total ?? null}
            noun="user"
            onPageChange={(page) => setFilters({ ...filters, page })}
          />
        </section>
      </div>
      <CreateStaffDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onCreated={() => void load(filters)} />
    </main>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: [string, string][] }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="rounded-xl border border-white/8 bg-black/10 px-3 py-2 text-sm text-slate-300 outline-none"
    >
      {options.map(([optionValue, optionLabel]) => (
        <option key={optionValue} value={optionValue} className="bg-slate-900">
          {optionLabel}
        </option>
      ))}
    </select>
  );
}

function UserRow({ user, onUpdated, onError }: { user: User; onUpdated: (user: User) => void; onError: (message: string) => void }) {
  const { user: me } = useAuth();
  const [busy, setBusy] = useState(false);
  const isSelf = me?.id === user.id;

  const run = async (action: () => Promise<User | void>, confirmMessage?: string) => {
    if (confirmMessage && !window.confirm(confirmMessage)) return;
    setBusy(true);
    try {
      const result = await action();
      if (result) onUpdated(result);
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const suspended = user.status === "suspended" || user.status === "inactive";

  return (
    <tr className="border-t border-white/6">
      <td className="px-5 py-4">
        <div className="font-medium">
          {user.full_name} {isSelf && <span className="text-xs text-slate-500">(you)</span>}
        </div>
        <div className="text-xs text-slate-600">{user.email}</div>
      </td>
      <td className="px-5 py-4">
        <select
          aria-label={`Role for ${user.email}`}
          value={user.role}
          disabled={busy || isSelf}
          onChange={(event) =>
            void run(
              () => adminApi.updateUser(user.id, { role: event.target.value as Role }),
              `Change ${user.email}'s role to ${event.target.value.toLowerCase()}? They will be signed out.`,
            )
          }
          className="rounded-lg border border-white/8 bg-black/10 px-2 py-1 text-xs text-slate-300 outline-none disabled:opacity-60"
        >
          <option value="CUSTOMER" className="bg-slate-900">Customer</option>
          <option value="STAFF" className="bg-slate-900">Staff</option>
          <option value="ADMIN" className="bg-slate-900">Admin</option>
        </select>
      </td>
      <td className="px-5 py-4">
        <span className={`rounded-full px-2.5 py-1 text-xs ${STATUS_STYLES[user.status]}`}>{STATUS_LABELS[user.status]}</span>
        {user.must_change_password && <span className="ml-2 text-xs text-amber-200/80">password change pending</span>}
      </td>
      <td className="px-5 py-4 text-slate-500">{user.last_login_at ? new Date(user.last_login_at).toLocaleString() : "Never"}</td>
      <td className="px-5 py-4">
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            className="text-xs"
            disabled={busy}
            onClick={() => void run(() => adminApi.revokeUserSessions(user.id), `Sign ${user.email} out of every device?`)}
          >
            Sign out everywhere
          </Button>
          {!isSelf &&
            (suspended ? (
              <Button variant="ghost" className="text-xs text-emerald-300" disabled={busy} onClick={() => void run(() => adminApi.updateUser(user.id, { status: "active" }))}>
                Reactivate
              </Button>
            ) : (
              <Button
                variant="ghost"
                className="text-xs text-rose-300"
                disabled={busy}
                onClick={() => void run(() => adminApi.updateUser(user.id, { status: "suspended" }), `Suspend ${user.email}? They will be signed out immediately.`)}
              >
                Suspend
              </Button>
            ))}
        </div>
      </td>
    </tr>
  );
}
