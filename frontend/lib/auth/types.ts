export type Role = "CUSTOMER" | "STAFF" | "ADMIN";
export type UserStatus = "active" | "inactive" | "suspended" | "pending_verification";
export type OtpPurpose = "email_verification" | "password_reset";

export type User = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  status: UserStatus;
  email_verified: boolean;
  language: string;
  must_change_password: boolean;
  created_at: string | null;
  last_login_at: string | null;
};

export type AuthResponse = {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
};

export type MessageResponse = { message: string };

export type RegisterResponse = {
  message: string;
  email: string;
  verification_required: boolean;
};

export type PasswordResetTokenResponse = { reset_token: string; expires_in: number };

export type ChangePasswordResponse = { message: string; user: User };

export type Session = {
  id: string;
  user_agent: string | null;
  ip_address: string | null;
  created_at: string;
  last_used_at: string;
  expires_at: string;
  current: boolean;
};

export type UserList = { items: User[]; page: number; page_size: number; total: number };

export type StaffCreateResponse = { user: User; temporary_password: string | null };
