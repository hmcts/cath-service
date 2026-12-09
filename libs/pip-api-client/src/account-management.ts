import { readClientCredentials, toClientCredentialsScope } from "./client-credentials.js";
import { getCachedAccessToken } from "./token-cache.js";
import { stripTrailingSlashes } from "./trailing-slashes.js";

const MIGRATION_USERS_PATH = "/migration-support/account";
const FETCH_LIMITS = {
  // A background run: the response is every OG CaTH user in one unpaged array, so allow far longer than the
  // connection check's 30 seconds, and retry
  background: { timeoutMs: 120_000, maxAttempts: 3 },
  // Inside a web request: one short attempt, so the page can show "could not be reached" before the gateway times out
  interactive: { timeoutMs: 20_000, maxAttempts: 1 }
} as const;
const BACKOFF_BASE_MS = 1_000;
const MAX_RETRY_AFTER_MS = 30_000;

export function isMigrationUsersSourceConfigured(): boolean {
  return readBaseUrl() !== undefined && readScope() !== undefined && readClientCredentials() !== undefined;
}

export async function getMigrationUsers(filter: MigrationUsersFilter, mode: MigrationUsersFetchMode = "background"): Promise<MigrationUsersResult> {
  const baseUrl = readBaseUrl();
  const scope = readScope();
  const credentials = readClientCredentials();
  if (!baseUrl || !scope || !credentials) {
    return { kind: "not-configured" };
  }

  const url = buildUrl(baseUrl, filter);
  const limits = FETCH_LIMITS[mode];
  for (let attempt = 1; ; attempt++) {
    const token = await getCachedAccessToken({ ...credentials, scope: toClientCredentialsScope(scope) });
    if (token.kind !== "token") {
      log(url, `token-${token.kind === "http-status" ? `http-status-${token.status}` : token.kind}`);
      return { kind: "unavailable", reason: "token-failure" };
    }

    const outcome = await requestUsers(url, token.accessToken, limits.timeoutMs);
    if (outcome.kind !== "retry") {
      return outcome;
    }
    if (attempt >= limits.maxAttempts) {
      return { kind: "unavailable", reason: outcome.reason };
    }
    await wait(outcome.retryAfterMs ?? BACKOFF_BASE_MS * 2 ** (attempt - 1));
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
  return scope ? scope : undefined;
}

function buildUrl(baseUrl: URL, filter: MigrationUsersFilter): URL {
  const url = new URL(`${stripTrailingSlashes(baseUrl.pathname)}${MIGRATION_USERS_PATH}`, baseUrl);
  if (filter.lastSignedInDateFrom) url.searchParams.set("lastSignedInDateFrom", filter.lastSignedInDateFrom);
  if (filter.lastSignedInDateTo) url.searchParams.set("lastSignedInDateTo", filter.lastSignedInDateTo);
  return url;
}

async function requestUsers(url: URL, accessToken: string, timeoutMs: number): Promise<MigrationUsersResult | RetryOutcome> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (error) {
    const reason = isTimeout(error) ? "timeout" : "network-error";
    log(url, reason);
    return { kind: "retry", reason };
  }

  if (response.status === 429 || response.status >= 500) {
    await discard(response);
    log(url, `http-status-${response.status}`);
    return { kind: "retry", reason: "server-error", retryAfterMs: readRetryAfter(response) };
  }

  if (response.status === 401 || response.status === 403) {
    await discard(response);
    log(url, `http-status-${response.status}`);
    return { kind: "unauthorised", status: response.status };
  }

  if (!response.ok) {
    await discard(response);
    log(url, `http-status-${response.status}`);
    return { kind: "unexpected-response", status: response.status };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    const reason = isTimeout(error) ? "timeout" : "invalid-body";
    log(url, reason);
    return reason === "timeout" ? { kind: "retry", reason } : { kind: "unexpected-response", status: response.status };
  }

  if (!Array.isArray(body) || !body.every(isUserWithSubscriptions)) {
    log(url, "invalid-body");
    return { kind: "unexpected-response", status: response.status };
  }

  const subscriptionCount = body.reduce((total, user) => total + (user.subscriptions?.length ?? 0), 0);
  console.info(`PIP migration users fetched: host=${url.hostname} status=${response.status} users=${body.length} subscriptions=${subscriptionCount}`);
  return { kind: "users", users: body };
}

function isUserWithSubscriptions(value: unknown): value is UserWithSubscriptions {
  if (typeof value !== "object" || value === null) return false;
  const user = value as Record<string, unknown>;
  return typeof user.provenanceUserId === "string" && (user.subscriptions === undefined || user.subscriptions === null || Array.isArray(user.subscriptions));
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

// Never logs the query, which can carry dates an admin chose, or anything from the response body
function log(url: URL, reason: string): void {
  console.error(`PIP migration users request failed: host=${url.hostname} reason=${reason}`);
}

export type MigrationUsersFetchMode = keyof typeof FETCH_LIMITS;

export interface MigrationUsersFilter {
  lastSignedInDateFrom?: string;
  lastSignedInDateTo?: string;
}

export interface UserWithSubscriptions {
  userId?: string;
  userProvenance?: string;
  provenanceUserId: string;
  email?: string;
  roles?: string;
  forenames?: string;
  surname?: string;
  // Returned although PIP hides it from its OpenAPI spec (@Schema(hidden = true) on PiUser)
  createdDate?: string;
  lastVerifiedDate?: string;
  lastSignedInDate?: string;
  subscriptions?: MigrationSubscription[] | null;
  subscriptionListType?: MigrationSubscriptionListType | null;
}

export interface MigrationSubscription {
  channel: string;
  searchType: string;
  searchValue: string;
  userId?: string;
  caseNumber?: string;
  caseName?: string;
  locationName?: string;
  createdDate?: string;
  lastUpdatedDate?: string;
}

export interface MigrationSubscriptionListType {
  userId?: string;
  listType?: string[] | null;
  listLanguage?: string[] | null;
}

export type MigrationUsersResult =
  | { kind: "users"; users: UserWithSubscriptions[] }
  | { kind: "not-configured" }
  | { kind: "unauthorised"; status: number }
  | { kind: "unexpected-response"; status: number }
  | { kind: "unavailable"; reason: "token-failure" | "timeout" | "network-error" | "server-error" };

type RetryOutcome = { kind: "retry"; reason: "timeout" | "network-error" | "server-error"; retryAfterMs?: number };
