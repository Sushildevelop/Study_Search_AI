import { apiRequest } from "@/lib/api/client";
import type {
  AuthResponse,
  ChangePasswordResponse,
  MessageResponse,
  OtpPurpose,
  PasswordResetTokenResponse,
  RegisterResponse,
  Role,
  Session,
  StaffCreateResponse,
  User,
  UserList,
  UserStatus,
} from "./types";

const publicCall = { auth: false } as const;

export const authApi = {
  register: (body: { email: string; password: string; full_name: string }) =>
    apiRequest<RegisterResponse>("/auth/register", { ...publicCall, body }),
  verifyEmail: (body: { email: string; code: string }) =>
    apiRequest<AuthResponse>("/auth/email/verify", { ...publicCall, body }),
  sendCode: (body: { email: string; purpose: OtpPurpose }) =>
    apiRequest<MessageResponse>("/auth/otp/send", { ...publicCall, body }),
  login: (body: { email: string; password: string }) =>
    apiRequest<AuthResponse>("/auth/login", { ...publicCall, body }),
  refresh: () => apiRequest<AuthResponse>("/auth/refresh", { ...publicCall, method: "POST" }),
  logout: () => apiRequest<void>("/auth/logout", { ...publicCall, method: "POST" }),
  logoutAll: () => apiRequest<void>("/auth/logout-all", { method: "POST" }),
  me: () => apiRequest<User>("/auth/me"),
  forgotPassword: (body: { email: string }) =>
    apiRequest<MessageResponse>("/auth/password/forgot", { ...publicCall, body }),
  verifyResetCode: (body: { email: string; code: string }) =>
    apiRequest<PasswordResetTokenResponse>("/auth/password/verify-code", { ...publicCall, body }),
  resetPassword: (body: { reset_token: string; new_password: string }) =>
    apiRequest<MessageResponse>("/auth/password/reset", { ...publicCall, body }),
  changePassword: (body: { current_password: string; new_password: string }) =>
    apiRequest<ChangePasswordResponse>("/auth/password/change", { body }),
  sessions: () => apiRequest<Session[]>("/auth/sessions"),
  revokeSession: (id: string) => apiRequest<void>(`/auth/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }),
  updateProfile: (body: { full_name?: string; language?: string }) =>
    apiRequest<User>("/users/me", { method: "PATCH", body }),
};

export type UserFilters = { page: number; page_size: number; role?: Role; status?: UserStatus; q?: string };

export const adminApi = {
  listUsers: (filters: UserFilters) => apiRequest<UserList>("/admin/users", { query: filters }),
  createStaff: (body: { email: string; full_name: string; role: "STAFF" | "ADMIN"; password?: string }) =>
    apiRequest<StaffCreateResponse>("/admin/staff", { body }),
  updateUser: (id: string, body: { role?: Role; status?: UserStatus; full_name?: string }) =>
    apiRequest<User>(`/admin/users/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  revokeUserSessions: (id: string) =>
    apiRequest<void>(`/admin/users/${encodeURIComponent(id)}/sessions/revoke`, { method: "POST" }),
};
