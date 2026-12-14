import type { PipListTypes, PipSubscriptionCreate, PiUserCreate, PiUserDates, UserWithSubscriptions } from "@hmcts/pip-api-client";

// Where a reverse migration reads and writes OG CaTH: PIP's existing pip-account-management endpoints (http-target.ts),
// or an in-memory fake with the same rules (fixture-target.ts) for unit tests, local dev and E2E. Every method throws
// PipUnavailableError when the run cannot go on; an outcome that concerns only one user is returned.
export interface OgCathTarget {
  // Every OG CaTH user with their subscriptions and list types (GET /migration-support/account)
  readAll(): Promise<OgUser[]>;
  // POST /account/add/pi with one user. requesterId is the running admin's OG CaTH user ID, for PI_AAD users only.
  // Never retried after an uncertain outcome.
  createUser(user: OgUserCreate, requesterId: string | undefined): Promise<OgCreateResult>;
  // PUT /account/provenance/{userProvenance}/{provenanceUserId} with lastSignedInDate and/or lastVerifiedDate
  updateDates(userProvenance: string, provenanceUserId: string, dates: OgUserDates): Promise<OgWriteResult>;
  // POST /subscription, with the subscription's own user as the requester
  createSubscription(subscription: OgSubscriptionCreate): Promise<OgWriteResult>;
  // PUT /subscription/configure-list-types/{userId}: replaces the whole set
  configureListTypes(userId: string, listTypes: OgListTypes): Promise<OgWriteResult>;
}

export type OgUser = UserWithSubscriptions;
export type OgUserCreate = PiUserCreate;
export type OgSubscriptionCreate = PipSubscriptionCreate;
export type OgListTypes = PipListTypes;
export type OgUserDates = PiUserDates;

export type OgCreateResult =
  | { kind: "created"; userId: string }
  // PIP's fixed-text messages, never the user's email or names
  | { kind: "rejected"; errorMessages: string[] }
  // The requester is not an OG CaTH user (a 404 before the create)
  | { kind: "requester-not-found" };

// not-found: the OG CaTH user is gone, for example removed by an inactivity job since the run's read
export type OgWriteResult = { kind: "written" } | { kind: "not-found" };
