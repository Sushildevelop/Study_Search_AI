"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState, type FormEvent } from "react";
import { Mail, MailCheck } from "lucide-react";
import { AuthHeader } from "@/components/auth/auth-shell";
import { OtpInput } from "@/components/auth/otp-input";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { ApiError, errorMessage } from "@/lib/api/errors";
import { useCountdown } from "@/lib/hooks/use-countdown";
import { authApi } from "@/lib/auth/api";
import { useAuth } from "@/lib/auth/auth-context";
import { postLoginPath, ROUTES } from "@/lib/auth/routes";
import { normalizeEmail, validateEmail, validateOtp } from "@/lib/auth/validation";

const RESEND_COOLDOWN_SECONDS = 60;

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailForm />
    </Suspense>
  );
}

function VerifyEmailForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const { verifyEmail } = useAuth();

  const initialEmail = params.get("email") ?? "";
  const [email, setEmail] = useState(initialEmail);
  const [editingEmail, setEditingEmail] = useState(!initialEmail);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [notice, setNotice] = useState(params.get("sent") ? `We sent a 6-digit code to ${initialEmail}.` : "");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const cooldown = useCountdown(params.get("sent") ? RESEND_COOLDOWN_SECONDS : 0);
  const submittedCode = useRef<string | null>(null);

  const submit = async (value: string) => {
    const emailError = validateEmail(email);
    const codeError = validateOtp(value);
    if (emailError || codeError) {
      setError(emailError ?? codeError ?? "");
      return;
    }
    if (submitting || submittedCode.current === value) return;
    submittedCode.current = value;
    setSubmitting(true);
    setError("");
    setErrorCode("");
    try {
      const user = await verifyEmail(normalizeEmail(email), value);
      router.replace(postLoginPath(user, next));
    } catch (err) {
      const failure = err instanceof ApiError ? err.code : "";
      setError(errorMessage(err));
      setErrorCode(failure);
      // A dead code can't be retried, so let them request a new one straight away.
      if (failure === "otp_expired" || failure === "otp_attempts_exceeded") cooldown.start(0);
      setCode("");
      submittedCode.current = null;
      setSubmitting(false);
    }
  };

  const resend = async () => {
    const emailError = validateEmail(email);
    if (emailError) {
      setError(emailError);
      return;
    }
    setResending(true);
    setError("");
    setErrorCode("");
    try {
      await authApi.sendCode({ email: normalizeEmail(email), purpose: "email_verification" });
      setNotice(`If ${normalizeEmail(email)} is waiting for verification, a new code is on its way.`);
      setEditingEmail(false);
      setCode("");
      cooldown.start(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setResending(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit(code);
  };

  return (
    <>
      <span className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-cyan-300/10 text-cyan-200 ring-1 ring-cyan-300/20">
        <MailCheck className="h-6 w-6" />
      </span>
      <AuthHeader
        title="Verify your email"
        description={
          editingEmail ? "Enter your email and we'll send you a verification code." : (
            <>
              Enter the code sent to <span className="font-medium text-slate-200">{email}</span>.{" "}
              <button type="button" onClick={() => setEditingEmail(true)} className="font-medium text-cyan-300 hover:text-cyan-200">
                Change
              </button>
            </>
          )
        }
      />
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {notice && !error && <Alert tone="success">{notice}</Alert>}
        <Alert tone="error">
          {error}
          {errorCode === "already_verified" && (
            <>
              {" "}
              <Link href={`${ROUTES.login}?email=${encodeURIComponent(normalizeEmail(email))}`} className="font-semibold underline">
                Go to sign in
              </Link>
            </>
          )}
        </Alert>
        {editingEmail && (
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            icon={<Mail />}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        )}
        <OtpInput value={code} onChange={setCode} onComplete={(value) => void submit(value)} disabled={submitting} invalid={Boolean(error)} />
        <Button type="submit" loading={submitting} fullWidth>
          Verify email
        </Button>
      </form>
      <div className="mt-6 text-center text-sm text-slate-400">
        Didn&apos;t get a code? Check spam, or{" "}
        {cooldown.active ? (
          <span className="text-slate-500">resend in {cooldown.seconds}s</span>
        ) : (
          <button type="button" onClick={resend} disabled={resending} className="font-medium text-cyan-300 hover:text-cyan-200 disabled:opacity-60">
            {resending ? "sending…" : "send a new code"}
          </button>
        )}
      </div>
      <p className="mt-3 text-center text-sm">
        <Link href={ROUTES.login} className="text-slate-500 hover:text-slate-300">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
