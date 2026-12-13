"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Copy, Mail, UserPlus, UserRound, X } from "lucide-react";
import { PasswordStrength } from "@/components/auth/password-strength";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/field";
import { ApiError, errorMessage, type FieldErrors } from "@/lib/api/errors";
import { adminApi } from "@/lib/auth/api";
import type { StaffCreateResponse } from "@/lib/auth/types";
import { normalizeEmail, validateEmail, validateFullName, validateNewPassword } from "@/lib/auth/validation";

type Props = { open: boolean; onClose: () => void; onCreated: () => void };

const EMPTY_FORM = { full_name: "", email: "", role: "STAFF" as "STAFF" | "ADMIN", password: "" };

export function CreateStaffDialog({ open, onClose, onCreated }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [setPasswordManually, setSetPasswordManually] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<StaffCreateResponse | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  const reset = () => {
    setForm(EMPTY_FORM);
    setSetPasswordManually(false);
    setFieldErrors({});
    setFormError("");
    setCreated(null);
    setCopied(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const errors: FieldErrors = {};
    const nameError = validateFullName(form.full_name);
    const emailError = validateEmail(form.email);
    const passwordError = setPasswordManually ? validateNewPassword(form.password) : undefined;
    if (nameError) errors.full_name = nameError;
    if (emailError) errors.email = emailError;
    if (passwordError) errors.password = passwordError;
    setFieldErrors(errors);
    setFormError("");
    if (Object.keys(errors).length) return;

    setSubmitting(true);
    try {
      const result = await adminApi.createStaff({
        full_name: form.full_name.trim(),
        email: normalizeEmail(form.email),
        role: form.role,
        password: setPasswordManually ? form.password : undefined,
      });
      setCreated(result);
      onCreated();
    } catch (err) {
      if (err instanceof ApiError && err.code === "email_taken") setFieldErrors({ email: err.message });
      else {
        if (err instanceof ApiError) setFieldErrors(err.fieldErrors);
        setFormError(errorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const copyPassword = async () => {
    if (!created?.temporary_password) return;
    await navigator.clipboard.writeText(created.temporary_password);
    setCopied(true);
  };

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-[24px] border border-white/10 bg-[var(--app-pop,#0b1726)] p-0 text-slate-100 shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="p-6 sm:p-7">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">{created ? "Account created" : "Add a staff member"}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {created ? "Share the sign-in details securely." : "They'll be asked to set their own password at first sign-in."}
            </p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-white/5 hover:text-slate-200">
            <X className="h-5 w-5" />
          </button>
        </div>

        {created ? (
          <div className="space-y-4">
            <Alert tone="success">
              {created.user.full_name} ({created.user.email}) can now sign in as {created.user.role.toLowerCase()}. An invitation email has been sent.
            </Alert>
            {created.temporary_password && (
              <div>
                <div className="mb-1.5 text-sm font-medium text-slate-300">Temporary password</div>
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5">
                  <code className="flex-1 break-all font-mono text-sm text-cyan-100">{created.temporary_password}</code>
                  <button type="button" onClick={copyPassword} className="rounded-md p-1 text-slate-400 hover:text-white" aria-label="Copy password">
                    {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">This is shown only once. It stops working after their first password change.</p>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={reset}>
                Add another
              </Button>
              <Button onClick={close}>Done</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            <Alert tone="error">{formError}</Alert>
            <TextField
              label="Full name"
              icon={<UserRound />}
              value={form.full_name}
              onChange={(event) => setForm({ ...form, full_name: event.target.value })}
              error={fieldErrors.full_name}
              autoFocus
            />
            <TextField
              label="Work email"
              type="email"
              icon={<Mail />}
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              error={fieldErrors.email}
            />
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-slate-300">Role</legend>
              <div className="grid grid-cols-2 gap-2">
                {(["STAFF", "ADMIN"] as const).map((role) => (
                  <label
                    key={role}
                    className={`cursor-pointer rounded-xl border px-3 py-2.5 text-sm transition ${
                      form.role === role ? "border-cyan-300/40 bg-cyan-300/10 text-cyan-100" : "border-white/10 bg-black/20 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <input type="radio" name="role" value={role} checked={form.role === role} onChange={() => setForm({ ...form, role })} className="sr-only" />
                    <span className="font-semibold">{role === "STAFF" ? "Staff" : "Admin"}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">{role === "STAFF" ? "Support & content review" : "Full platform control"}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex items-center gap-2 text-sm text-slate-400">
              <input type="checkbox" checked={setPasswordManually} onChange={(event) => setSetPasswordManually(event.target.checked)} className="accent-cyan-300" />
              Set the temporary password myself
            </label>
            {setPasswordManually ? (
              <PasswordField
                label="Temporary password"
                autoComplete="new-password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                error={fieldErrors.password}
                hint={<PasswordStrength password={form.password} />}
              />
            ) : (
              <p className="text-xs text-slate-500">A strong temporary password will be generated and emailed to them.</p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting}>
                <UserPlus className="h-4 w-4" /> Create account
              </Button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
