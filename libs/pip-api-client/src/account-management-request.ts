import { readClientCredentials, toClientCredentialsScope } from "./client-credentials.js";
import { getCachedAccessToken } from "./token-cache.js";
import { stripTrailingSlashes } from "./trailing-slashes.js";

const BACKOFF_BASE_MS = 1_000;
const MAX_RETRY_AFTER_MS = 30_000;

export const RETRY_POLICY = {
  // Safe to send again: reads, PUTs that set a value, and PIP's POST /subscription, which replaces a same-key match
  REPEATABLE: "repeatable",
  // POST /account/add/pi: PIP's duplicate check is a read then an insert with no unique constraint, so a resend after
  // an outcome CaTH cannot see (a timeout, a network error, a 5xx) could create a second account. Only a 429, which
  // PIP refused before doing anything, is retried.
  CREATE: "create"
} as const;

export function isAccountManagementConfigured(): boolean {
  return readBaseUrl() !== undefined && readScope() !== undefined && readClientCredentials() !== undefined;
}

// One request to pip-account-management with the cached client-credentials token. A repeatable request is retried on
// 429, 5xx, timeouts and network errors; a create only on 429 (RETRY_POLICY). A 2xx or a 4xx other than 401, 403 and
// 429 is returned as a response; a 4xx body is never read, because PIP can echo the request (and its PII) in it.
export async function sendAccountManagementRequest(request: AccountManagementRequest): Promise<AccountManagementOutcome> {
  const baseUrl = readBaseUrl();
  const scope = readScope();
  const credentials = readClientCredentials();
  if (!baseUrl || !scope || !credentials) {
    return { kind: "not-configured" };
  }

  const url = buildUrl(baseUrl, request);
  for (let attempt = 1; ; attempt++) {
    const token = await getCachedAccessToken({ ...credentials, scope: toClientCredentialsScope(scope) });
    if (token.kind !== "token") {
      const tokenFailure = token.kind === "http-status" ? `http-status-${token.status}` : token.kind;
      log(request, url, `token-${tokenFailure}`);
      return { kind: "unavailable", reason: "token-failure" };
    }

    const outcome = await send(request, url, token.accessToken);
    if (outcome.kind !== "retry") {
      return outcome;
    }
    const isRetryable = request.retryPolicy !== RETRY_POLICY.CREATE || outcome.isRateLimited;
    if (!isRetryable || attempt >= request.maxAttempts) {
      return { kind: "unavailable", reason: outcome.reason };
    }
    await wait(Math.max(BACKOFF_BASE_MS, outcome.retryAfterMs ?? BACKOFF_BASE_MS * 2 ** (attempt - 1)));
  }
}

function readBaseUrl(): URL | undefined {
  const value = process.env.PIP_ACCOUNT_MANAGEMENT_URL?.trim();
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : undefined;
  } catch {
    return undefined;
  }
}

// Read directly, not through the host allowlist: that guards URLs typed into the connection check, whereas this
// URL comes from config, and the allowlist would reject http://localhost:6969 locally
function readScope(): string | undefined {
  const scope = process.env.PIP_ACCOUNT_MANAGEMENT_SCOPE?.trim();
  return scope || undefined;
}

function buildUrl(baseUrl: URL, request: AccountManagementRequest): URL {
  const url = new URL(`${stripTrailingSlashes(baseUrl.pathname)}${request.path}`, baseUrl);
  for (const [name, value] of Object.entries(request.query ?? {})) {
    if (value) url.searchParams.set(name, value);
  }
  return url;
}

async function send(request: AccountManagementRequest, url: URL, accessToken: string): Promise<AccountManagementOutcome | RetryOutcome> {
  const hasBody = request.body !== undefined;
  let response: Response;
  try {
    response = await fetch(url, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
        ...request.headers
      },
      ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
      redirect: "manual",
      signal: AbortSignal.timeout(request.timeoutMs)
    });
  } catch (error) {
    const reason = isTimeout(error) ? "timeout" : "network-error";
    log(request, url, reason);
    return { kind: "retry", reason, isRateLimited: false };
  }

  if (response.status === 429 || response.status >= 500) {
    await discard(response);
    log(request, url, `http-status-${response.status}`);
    return { kind: "retry", reason: "server-error", isRateLimited: response.status === 429, retryAfterMs: readRetryAfter(response) };
  }

  if (response.status === 401 || response.status === 403) {
    await discard(response);
    log(request, url, `http-status-${response.status}`);
    return { kind: "unauthorised", status: response.status };
  }

  if (!response.ok) {
    await discard(response);
    log(request, url, `http-status-${response.status}`);
    return { kind: "response", status: response.status, url };
  }

  let text: string;
  try {
    text = await response.text();
  } catch (error) {
    const reason = isTimeout(error) ? "timeout" : "invalid-body";
    log(request, url, reason);
    return reason === "timeout" ? { kind: "retry", reason, isRateLimited: false } : { kind: "response", status: response.status, url };
  }

  return { kind: "response", status: response.status, url, json: parseJson(text) };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function readRetryAfter(response: Response): number | undefined {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS) : undefined;
}

async function discard(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// The path template has no IDs, and the query (which can carry dates an admin chose), headers and bodies are never logged
function log(request: AccountManagementRequest, url: URL, reason: string): void {
  console.error(`${request.logLabel} request failed: host=${url.hostname} method=${request.method} path=${request.pathTemplate} reason=${reason}`);
}

export interface AccountManagementRequest {
  method: "GET" | "POST" | "PUT";
  // Already encoded
  path: string;
  // Logged instead of the path, so no ID in a path is ever logged
  pathTemplate: string;
  query?: Record<string, string | undefined>;
  body?: unknown;
  // For example x-requester-id. Never logged.
  headers?: Record<string, string>;
  timeoutMs: number;
  maxAttempts: number;
  // REPEATABLE when left out
  retryPolicy?: (typeof RETRY_POLICY)[keyof typeof RETRY_POLICY];
  logLabel: string;
}

export type AccountManagementOutcome =
  // json is undefined for a 4xx, an empty body or one that is not JSON
  | { kind: "response"; status: number; url: URL; json?: unknown }
  | { kind: "unauthorised"; status: number }
  | { kind: "unavailable"; reason: UnavailableReason }
  | { kind: "not-configured" };

export type UnavailableReason = "token-failure" | "timeout" | "network-error" | "server-error";

type RetryOutcome = { kind: "retry"; reason: "timeout" | "network-error" | "server-error"; isRateLimited: boolean; retryAfterMs?: number };
