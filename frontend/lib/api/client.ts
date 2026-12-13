import { ApiError } from "./errors";

const API_ORIGIN = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/+$/, "");
export const API_BASE_URL = `${API_ORIGIN}/api/v1`;

type Json = Record<string, unknown> | unknown[];

export type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** JSON-encoded, or sent as-is for file uploads (the browser sets the multipart boundary). */
  body?: Json | FormData;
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

/** Send, and on an expired access token refresh it once and resend. */
async function sendWithRefresh(path: string, options: RequestOptions, accept: string): Promise<Response> {
  const { auth = true } = options;
  let response = await send(path, options, auth ? accessToken : null, accept);

  if (response.status === 401 && auth && sessionHandlers) {
    const error = await ApiError.fromResponse(response.clone());
    if (RETRYABLE_AUTH_CODES.has(error.code)) {
      const token = await sessionHandlers.refresh();
      if (!token) {
        sessionHandlers.onUnauthenticated();
        throw error;
      }
      response = await send(path, options, token, accept);
    }
  }
  return response;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await sendWithRefresh(path, options, "application/json");
  if (!response.ok) throw await ApiError.fromResponse(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export type StreamEvent = { event: string; data: unknown };

/**
 * POST and read a Server-Sent Events response, calling `onEvent` for each event as it arrives.
 * Resolves when the server closes the stream; rejects with the AbortError when `signal` aborts.
 */
export async function apiStream(path: string, options: RequestOptions, onEvent: (event: StreamEvent) => void): Promise<void> {
  const response = await sendWithRefresh(path, { ...options, method: "POST" }, "text/event-stream");
  if (!response.ok) throw await ApiError.fromResponse(response);
  if (!response.body) throw new ApiError(500, "stream_unavailable", "Streaming is not supported by this browser.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const dispatch = (block: string) => {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    if (data.length === 0) return;
    try {
      onEvent({ event, data: JSON.parse(data.join("\n")) });
    } catch {
      // A malformed event is skipped rather than failing the whole answer.
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let boundary = buffer.search(/\r?\n\r?\n/);
    while (boundary !== -1) {
      dispatch(buffer.slice(0, boundary));
      buffer = buffer.slice(buffer.slice(boundary).match(/^\r?\n\r?\n/)![0].length + boundary);
      boundary = buffer.search(/\r?\n\r?\n/);
    }
  }
  if (buffer.trim()) dispatch(buffer);
}

function send(path: string, options: RequestOptions, token: string | null, accept = "application/json"): Promise<Response> {
  const headers: Record<string, string> = { Accept: accept };
  const multipart = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body !== undefined && !multipart) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(buildUrl(path, options.query), {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers,
    body: options.body === undefined ? undefined : multipart ? (options.body as FormData) : JSON.stringify(options.body),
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
