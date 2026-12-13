"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { ArrowRight, Check, Lock, Mail, Sparkles, UserRound } from "lucide-react";
import { AuthHeader, AuthItem, AuthStagger } from "@/components/auth/auth-shell";
import { GuestOnly } from "@/components/auth/guest-only";
import { PasswordMeter } from "@/components/auth/password-meter";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/field";
import { ApiError, errorMessage, type FieldErrors } from "@/lib/api/errors";
import { authApi } from "@/lib/auth/api";
import { ROUTES, verifyEmailPath } from "@/lib/auth/routes";
import { normalizeEmail, validateEmail, validateFullName, validateNewPassword } from "@/lib/auth/validation";

const PERKS = ["Free plan", "Cited NCERT answers", "English · हिंदी · Hinglish"];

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
  // Purely visual: the form gives a short shake when it cannot be submitted.
  const shake = useAnimationControls();
  const nudge = () => void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.45 } });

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
    if (Object.keys(errors).length) {
      nudge();
      return;
    }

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
      nudge();
    }
  };

  // Live progress, using the same checks as submit. Display only — submit still validates everything.
  const passwordOk = !validateNewPassword(form.password);
  const matches = form.confirm.length > 0 && form.confirm === form.password;
  const done = [!validateFullName(form.full_name), !validateEmail(form.email), passwordOk, passwordOk && matches].filter(Boolean).length;
  const ready = done === 4;

  return (
    <motion.div animate={shake}>
      <AuthStagger>
        <AuthItem>
          <AuthHeader icon={<Sparkles />} title="Create your account" description="Start learning with NCERT-grounded answers in minutes." />
        </AuthItem>
        <AuthItem>
          <ul className="-mt-2 mb-5 flex flex-wrap gap-1.5">
            {PERKS.map((perk) => (
              <li key={perk} className="inline-flex items-center gap-1.5 rounded-full bg-cyan-300/[0.07] px-2.5 py-1 text-[11.5px] font-medium text-cyan-100 ring-1 ring-cyan-300/20">
                <Check className="h-3 w-3 text-cyan-300" strokeWidth={3} /> {perk}
              </li>
            ))}
          </ul>
        </AuthItem>
        <AuthItem>
          <div className="mb-5" aria-hidden>
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium">
              <span className="text-slate-500">Your details</span>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={ready ? "ready" : done}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className={ready ? "text-emerald-300" : "text-slate-400"}
                >
                  {ready ? "All set" : `${done} of 4`}
                </motion.span>
              </AnimatePresence>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-white/10">
              <motion.div
                className="h-full origin-left rounded-full bg-gradient-to-r from-cyan-300 via-indigo-400 to-fuchsia-400"
                initial={false}
                animate={{ scaleX: done / 4 }}
                transition={{ type: "spring", stiffness: 180, damping: 24 }}
              />
            </div>
          </div>
        </AuthItem>
        <form onSubmit={onSubmit} noValidate className="auth-fields space-y-4">
          {formError && (
            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
              <Alert tone="error">{formError}</Alert>
            </motion.div>
          )}
          {emailTaken && (
            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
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
            </motion.div>
          )}
          <AuthItem>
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
          </AuthItem>
          <AuthItem>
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
          </AuthItem>
          <AuthItem>
            <PasswordField
              label="Password"
              name="new-password"
              autoComplete="new-password"
              placeholder="Create a password"
              icon={<Lock />}
              value={form.password}
              onChange={update("password")}
              error={fieldErrors.password}
            />
            <div className="mt-2 text-xs text-slate-500">
              <PasswordMeter password={form.password} />
            </div>
          </AuthItem>
          <AuthItem>
            <PasswordField
              label="Confirm password"
              name="confirm-password"
              autoComplete="new-password"
              placeholder="Repeat your password"
              icon={<Lock />}
              value={form.confirm}
              onChange={update("confirm")}
              error={fieldErrors.confirm}
              hint={
                form.confirm ? (
                  <span className={`inline-flex items-center gap-1.5 font-medium transition-colors duration-300 ${matches ? "text-emerald-300" : "text-amber-200/80"}`}>
                    {matches && <Check className="h-3 w-3" strokeWidth={3.5} />}
                    {matches ? "Passwords match" : "Doesn't match yet"}
                  </span>
                ) : undefined
              }
            />
          </AuthItem>
          <AuthItem>
            <Button type="submit" loading={submitting} fullWidth className="auth-cta landing-shine group relative overflow-hidden">
              Create account
              {!submitting && <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden />}
            </Button>
          </AuthItem>
          <AuthItem>
            <p className="text-center text-xs leading-5 text-slate-500">
              We&apos;ll email you a 6-digit code to verify your address.
            </p>
          </AuthItem>
        </form>
        <AuthItem>
          <p className="mt-6 text-center text-sm text-slate-400">
            Already have an account?{" "}
            <Link href={ROUTES.login} className="font-medium text-cyan-300 hover:text-cyan-200">
              Sign in
            </Link>
          </p>
        </AuthItem>
      </AuthStagger>
    </motion.div>
  );
}
