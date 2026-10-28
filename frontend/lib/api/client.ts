import { ApiError } from "./errors";

const API_ORIGIN = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/+$/, "");
export const API_BASE_URL = `${API_ORIGIN}/api/v1`;

type Json = Record<string, unknown> | unknown[];

export type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: Json;
  query?: Record<string, string | number | undefined | null>;
  /** Attach the access token and transparently refresh it once on expiry. Defaults to true. */
  auth?: boolean;
  signal?: AbortSignal;
};

type SessionHandlers = {
  refresh: () => Promise<string | null>;
  onUnauthenticated: () => void;
};

// The access token lives only in memory; the long-lived refresh token is an HttpOnly cookie.
let accessToken: string | null = null;
let sessionHandlers: SessionHandlers | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function configureSession(handlers: SessionHandlers): void {
  sessionHandlers = handlers;
}

const RETRYABLE_AUTH_CODES = new Set(["token_expired", "session_expired", "token_invalid"]);

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { auth = true } = options;
  let response = await send(path, options, auth ? accessToken : null);

  if (response.status === 401 && auth && sessionHandlers) {
    const error = await ApiError.fromResponse(response.clone());
    if (RETRYABLE_AUTH_CODES.has(error.code)) {
      const token = await sessionHandlers.refresh();
      if (!token) {
        sessionHandlers.onUnauthenticated();
        throw error;
      }
      response = await send(path, options, token);
    }
  }

  if (!response.ok) throw await ApiError.fromResponse(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function send(path: string, options: RequestOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(buildUrl(path, options.query), {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: "include",
    cache: "no-store",
    signal: options.signal,
  });
}

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const url = `${API_BASE_URL}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${url}?${search}` : url;
}
