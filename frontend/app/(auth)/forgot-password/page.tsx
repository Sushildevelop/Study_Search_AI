"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, KeyRound, Lock, Mail } from "lucide-react";
import { AuthHeader } from "@/components/auth/auth-shell";
import { OtpInput } from "@/components/auth/otp-input";
import { PasswordStrength } from "@/components/auth/password-strength";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/field";
import { ApiError, errorMessage } from "@/lib/api/errors";
import { authApi } from "@/lib/auth/api";
import { ROUTES } from "@/lib/auth/routes";
import { normalizeEmail, validateEmail, validateNewPassword, validateOtp } from "@/lib/auth/validation";
import { useCountdown } from "@/lib/hooks/use-countdown";

type Step = "email" | "code" | "password";

const RESEND_COOLDOWN_SECONDS = 60;
const STEP_COPY: Record<Step, { title: string; description: string }> = {
  email: { title: "Reset your password", description: "Enter your account email and we'll send you a 6-digit code." },
  code: { title: "Check your email", description: "Enter the code we sent you. It expires in 10 minutes." },
  password: { title: "Choose a new password", description: "You'll be signed out of all other devices." },
};

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState<{ password?: string; confirm?: string }>({});
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const cooldown = useCountdown();
  const verifying = useRef(false);

  const normalized = normalizeEmail(email);

  const requestCode = async (event?: FormEvent) => {
    event?.preventDefault();
    const emailError = validateEmail(email);
    if (emailError) {
      setError(emailError);
      return;
    }
    setLoading(true);
    setError("");
    try {
      await authApi.forgotPassword({ email: normalized });
      setNotice(`If an account exists for ${normalized}, we've sent a code to it.`);
      setCode("");
      setStep("code");
      cooldown.start(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async (value: string) => {
    const codeError = validateOtp(value);
    if (codeError) {
      setError(codeError);
      return;
    }
    if (verifying.current) return;
    verifying.current = true;
    setLoading(true);
    setError("");
    try {
      const { reset_token } = await authApi.verifyResetCode({ email: normalized, code: value });
      setResetToken(reset_token);
      setNotice("");
      setStep("password");
    } catch (err) {
      setError(errorMessage(err));
      setCode("");
      if (err instanceof ApiError && (err.code === "otp_expired" || err.code === "otp_attempts_exceeded")) cooldown.start(0);
    } finally {
      verifying.current = false;
      setLoading(false);
    }
  };

  const resetPassword = async (event: FormEvent) => {
    event.preventDefault();
    const passwordError = validateNewPassword(password);
    const errors = {
      password: passwordError,
      confirm: !passwordError && confirm !== password ? "Passwords do not match." : undefined,
    };
    setFieldError(errors);
    setError("");
    if (errors.password || errors.confirm) return;

    setLoading(true);
    try {
      await authApi.resetPassword({ reset_token: resetToken, new_password: password });
      router.replace(`${ROUTES.login}?notice=reset&email=${encodeURIComponent(normalized)}`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "reset_token_invalid") {
        setStep("email");
        setResetToken("");
      }
      if (err instanceof ApiError && err.fieldErrors.new_password) setFieldError({ password: err.fieldErrors.new_password });
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  const { title, description } = STEP_COPY[step];

  return (
    <>
      <span className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-cyan-300/10 text-cyan-200 ring-1 ring-cyan-300/20">
        <KeyRound className="h-6 w-6" />
      </span>
      <AuthHeader title={title} description={description} />
      <StepIndicator step={step} />

      <div className="space-y-4">
        {notice && !error && <Alert tone="success">{notice}</Alert>}
        <Alert tone="error">{error}</Alert>
      </div>

      {step === "email" && (
        <form onSubmit={requestCode} noValidate className="mt-4 space-y-4">
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            icon={<Mail />}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoFocus
          />
          <Button type="submit" loading={loading} fullWidth>
            Send reset code
          </Button>
        </form>
      )}

      {step === "code" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void verifyCode(code);
          }}
          noValidate
          className="mt-4 space-y-5"
        >
          <OtpInput value={code} onChange={setCode} onComplete={(value) => void verifyCode(value)} disabled={loading} invalid={Boolean(error)} />
          <Button type="submit" loading={loading} fullWidth>
            Verify code
          </Button>
          <div className="flex items-center justify-between text-sm">
            <button type="button" onClick={() => setStep("email")} className="text-slate-500 hover:text-slate-300">
              Use a different email
            </button>
            {cooldown.active ? (
              <span className="text-slate-500">Resend in {cooldown.seconds}s</span>
            ) : (
              <button type="button" onClick={() => void requestCode()} className="font-medium text-cyan-300 hover:text-cyan-200">
                Resend code
              </button>
            )}
          </div>
        </form>
      )}

      {step === "password" && (
        <form onSubmit={resetPassword} noValidate className="mt-4 space-y-4">
          <PasswordField
            label="New password"
            autoComplete="new-password"
            icon={<Lock />}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldError.password}
            hint={<PasswordStrength password={password} />}
            autoFocus
          />
          <PasswordField
            label="Confirm new password"
            autoComplete="new-password"
            icon={<Lock />}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            error={fieldError.confirm}
          />
          <Button type="submit" loading={loading} fullWidth>
            Reset password
          </Button>
        </form>
      )}

      <p className="mt-6 text-center text-sm">
        <Link href={ROUTES.login} className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-300">
          <ArrowLeft className="h-4 w-4" /> Back to sign in
        </Link>
      </p>
    </>
  );
}

function StepIndicator({ step }: { step: Step }) {
  const steps: Step[] = ["email", "code", "password"];
  const current = steps.indexOf(step);
  return (
    <ol className="mb-5 flex gap-1.5" aria-label={`Step ${current + 1} of ${steps.length}`}>
      {steps.map((item, index) => (
        <li key={item} className={`h-1 flex-1 rounded-full ${index <= current ? "bg-cyan-300" : "bg-white/10"}`} />
      ))}
    </ol>
  );
}
