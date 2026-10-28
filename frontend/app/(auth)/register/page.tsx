"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Lock, Mail, UserRound } from "lucide-react";
import { AuthHeader } from "@/components/auth/auth-shell";
import { GuestOnly } from "@/components/auth/guest-only";
import { PasswordStrength } from "@/components/auth/password-strength";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/field";
import { ApiError, errorMessage, type FieldErrors } from "@/lib/api/errors";
import { authApi } from "@/lib/auth/api";
import { ROUTES, verifyEmailPath } from "@/lib/auth/routes";
import { normalizeEmail, validateEmail, validateFullName, validateNewPassword } from "@/lib/auth/validation";

export default function RegisterPage() {
  return (
    <GuestOnly>
      <RegisterForm />
    </GuestOnly>
  );
}

function RegisterForm() {
  const router = useRouter();
  const [form, setForm] = useState({ full_name: "", email: "", password: "", confirm: "" });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [emailTaken, setEmailTaken] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const update = (field: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    const nameError = validateFullName(form.full_name);
    const emailError = validateEmail(form.email);
    const passwordError = validateNewPassword(form.password);
    if (nameError) errors.full_name = nameError;
    if (emailError) errors.email = emailError;
    if (passwordError) errors.password = passwordError;
    if (!errors.password && form.confirm !== form.password) errors.confirm = "Passwords do not match.";
    return errors;
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const errors = validate();
    setFieldErrors(errors);
    setFormError("");
    setEmailTaken(false);
    if (Object.keys(errors).length) return;

    setSubmitting(true);
    const email = normalizeEmail(form.email);
    try {
      await authApi.register({ email, password: form.password, full_name: form.full_name.trim() });
      router.push(`${verifyEmailPath(email)}&sent=1`);
    } catch (error) {
      if (error instanceof ApiError && error.code === "email_taken") {
        setEmailTaken(true);
      } else {
        if (error instanceof ApiError) setFieldErrors(error.fieldErrors);
        setFormError(errorMessage(error));
      }
      setSubmitting(false);
    }
  };

  return (
    <>
      <AuthHeader title="Create your account" description="Start learning with NCERT-grounded answers in minutes." />
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Alert tone="error">{formError}</Alert>
        {emailTaken && (
          <Alert tone="info">
            An account with this email already exists.{" "}
            <Link href={`${ROUTES.login}?email=${encodeURIComponent(normalizeEmail(form.email))}`} className="font-semibold underline">
              Sign in
            </Link>{" "}
            or{" "}
            <Link href={ROUTES.forgotPassword} className="font-semibold underline">
              reset your password
            </Link>
            .
          </Alert>
        )}
        <TextField
          label="Full name"
          name="name"
          autoComplete="name"
          placeholder="Asha Rao"
          icon={<UserRound />}
          value={form.full_name}
          onChange={update("full_name")}
          error={fieldErrors.full_name}
          autoFocus
        />
        <TextField
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          icon={<Mail />}
          value={form.email}
          onChange={update("email")}
          error={fieldErrors.email}
        />
        <PasswordField
          label="Password"
          name="new-password"
          autoComplete="new-password"
          placeholder="Create a password"
          icon={<Lock />}
          value={form.password}
          onChange={update("password")}
          error={fieldErrors.password}
          hint={<PasswordStrength password={form.password} />}
        />
        <PasswordField
          label="Confirm password"
          name="confirm-password"
          autoComplete="new-password"
          placeholder="Repeat your password"
          icon={<Lock />}
          value={form.confirm}
          onChange={update("confirm")}
          error={fieldErrors.confirm}
        />
        <Button type="submit" loading={submitting} fullWidth>
          Create account
        </Button>
        <p className="text-center text-xs leading-5 text-slate-500">
          We&apos;ll email you a 6-digit code to verify your address.
        </p>
      </form>
      <p className="mt-6 text-center text-sm text-slate-400">
        Already have an account?{" "}
        <Link href={ROUTES.login} className="font-medium text-cyan-300 hover:text-cyan-200">
          Sign in
        </Link>
      </p>
    </>
  );
}
