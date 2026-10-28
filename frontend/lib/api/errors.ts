export type FieldErrors = Record<string, string>;

type ValidationIssue = { loc?: (string | number)[]; msg?: string };

/** Error raised for any non-2xx API response. `code` mirrors the backend's machine-readable error code. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors: FieldErrors;

  constructor(status: number, code: string, message: string, fieldErrors: FieldErrors = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }

  static async fromResponse(response: Response): Promise<ApiError> {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // Non-JSON error bodies (proxies, gateways) fall through to a generic message.
    }
    const detail = (body as { detail?: unknown } | null)?.detail;
    const code = (body as { code?: unknown } | null)?.code;

    if (Array.isArray(detail)) {
      const fieldErrors = parseValidationIssues(detail as ValidationIssue[]);
      const first = Object.values(fieldErrors)[0];
      return new ApiError(response.status, "validation_error", first ?? "Please check the highlighted fields.", fieldErrors);
    }
    const message = typeof detail === "string" ? detail : defaultMessage(response.status);
    return new ApiError(response.status, typeof code === "string" ? code : `http_${response.status}`, message);
  }
}

function parseValidationIssues(issues: ValidationIssue[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const field = issue.loc?.filter((part) => part !== "body").join(".") || "form";
    if (!errors[field] && issue.msg) errors[field] = issue.msg.replace(/^Value error, /, "");
  }
  return errors;
}

function defaultMessage(status: number): string {
  if (status === 429) return "Too many attempts. Please wait a moment and try again.";
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return "Request failed. Please try again.";
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof TypeError) return "Unable to reach the server. Check your connection and try again.";
  return "Something went wrong. Please try again.";
}
