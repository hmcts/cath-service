import { type AccountManagementOutcome, RETRY_POLICY, sendAccountManagementRequest } from "./account-management-request.js";

// Each write is one short request inside a background run. A 15 second attempt keeps a SIGTERM stop close to the
// 25 second grace period.
const WRITE_LIMITS = { timeoutMs: 15_000, maxAttempts: 3 } as const;
const REQUESTER_HEADER = "x-requester-id";
const LOG_LABEL = "PIP migration write";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// POST /account/add/pi with one user (controllers/account/AccountController.java createUsers). PIP generates the ID
// and sets every date to now, so neither is sent (service/account/AccountService.java addUsers). It always answers 201,
// with the user in CREATED_ACCOUNTS or ERRORED_ACCOUNTS. A PI_AAD verified user needs an x-requester-id whose OG CaTH
// role is SYSTEM_ADMIN or CTSC (service/authorisation/AccountAuthorisationService.java userCanCreateAccount,
// hmcts/pip-account-management#653); other provenances need none.
//
// Never retried after an outcome CaTH cannot see: PIP's duplicate check (ProvenanceUserIdValidator) is a read then an
// insert with no unique constraint, so a resend could create a second account. Such an outcome is unavailable, and
// the run stops; its next run's read shows what happened.
export async function createPiUser(user: PiUserCreate, options: { requesterId?: string }): Promise<CreatePiUserResult> {
  const outcome = await sendAccountManagementRequest({
    method: "POST",
    path: "/account/add/pi",
    pathTemplate: "/account/add/pi",
    body: [user],
    headers: options.requesterId ? { [REQUESTER_HEADER]: options.requesterId } : undefined,
    logLabel: LOG_LABEL,
    retryPolicy: RETRY_POLICY.CREATE,
    ...WRITE_LIMITS
  });

  if (outcome.kind !== "response") return outcome;
  // The requester is looked up with findByUserId(...).orElseThrow(NotFoundException) before the create
  if (outcome.status === 404 && options.requesterId) return { kind: "requester-not-found" };
  if (outcome.status !== 201) return { kind: "unexpected-response", status: outcome.status };

  const created = readCreated(outcome.json);
  if (!created) {
    console.error(`${LOG_LABEL} request failed: host=${outcome.url.hostname} method=POST path=/account/add/pi reason=invalid-body`);
    return { kind: "unexpected-response", status: outcome.status };
  }
  return created;
}

// PUT /account/provenance/{userProvenance}/{provenanceUserId} (AccountService updateAccount). It sets each date as sent,
// whether earlier or later, so the caller decides. Only lastSignedInDate and lastVerifiedDate are accepted, and only
// the dates given are sent; each goes through Instant.parse (service/helpers/DateTimeHelper.java), in whole UTC seconds.
export async function updatePiUserDates(userProvenance: string, provenanceUserId: string, dates: PiUserDates): Promise<AccountWriteResult> {
  const outcome = await sendAccountManagementRequest({
    method: "PUT",
    path: `/account/provenance/${encodeURIComponent(userProvenance)}/${encodeURIComponent(provenanceUserId)}`,
    pathTemplate: "/account/provenance/{userProvenance}/{provenanceUserId}",
    body: {
      ...(dates.lastSignedInDate && { lastSignedInDate: toPipDateTime(dates.lastSignedInDate) }),
      ...(dates.lastVerifiedDate && { lastVerifiedDate: toPipDateTime(dates.lastVerifiedDate) })
    },
    logLabel: LOG_LABEL,
    ...WRITE_LIMITS
  });
  return toWriteResult(outcome, 200);
}

// POST /subscription (controllers/subscription/SubscriptionController.java createSubscription). The requester is the
// subscription's own user, who must be verified (SubscriptionAuthorisationService userCanAddSubscriptions). PIP
// replaces a subscription of the same user with the same search type and value (SubscriptionService
// duplicateSubscriptionHandler), so a resend is safe.
export async function createPipSubscription(subscription: PipSubscriptionCreate): Promise<AccountWriteResult> {
  const outcome = await sendAccountManagementRequest({
    method: "POST",
    path: "/subscription",
    pathTemplate: "/subscription",
    body: subscription,
    headers: { [REQUESTER_HEADER]: subscription.userId },
    logLabel: LOG_LABEL,
    ...WRITE_LIMITS
  });
  return toWriteResult(outcome, 201);
}

// PUT /subscription/configure-list-types/{userId} (SubscriptionListTypeController). It replaces the user's whole set,
// creating the row when there is none (SubscriptionListTypeService configureListTypesForSubscription), so the caller
// sends the union of what OG CaTH has and what is added. The requester must be the same verified user
// (SubscriptionAuthorisationService userCanUpdateSubscriptions), and the service reads the body's userId.
export async function configurePipListTypes(userId: string, listTypes: PipListTypes): Promise<AccountWriteResult> {
  const outcome = await sendAccountManagementRequest({
    method: "PUT",
    path: `/subscription/configure-list-types/${encodeURIComponent(userId)}`,
    pathTemplate: "/subscription/configure-list-types/{userId}",
    body: { userId, listType: listTypes.listType, listLanguage: listTypes.listLanguage },
    headers: { [REQUESTER_HEADER]: userId },
    logLabel: LOG_LABEL,
    ...WRITE_LIMITS
  });
  return toWriteResult(outcome, 200);
}

// Only ERRORED_ACCOUNTS' errorMessages are kept: they are fixed texts (the validators' messages), whereas the rest of
// the entry echoes the user's email and names
function readCreated(body: unknown): { kind: "created"; userId: string } | { kind: "rejected"; errorMessages: string[] } | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const { CREATED_ACCOUNTS: created, ERRORED_ACCOUNTS: errored } = body as Record<string, unknown>;

  if (Array.isArray(errored) && errored.length > 0) {
    const messages = errored.flatMap((entry) =>
      typeof entry === "object" && entry !== null && Array.isArray((entry as Record<string, unknown>).errorMessages)
        ? ((entry as Record<string, unknown>).errorMessages as unknown[])
        : []
    );
    return { kind: "rejected", errorMessages: messages.filter((message): message is string => typeof message === "string") };
  }

  if (Array.isArray(created) && created.length === 1 && typeof created[0] === "string" && UUID.test(created[0])) {
    return { kind: "created", userId: created[0] };
  }
  return undefined;
}

function toWriteResult(outcome: AccountManagementOutcome, successStatus: number): AccountWriteResult {
  if (outcome.kind !== "response") return outcome;
  if (outcome.status === successStatus) return { kind: "written" };
  // The OG CaTH user is gone, for example removed by an inactivity job since the run's read
  if (outcome.status === 404) return { kind: "not-found" };
  return { kind: "unexpected-response", status: outcome.status };
}

function toPipDateTime(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

// model/account/PiUser.java, less the fields PIP generates or overwrites on create
export interface PiUserCreate {
  userProvenance: string;
  provenanceUserId: string;
  email: string;
  roles: string;
  forenames?: string;
  surname?: string;
}

// model/subscription/Subscription.java, less the ID and dates PIP sets
export interface PipSubscriptionCreate {
  channel: "EMAIL";
  searchType: string;
  searchValue: string;
  // The OG CaTH user, who is also the requester
  userId: string;
  caseNumber?: string;
  caseName?: string;
  locationName?: string;
}

export interface PipListTypes {
  listType: string[];
  listLanguage: string[];
}

export interface PiUserDates {
  lastSignedInDate?: Date;
  lastVerifiedDate?: Date;
}

type WriteFailure =
  | { kind: "not-configured" }
  | { kind: "unauthorised"; status: number }
  // 400 (a body CaTH should never send), or any other status
  | { kind: "unexpected-response"; status: number }
  | { kind: "unavailable"; reason: "token-failure" | "timeout" | "network-error" | "server-error" };

export type CreatePiUserResult =
  | { kind: "created"; userId: string }
  // errorMessages are PIP's fixed texts, never the user's email or names
  | { kind: "rejected"; errorMessages: string[] }
  | { kind: "requester-not-found" }
  | WriteFailure;

export type AccountWriteResult = { kind: "written" } | { kind: "not-found" } | WriteFailure;
