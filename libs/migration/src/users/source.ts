import type { MigrationSubscription, MigrationSubscriptionListType, UserWithSubscriptions } from "@hmcts/pip-api-client";

// The contract of GET /migration-support/account on pip-account-management: every user, with their
// subscriptions and list type preferences embedded, optionally filtered by last signed in date
export interface UserSource {
  // interactive: called inside a web request, so it must fail fast rather than retry
  fetchUsers(filter: UserSourceFilter, mode?: FetchMode): Promise<SourceUser[]>;
}

export class SourceUnavailableError extends Error {
  constructor(readonly reason: SourceUnavailableReason) {
    super(`OG CaTH user source unavailable: ${reason}`);
    this.name = "SourceUnavailableError";
  }
}

export interface UserSourceFilter {
  lastSignedInFrom?: string;
  lastSignedInTo?: string;
}

export type SourceUser = UserWithSubscriptions;
export type SourceSubscription = MigrationSubscription;
export type SourceSubscriptionListType = MigrationSubscriptionListType;

export type SourceUnavailableReason = "unreachable" | "not-authorised" | "unexpected-response" | "not-configured";

export type FetchMode = "background" | "interactive";
