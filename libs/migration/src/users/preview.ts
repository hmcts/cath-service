import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import { toSourceFilter, type UserMigrationOptions } from "./options-validation.js";
import type { SourceSubscription, SourceUser } from "./source.js";
import { createUserSource } from "./source-factory.js";
import { countSource, findSourceUser, type SourceCounts } from "./source-selection.js";

// The contract has no count endpoint, so the confirmation page fetches the selection to count it
export async function previewUserMigration(options: UserMigrationOptions): Promise<PreviewResult> {
  const source = createUserSource();
  if (!source) return { kind: "not-configured" };

  let users: SourceUser[];
  try {
    users = await source.fetchUsers(toSourceFilter(options), "interactive");
  } catch (error) {
    if (error instanceof PipUnavailableError) return { kind: "unavailable" };
    throw error;
  }

  if (options.scope !== "INDIVIDUAL") {
    return { kind: "ready", counts: countSource(users) };
  }

  const match = findSourceUser(users, options.query);
  if (match.kind !== "found") return { kind: match.kind };
  return { kind: "ready", counts: countSource([match.user]), user: toPreviewUser(match.user) };
}

function toPreviewUser(user: SourceUser): PreviewUser {
  return {
    userId: user.userId ?? "",
    email: user.email ?? "",
    name: [user.forenames, user.surname].filter(Boolean).join(" "),
    role: user.roles ?? "",
    provenance: user.userProvenance ?? "",
    lastSignedInDate: user.lastSignedInDate,
    subscriptions: (user.subscriptions ?? []).map(toPreviewSubscription)
  };
}

function toPreviewSubscription(subscription: SourceSubscription): PreviewSubscription {
  return {
    channel: subscription.channel,
    searchType: subscription.searchType,
    searchValue: subscription.searchValue,
    description: subscription.caseName ?? subscription.locationName ?? subscription.caseNumber ?? ""
  };
}

export interface PreviewUser {
  userId: string;
  email: string;
  name: string;
  role: string;
  provenance: string;
  lastSignedInDate?: string;
  subscriptions: PreviewSubscription[];
}

export interface PreviewSubscription {
  channel: string;
  searchType: string;
  searchValue: string;
  description: string;
}

export type PreviewResult =
  | { kind: "ready"; counts: SourceCounts; user?: PreviewUser }
  | { kind: "not-found" }
  | { kind: "ambiguous" }
  | { kind: "unavailable" }
  | { kind: "not-configured" };
