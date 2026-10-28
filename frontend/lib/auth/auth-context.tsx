"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { configureSession, setAccessToken } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { authApi } from "./api";
import type { AuthResponse, User } from "./types";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  login: (email: string, password: string) => Promise<User>;
  verifyEmail: (email: string, code: string) => Promise<User>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  /** Replace the cached user after a profile or password change. */
  setUser: (user: User) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const CHANNEL_NAME = "studysearch-auth";
const REFRESH_CONFLICT_RETRY_MS = 600;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const refreshInFlight = useRef<Promise<string | null> | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUserState(null);
    setStatus("unauthenticated");
  }, []);

  const applyAuth = useCallback((auth: AuthResponse) => {
    setAccessToken(auth.access_token);
    setUserState(auth.user);
    setStatus("authenticated");
    return auth.user;
  }, []);

  // Single-flight: concurrent 401s (or React StrictMode double effects) share one refresh request,
  // because each refresh token can be used exactly once.
  const refresh = useCallback((): Promise<string | null> => {
    if (!refreshInFlight.current) {
      refreshInFlight.current = refreshWithRetry()
        .then((auth) => {
          applyAuth(auth);
          return auth.access_token;
        })
        .catch(() => {
          clearSession();
          return null;
        })
        .finally(() => {
          refreshInFlight.current = null;
        });
    }
    return refreshInFlight.current;
  }, [applyAuth, clearSession]);

  useEffect(() => {
    configureSession({ refresh, onUnauthenticated: clearSession });
    void refresh();
  }, [refresh, clearSession]);

  // Keep tabs in sync: signing out in one tab signs out the others.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel(CHANNEL_NAME);
    bc.onmessage = (event: MessageEvent<{ type: string }>) => {
      if (event.data?.type === "logout") clearSession();
      if (event.data?.type === "login") void refresh();
    };
    channel.current = bc;
    return () => bc.close();
  }, [clearSession, refresh]);

  const broadcast = (type: "login" | "logout") => channel.current?.postMessage({ type });

  const login = useCallback(
    async (email: string, password: string) => {
      const loggedIn = applyAuth(await authApi.login({ email, password }));
      broadcast("login");
      return loggedIn;
    },
    [applyAuth],
  );

  const verifyEmail = useCallback(
    async (email: string, code: string) => {
      const verified = applyAuth(await authApi.verifyEmail({ email, code }));
      broadcast("login");
      return verified;
    },
    [applyAuth],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      clearSession();
      broadcast("logout");
    }
  }, [clearSession]);

  const logoutAll = useCallback(async () => {
    try {
      await authApi.logoutAll();
    } finally {
      clearSession();
      broadcast("logout");
    }
  }, [clearSession]);

  const setUser = useCallback((next: User) => setUserState(next), []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, login, verifyEmail, logout, logoutAll, setUser }),
    [status, user, login, verifyEmail, logout, logoutAll, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

async function refreshWithRetry(): Promise<AuthResponse> {
  try {
    return await authApi.refresh();
  } catch (error) {
    // Another tab rotated the shared cookie a moment ago; the browser now holds the new one.
    if (error instanceof ApiError && error.code === "refresh_conflict") {
      await new Promise((resolve) => setTimeout(resolve, REFRESH_CONFLICT_RETRY_MS));
      return authApi.refresh();
    }
    throw error;
  }
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
}
