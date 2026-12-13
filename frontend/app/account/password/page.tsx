"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { ArrowLeft, Lock, ShieldCheck } from "lucide-react";
import { PasswordStrength } from "@/components/auth/password-strength";
import { RequireAuth } from "@/components/auth/require-auth";
import { AppHeader } from "@/components/layout/app-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/field";
import { ApiError, errorMessage, type FieldErrors } from "@/lib/api/errors";
import { authApi } from "@/lib/auth/api";
import { useAuth } from "@/lib/auth/auth-context";
import { homeFor, ROUTES } from "@/lib/auth/routes";
import { validateNewPassword } from "@/lib/auth/validation";

export default function ChangePasswordPage() {
  return (
    <RequireAuth allowPasswordChange>
      <Suspense>
        <ChangePasswordForm />
      </Suspense>
    </RequireAuth>
  );
}

function ChangePasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, setUser } = useAuth();
  const required = Boolean(user?.must_change_password) || params.get("required") === "1";

  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const update = (field: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const errors: FieldErrors = {};
    if (!form.current) errors.current = "Enter your current password.";
    const nextError = validateNewPassword(form.next);
    if (nextError) errors.next = nextError;
    else if (form.next === form.current) errors.next = "Choose a password different from the current one.";
    if (!errors.next && form.confirm !== form.next) errors.confirm = "Passwords do not match.";
    setFieldErrors(errors);
    setFormError("");
    setSuccess("");
    if (Object.keys(errors).length) return;

    setSubmitting(true);
    try {
      const result = await authApi.changePassword({ current_password: form.current, new_password: form.next });
      setUser(result.user);
      if (required) {
        router.replace(homeFor(result.user));
        return;
      }
      setForm({ current: "", next: "", confirm: "" });
      setSuccess(result.message);
    } catch (err) {
      if (err instanceof ApiError && err.code === "invalid_current_password") {
        setFieldErrors({ current: err.message });
      } else {
        if (err instanceof ApiError && err.fieldErrors.new_password) setFieldErrors({ next: err.fieldErrors.new_password });
        setFormError(errorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* A forced change has no sidebar (see AccountFrame), so keep the header with its sign-out menu. */}
      {user?.must_change_password && <AppHeader subtitle="Account security" />}
      <div className="mx-auto max-w-lg py-10">
        {!required && (
          <Link href={ROUTES.account} className="mb-6 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-300">
            <ArrowLeft className="h-4 w-4" /> Back to account
          </Link>
        )}
        <div className="app-card rounded-[24px] border border-white/10 bg-white/[0.04] p-6 sm:p-8">
          <span className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-cyan-300/10 text-cyan-200 ring-1 ring-cyan-300/20">
            <ShieldCheck className="h-6 w-6" />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">{required ? "Set your own password" : "Change password"}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            {required
              ? "Your account was created with a temporary password. Choose a new one to continue."
              : "Other devices will be signed out after you change it."}
          </p>
          <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
            <Alert tone="error">{formError}</Alert>
            {success && <Alert tone="success">{success}</Alert>}
            <PasswordField
              label={required ? "Temporary password" : "Current password"}
              autoComplete="current-password"
              icon={<Lock />}
              value={form.current}
              onChange={update("current")}
              error={fieldErrors.current}
              autoFocus
            />
            <PasswordField
              label="New password"
              autoComplete="new-password"
              icon={<Lock />}
              value={form.next}
              onChange={update("next")}
              error={fieldErrors.next}
              hint={<PasswordStrength password={form.next} />}
            />
            <PasswordField
              label="Confirm new password"
              autoComplete="new-password"
              icon={<Lock />}
              value={form.confirm}
              onChange={update("confirm")}
              error={fieldErrors.confirm}
            />
            <Button type="submit" loading={submitting} fullWidth>
              {required ? "Save and continue" : "Update password"}
            </Button>
          </form>
        </div>
      </div>
    </>
  );
}
