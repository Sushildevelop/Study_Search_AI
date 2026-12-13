"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { motion, useAnimationControls } from "framer-motion";
import { ArrowRight, Lock, LogIn, Mail } from "lucide-react";
import { AuthHeader, AuthItem, AuthStagger } from "@/components/auth/auth-shell";
import { GuestOnly } from "@/components/auth/guest-only";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/field";
import { ApiError, errorMessage, type FieldErrors } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/auth-context";
import { postLoginPath, ROUTES, verifyEmailPath } from "@/lib/auth/routes";
import { normalizeEmail, validateEmail } from "@/lib/auth/validation";

const NOTICES: Record<string, string> = {
  reset: "Your password has been reset. Sign in with your new password.",
  expired: "Your session has ended. Please sign in again.",
};

export default function LoginPage() {
  return (
    <Suspense>
      <GuestOnly>
        <LoginForm />
      </GuestOnly>
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const notice = NOTICES[params.get("notice") ?? ""];
  const { login } = useAuth();

  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // Purely visual: the form gives a short shake when sign-in is refused.
  const shake = useAnimationControls();
  const nudge = () => void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.45 } });

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const errors: FieldErrors = {};
    const emailError = validateEmail(email);
    if (emailError) errors.email = emailError;
    if (!password) errors.password = "Password is required.";
    setFieldErrors(errors);
    setFormError("");
    if (Object.keys(errors).length) {
      nudge();
      return;
    }

    setSubmitting(true);
    const normalized = normalizeEmail(email);
    try {
      const user = await login(normalized, password);
      router.replace(postLoginPath(user, next));
    } catch (error) {
      if (error instanceof ApiError && error.code === "email_not_verified") {
        router.push(`${verifyEmailPath(normalized, next)}&sent=1`);
        return;
      }
      if (error instanceof ApiError) setFieldErrors(error.fieldErrors);
      setFormError(errorMessage(error));
      setSubmitting(false);
      nudge();
    }
  };

  return (
    <motion.div animate={shake}>
      <AuthStagger>
        <AuthItem>
          <AuthHeader icon={<LogIn />} title="Welcome back" description="Sign in to pick up right where you left off." />
        </AuthItem>
        <form onSubmit={onSubmit} noValidate className="auth-fields space-y-4">
          {notice && !formError && (
            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
              <Alert tone="success">{notice}</Alert>
            </motion.div>
          )}
          {formError && (
            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
              <Alert tone="error">{formError}</Alert>
            </motion.div>
          )}
          <AuthItem>
            <TextField
              label="Email"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@example.com"
              icon={<Mail />}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={fieldErrors.email}
              autoFocus
            />
          </AuthItem>
          <AuthItem>
            <PasswordField
              label="Password"
              name="password"
              autoComplete="current-password"
              placeholder="Your password"
              icon={<Lock />}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              error={fieldErrors.password}
            />
            <div className="mt-2 text-right">
              <Link href={ROUTES.forgotPassword} className="text-xs font-medium text-cyan-300 hover:text-cyan-200">
                Forgot password?
              </Link>
            </div>
          </AuthItem>
          <AuthItem>
            <Button type="submit" loading={submitting} fullWidth className="auth-cta landing-shine group relative overflow-hidden">
              Sign in
              {!submitting && <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden />}
            </Button>
          </AuthItem>
        </form>
        <AuthItem>
          <p className="mt-6 text-center text-sm text-slate-400">
            New to StudySearch AI?{" "}
            <Link href={ROUTES.register} className="font-medium text-cyan-300 hover:text-cyan-200">
              Create an account
            </Link>
          </p>
        </AuthItem>
      </AuthStagger>
    </motion.div>
  );
}
