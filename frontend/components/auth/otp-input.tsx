"use client";

import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { OTP_LENGTH } from "@/lib/auth/validation";

type OtpInputProps = {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  length?: number;
};

/** Segmented one-time-code input with paste, backspace and arrow-key support. */
export function OtpInput({ value, onChange, onComplete, disabled, invalid, length = OTP_LENGTH }: OtpInputProps) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, index) => value[index] ?? "");

  const focus = (index: number) => inputs.current[Math.max(0, Math.min(index, length - 1))]?.focus();

  const commit = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
    return clean;
  };

  const handleInput = (index: number, raw: string) => {
    const typed = raw.replace(/\D/g, "");
    if (!typed) return;
    // Autofill (e.g. iOS SMS/email codes) can deliver the whole code into one box.
    const next = typed.length > 1 ? typed : value.slice(0, index) + typed + value.slice(index + 1);
    const clean = commit(next);
    focus(typed.length > 1 ? clean.length : index + 1);
  };

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      if (digits[index]) {
        commit(value.slice(0, index) + value.slice(index + 1));
      } else if (index > 0) {
        commit(value.slice(0, index - 1) + value.slice(index));
        focus(index - 1);
      }
    } else if (event.key === "ArrowLeft") {
      focus(index - 1);
    } else if (event.key === "ArrowRight") {
      focus(index + 1);
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const clean = commit(event.clipboardData.getData("text"));
    focus(clean.length);
  };

  return (
    <div className="flex justify-between gap-2" role="group" aria-label="Verification code">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => {
            inputs.current[index] = element;
          }}
          value={digit}
          onChange={(event) => handleInput(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          onFocus={(event) => event.target.select()}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={length}
          aria-label={`Digit ${index + 1}`}
          aria-invalid={invalid || undefined}
          autoFocus={index === 0}
          className={`h-14 w-full min-w-0 rounded-xl border bg-black/25 text-center text-xl font-semibold text-white outline-none transition focus:ring-2 disabled:opacity-60 ${
            invalid
              ? "border-rose-400/50 focus:ring-rose-400/25"
              : "border-white/10 focus:border-cyan-300/50 focus:ring-cyan-300/20"
          }`}
        />
      ))}
    </div>
  );
}
