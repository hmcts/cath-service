import { randomUUID } from "node:crypto";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import type { OgCathTarget, OgCreateResult, OgListTypes, OgSubscriptionCreate, OgUser, OgUserCreate, OgWriteResult } from "./og-cath-target.js";

// An in-memory fake OG CaTH for unit tests, local dev, local E2E and preview (one web replica each). It copies PIP's
// existing pip-account-management endpoints, each rule naming its source (paths under
// src/main/java/uk/gov/hmcts/reform/pip/account/management/, read at hmcts/pip-account-management#653), so the reverse
// migration is proven against those rules; re-check them when PIP changes.
// Every seeded provenance ID starts with this, as do the E2E users the reverse spec seeds into AI CaTH.
export const FIXTURE_PROVENANCE_ID_PREFIX = "E2E_REVERSE_";

const VERIFIED = "VERIFIED";
const SSO = "SSO";
const THIRD_PARTY = "THIRD_PARTY";
// The enums PIP deserialises into: any other value is a 400 for the whole request
const PROVENANCES = new Set(["PI_AAD", "CFT_IDAM", "CRIME_IDAM", SSO, THIRD_PARTY]);
const ADMIN_ROLES = new Set(["INTERNAL_SUPER_ADMIN_CTSC", "INTERNAL_SUPER_ADMIN_LOCAL", "INTERNAL_ADMIN_CTSC", "INTERNAL_ADMIN_LOCAL", "SYSTEM_ADMIN"]);
const THIRD_PARTY_ROLES = new Set(["GENERAL_THIRD_PARTY", "VERIFIED_THIRD_PARTY_ALL"]);
const SEARCH_TYPES = new Set(["LOCATION_ID", "LIST_TYPE", "CASE_NUMBER", "CASE_NAME"]);
// AccountAuthorisationService userCanCreateAccount: who may request a PI_AAD verified create (SYSTEM_ADMIN from #653)
const MEDIA_CREATE_REQUESTER_ROLES = new Set(["INTERNAL_SUPER_ADMIN_CTSC", "INTERNAL_ADMIN_CTSC", "SYSTEM_ADMIN"]);
// AccountService updateAccount: the only keys PUT /account/provenance accepts
const UPDATABLE_DATE_KEYS = new Set(["lastVerifiedDate", "lastSignedInDate"]);
// What Instant.parse takes (service/helpers/DateTimeHelper.java): a UTC instant, fractions optional
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;
const MAX_EMAIL_LENGTH = 254;
// Close to Apache Commons EmailValidator (ConditionalEmailValidator): a local part, an @, and a dotted domain
const WELL_FORMED_EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
// The validators' fixed messages, which add/pi returns in ERRORED_ACCOUNTS
const ERROR = {
  SYSTEM_ADMIN: "System admins must be created via the /account/add/system-admin endpoint",
  PROVENANCE_USER_ID_BLANK: "provenance user id must not be blank",
  PROVENANCE_ROLE: "Invalid provenance and role combination provided",
  PROVENANCE_USER_ID_EXISTS: "Invalid Provenance User Id provided, already exists.",
  EMAIL: "Invalid email provided. Should not be null, empty or badly formed."
} as const;

// Deterministic OG CaTH users, keyed to the AI CaTH users the reverse E2E spec seeds
const SEED: FixtureUser[] = [
  {
    userId: "e2e10000-0000-4000-8000-000000000001",
    userProvenance: "CFT_IDAM",
    provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}unchanged`,
    email: "e2e-reverse-unchanged@test.hmcts.net",
    roles: VERIFIED,
    forenames: "Una",
    surname: "Unchanged",
    createdDate: "2001-01-02T09:00:00Z",
    lastVerifiedDate: "2001-01-02T09:00:00Z",
    lastSignedInDate: "2001-01-10T10:00:00Z",
    subscriptions: [subscription("e2e10000-0000-4000-8000-0000000000a1", "LOCATION_ID", "9002", { locationName: "Test Court Beta" })],
    subscriptionListType: { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] }
  },
  {
    userId: "e2e10000-0000-4000-8000-000000000002",
    userProvenance: "CFT_IDAM",
    provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}changed`,
    email: "e2e-reverse-changed@test.hmcts.net",
    roles: VERIFIED,
    forenames: "Chris",
    surname: "OgSurname",
    createdDate: "2001-01-03T09:00:00Z",
    lastVerifiedDate: "2001-01-03T09:00:00Z",
    lastSignedInDate: "2001-01-05T09:00:00Z",
    subscriptions: [subscription("e2e10000-0000-4000-8000-0000000000a2", "LOCATION_ID", "9001", { locationName: "Test Court Alpha" })],
    subscriptionListType: { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] }
  },
  {
    userId: "e2e10000-0000-4000-8000-000000000003",
    userProvenance: "PI_AAD",
    provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}og-only`,
    email: "e2e-reverse-og-only@test.hmcts.net",
    roles: VERIFIED,
    forenames: "Olive",
    surname: "OgOnly",
    createdDate: "2000-06-01T09:00:00Z",
    lastVerifiedDate: "2000-06-01T09:00:00Z",
    lastSignedInDate: "2000-06-01T09:00:00Z",
    subscriptions: []
  },
  // Two OG CaTH rows for one sign-in, as PIP allows (add/pi's duplicate check is a read then an insert, with no unique
  // constraint on pi_user). PIP's lookup by identity is an Optional, so its PUT fails for this identity.
  ...["5", "6"].map(
    (suffix): FixtureUser => ({
      userId: `e2e10000-0000-4000-8000-00000000000${suffix}`,
      userProvenance: "CFT_IDAM",
      provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}duplicate`,
      email: "e2e-reverse-duplicate@test.hmcts.net",
      roles: VERIFIED,
      forenames: "Dee",
      surname: "Duplicate",
      createdDate: "2001-01-07T09:00:00Z",
      lastVerifiedDate: "2001-01-07T09:00:00Z",
      lastSignedInDate: "2001-01-07T09:00:00Z",
      subscriptions: []
    })
  )
];

let users: FixtureUser[] = structuredClone(SEED);

// The OgCathTarget methods, plus the endpoints in the shape PIP takes them, so the fixture's rules can be tested with
// requests the reverse migration never sends (another requester, another key, another role)
export function createFixtureOgCathTarget(): FixtureOgCathTarget {
  return {
    readAll,
    createUser: (user, requesterId) => addPiUser(user, requesterId),
    updateDates: (userProvenance, provenanceUserId, dates) =>
      updateAccount(
        userProvenance,
        provenanceUserId,
        Object.fromEntries(Object.entries(dates).flatMap(([key, date]) => (date ? [[key, date.toISOString()]] : [])))
      ),
    createSubscription: (created) => postSubscription(created, created.userId),
    configureListTypes: (userId, listTypes) => putListTypes(userId, { userId, ...listTypes }, userId),
    updateAccount,
    postSubscription,
    putListTypes
  };
}

export function resetFixtureOgCathTarget(): void {
  users = structuredClone(SEED);
}

export function inspectFixtureOgCathTarget(): FixtureUser[] {
  return structuredClone(users);
}

// The running admin's OG CaTH account: every admin signs in to OG CaTH through SSO, which creates their account there.
// E2E seeds the signed-in system admin with this, so a PI_AAD create has its requester. Kept once per identity.
export function addFixtureOgCathAdmin(admin: { provenanceUserId: string; email: string; roles?: string }): string {
  const existing = users.find((user) => user.userProvenance === SSO && user.provenanceUserId === admin.provenanceUserId);
  if (existing) return existing.userId;

  const now = toPipDateTime(new Date());
  const created: FixtureUser = {
    userId: randomUUID(),
    userProvenance: SSO,
    provenanceUserId: admin.provenanceUserId,
    email: admin.email,
    roles: admin.roles ?? "SYSTEM_ADMIN",
    createdDate: now,
    lastVerifiedDate: now,
    lastSignedInDate: now,
    subscriptions: []
  };
  users = [...users, created];
  return created.userId;
}

// The shape of GET /migration-support/account (controllers/MigrationSupportController.java)
function readAll(): Promise<OgUser[]> {
  return Promise.resolve(
    users.map(({ createdDate: _createdDate, subscriptions, subscriptionListType, ...user }) => ({
      ...user,
      subscriptions: subscriptions.map(({ id: _id, createdDate: _subscriptionCreated, ...rest }) => ({ ...rest, userId: user.userId })),
      subscriptionListType: subscriptionListType ? { userId: user.userId, ...subscriptionListType } : null
    }))
  );
}

// POST /account/add/pi with one user (AccountController createUsers). Always 201 once authorised.
async function addPiUser(user: OgUserCreate, requesterId: string | undefined): Promise<OgCreateResult> {
  if (!PROVENANCES.has(user.userProvenance) || !isKnownRole(user.roles)) throw new PipUnavailableError("unexpected-response");

  // userCanCreateAccount: a PI_AAD verified user needs a CTSC or system admin requester. With no header,
  // getUser(null) is a 404, which the http target reads as unexpected; an unknown requester is a 404 too.
  if (user.roles === VERIFIED && user.userProvenance === "PI_AAD") {
    if (!requesterId) throw new PipUnavailableError("unexpected-response");
    const requester = findById(requesterId);
    if (!requester) return { kind: "requester-not-found" };
    if (!MEDIA_CREATE_REQUESTER_ROLES.has(requester.roles)) throw new PipUnavailableError("not-authorised");
  }

  // AccountService addUsers, then the PiUser constraint validators
  const errors = user.roles === "SYSTEM_ADMIN" ? [ERROR.SYSTEM_ADMIN] : validatePiUser(user);
  if (errors.length > 0) return { kind: "rejected", errorMessages: errors };

  // PiUser.userId is @GeneratedValue and addUsers sets every date to now
  const now = toPipDateTime(new Date());
  const created: FixtureUser = {
    userId: randomUUID(),
    userProvenance: user.userProvenance,
    provenanceUserId: user.provenanceUserId,
    email: user.email,
    roles: user.roles,
    ...(user.forenames ? { forenames: user.forenames } : {}),
    ...(user.surname ? { surname: user.surname } : {}),
    createdDate: now,
    lastVerifiedDate: now,
    lastSignedInDate: now,
    subscriptions: []
  };
  users = [...users, created];
  return { kind: "created", userId: created.userId };
}

function isKnownRole(role: string): boolean {
  return role === VERIFIED || ADMIN_ROLES.has(role) || THIRD_PARTY_ROLES.has(role);
}

// @NotBlank provenanceUserId, ProvenanceValidator, ProvenanceUserIdValidator and ConditionalEmailValidator
function validatePiUser(user: OgUserCreate): string[] {
  const errors: string[] = [];
  if (!user.provenanceUserId?.trim()) errors.push(ERROR.PROVENANCE_USER_ID_BLANK);
  if (!hasValidProvenance(user)) errors.push(ERROR.PROVENANCE_ROLE);
  if (findByIdentity(user.userProvenance, user.provenanceUserId).length > 0) errors.push(ERROR.PROVENANCE_USER_ID_EXISTS);
  if (!THIRD_PARTY_ROLES.has(user.roles) && !isValidEmail(user.email)) errors.push(ERROR.EMAIL);
  return errors;
}

// ProvenanceValidator checkRoles: VERIFIED must not be SSO, third parties must be THIRD_PARTY, admins must be SSO
function hasValidProvenance(user: OgUserCreate): boolean {
  if (user.roles === VERIFIED) return user.userProvenance !== SSO;
  if (THIRD_PARTY_ROLES.has(user.roles)) return user.userProvenance === THIRD_PARTY;
  return user.userProvenance === SSO;
}

function isValidEmail(email: string | undefined): boolean {
  return !!email && email.length <= MAX_EMAIL_LENGTH && WELL_FORMED_EMAIL.test(email);
}

// PUT /account/provenance/{userProvenance}/{provenanceUserId} (AccountService updateAccount): sets each date as sent,
// earlier or later. Another key, or a value Instant.parse refuses, is a 400.
async function updateAccount(userProvenance: string, provenanceUserId: string, params: Record<string, string>): Promise<OgWriteResult> {
  const found = findByIdentity(userProvenance, provenanceUserId);
  if (found.length === 0) return { kind: "not-found" };
  // findByProvenanceUserIdAndUserProvenance is an Optional, so two rows are a 500, retried, then unavailable
  if (found.length > 1) throw new PipUnavailableError("unreachable");

  const dates = Object.entries(params).map(([key, value]) => {
    if (!UPDATABLE_DATE_KEYS.has(key) || !INSTANT.test(value)) throw new PipUnavailableError("unexpected-response");
    return [key, toPipDateTime(new Date(value))];
  });
  replace(found[0], { ...found[0], ...Object.fromEntries(dates) });
  return { kind: "written" };
}

// POST /subscription (SubscriptionController createSubscription). userCanAddSubscriptions needs a verified requester,
// and checks no more than that for a new subscription; then createSubscription needs the subscription's user, and
// duplicateSubscriptionHandler deletes any of that user's subscriptions with the same search type and value.
async function postSubscription(created: OgSubscriptionCreate, requesterId: string): Promise<OgWriteResult> {
  if (!SEARCH_TYPES.has(created.searchType) || created.searchValue === undefined || created.searchValue === null) {
    throw new PipUnavailableError("unexpected-response");
  }
  const refused = checkVerifiedRequester(requesterId);
  if (refused) return refused;

  const owner = findById(created.userId);
  if (!owner) return { kind: "not-found" };

  const kept = owner.subscriptions.filter((existing) => keyOf(existing) !== keyOf(created));
  const added = subscription(randomUUID(), created.searchType, created.searchValue, {
    caseNumber: created.caseNumber,
    caseName: created.caseName,
    locationName: created.locationName
  });
  replace(owner, { ...owner, subscriptions: [...kept, added] });
  return { kind: "written" };
}

// PUT /subscription/configure-list-types/{userId} (SubscriptionListTypeController). userCanUpdateSubscriptions needs a
// verified requester equal to the path user; configureListTypesForSubscription then reads the body's userId, and
// replaces that user's whole set, creating the row when there is none.
async function putListTypes(pathUserId: string, body: OgListTypes & { userId: string }, requesterId: string): Promise<OgWriteResult> {
  const refused = checkVerifiedRequester(requesterId);
  if (refused) return refused;
  if (requesterId !== pathUserId) throw new PipUnavailableError("not-authorised");

  const owner = findById(body.userId);
  if (!owner) return { kind: "not-found" };
  replace(owner, { ...owner, subscriptionListType: { listType: [...body.listType], listLanguage: [...body.listLanguage] } });
  return { kind: "written" };
}

// SubscriptionAuthorisationService isVerifiedUser: getUserById throws NotFoundException for an unknown requester, the
// same 404 as an unknown user (the reverse migration's requester is the user itself); any other role is a 403
function checkVerifiedRequester(requesterId: string): OgWriteResult | undefined {
  const requester = findById(requesterId);
  if (!requester) return { kind: "not-found" };
  if (requester.roles !== VERIFIED) throw new PipUnavailableError("not-authorised");
  return undefined;
}

function findById(userId: string): FixtureUser | undefined {
  return users.find((user) => user.userId === userId);
}

function findByIdentity(userProvenance: string, provenanceUserId: string): FixtureUser[] {
  return users.filter((user) => user.userProvenance === userProvenance && user.provenanceUserId === provenanceUserId);
}

function replace(current: FixtureUser, next: FixtureUser): void {
  users = users.map((user) => (user === current ? next : user));
}

function keyOf(candidate: { searchType: string; searchValue: string }): string {
  return `${candidate.searchType}|${candidate.searchValue}`;
}

// PiUser's @JsonFormat("yyyy-MM-dd'T'HH:mm:ss'Z'"): dates are held and read as whole seconds in UTC
// (model/account/PiUser.java:87-100)
function toPipDateTime(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

function subscription(id: string, searchType: string, searchValue: string, details: SubscriptionDetails = {}): FixtureSubscription {
  return { id, channel: "EMAIL", searchType, searchValue, ...stripUndefined(details), createdDate: "2001-01-01T00:00:00Z" };
}

function stripUndefined(details: SubscriptionDetails): SubscriptionDetails {
  return Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined));
}

export interface FixtureOgCathTarget extends OgCathTarget {
  updateAccount(userProvenance: string, provenanceUserId: string, params: Record<string, string>): Promise<OgWriteResult>;
  postSubscription(subscription: OgSubscriptionCreate, requesterId: string): Promise<OgWriteResult>;
  putListTypes(pathUserId: string, body: OgListTypes & { userId: string }, requesterId: string): Promise<OgWriteResult>;
}

interface SubscriptionDetails {
  caseNumber?: string;
  caseName?: string;
  locationName?: string;
}

interface FixtureSubscription extends SubscriptionDetails {
  id: string;
  channel: string;
  searchType: string;
  searchValue: string;
  createdDate: string;
}

export interface FixtureUser {
  userId: string;
  userProvenance: string;
  provenanceUserId: string;
  email: string;
  roles: string;
  forenames?: string;
  surname?: string;
  createdDate: string;
  lastVerifiedDate: string;
  lastSignedInDate: string;
  subscriptions: FixtureSubscription[];
  subscriptionListType?: { listType: string[]; listLanguage: string[] };
}
