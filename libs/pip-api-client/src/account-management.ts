import { isAccountManagementConfigured, sendAccountManagementRequest } from "./account-management-request.js";

const MIGRATION_USERS_PATH = "/migration-support/account";
const FETCH_LIMITS = {
  // A background run: the response is every OG CaTH user in one unpaged array, so allow far longer than the
  // connection check's 30 seconds, and retry
  background: { timeoutMs: 120_000, maxAttempts: 3 },
  // Inside a web request: one short attempt, so the page can show "could not be reached" before the gateway times out
  interactive: { timeoutMs: 20_000, maxAttempts: 1 }
} as const;
const LOG_LABEL = "PIP migration users";

export function isMigrationUsersSourceConfigured(): boolean {
  return isAccountManagementConfigured();
}

export async function getMigrationUsers(filter: MigrationUsersFilter, mode: MigrationUsersFetchMode = "background"): Promise<MigrationUsersResult> {
  const outcome = await sendAccountManagementRequest({
    method: "GET",
    path: MIGRATION_USERS_PATH,
    pathTemplate: MIGRATION_USERS_PATH,
    query: { lastSignedInDateFrom: filter.lastSignedInDateFrom, lastSignedInDateTo: filter.lastSignedInDateTo },
    logLabel: LOG_LABEL,
    ...FETCH_LIMITS[mode]
  });

  switch (outcome.kind) {
    case "not-configured":
    case "unauthorised":
    case "unavailable":
      return outcome;
    case "response":
      return toUsersResult(outcome.status, outcome.url, outcome.json);
  }
}

function toUsersResult(status: number, url: URL, body: unknown): MigrationUsersResult {
  if (status < 200 || status >= 300) {
    return { kind: "unexpected-response", status };
  }
  if (!Array.isArray(body) || !body.every(isUserWithSubscriptions)) {
    console.error(`${LOG_LABEL} request failed: host=${url.hostname} method=GET path=${MIGRATION_USERS_PATH} reason=invalid-body`);
    return { kind: "unexpected-response", status };
  }

  const subscriptionCount = body.reduce((total, user) => total + (user.subscriptions?.length ?? 0), 0);
  console.info(`PIP migration users fetched: host=${url.hostname} status=${status} users=${body.length} subscriptions=${subscriptionCount}`);
  return { kind: "users", users: body };
}

function isUserWithSubscriptions(value: unknown): value is UserWithSubscriptions {
  if (typeof value !== "object" || value === null) return false;
  const user = value as Record<string, unknown>;
  return typeof user.provenanceUserId === "string" && (user.subscriptions === undefined || user.subscriptions === null || Array.isArray(user.subscriptions));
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
