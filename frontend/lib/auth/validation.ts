// Client-side checks mirror the backend rules so people get instant feedback; the API stays authoritative.

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const OTP_LENGTH = 6;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validateEmail(value: string): string | undefined {
  if (!value.trim()) return "Email is required.";
  if (!EMAIL_PATTERN.test(value.trim())) return "Enter a valid email address.";
}

export function validateFullName(value: string): string | undefined {
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 2) return "Name must be at least 2 characters.";
  if (name.length > 120) return "Name must be at most 120 characters.";
}

export function validateNewPassword(value: string): string | undefined {
  if (value.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (value.length > PASSWORD_MAX_LENGTH) return `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
  if (value.trim() !== value) return "Password must not start or end with a space.";
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return "Include at least one letter and one number.";
}

export function validateOtp(value: string): string | undefined {
  if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(value)) return `Enter the ${OTP_LENGTH}-digit code.`;
}

export type PasswordStrength = { score: 0 | 1 | 2 | 3 | 4; label: string };

export function passwordStrength(value: string): PasswordStrength {
  if (!value) return { score: 0, label: "" };
  let score = 0;
  if (value.length >= PASSWORD_MIN_LENGTH) score++;
  if (value.length >= 12) score++;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score++;
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) score++;
  const clamped = Math.min(score, 4) as PasswordStrength["score"];
  return { score: clamped, label: ["Too weak", "Weak", "Fair", "Good", "Strong"][clamped] };
}
