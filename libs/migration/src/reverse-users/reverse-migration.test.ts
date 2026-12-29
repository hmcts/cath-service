import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addSkipCounts, addTallies, emptyTallies, sumSkipCounts, type UserTallies } from "../run/batch-tally.js";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import { logRunFinished } from "../run/run-audit.js";
import { acquireRun, stopActiveMigrationRuns } from "../run/run-lifecycle.js";
import { findRunById, finishRun, incrementTallies, recordFailures, recordRunUsers, type SkipCounts, setSourceTotals } from "../run/run-queries.js";
import { type AiUser, countSelection, findAdminIdentity, findMediaSelectionPage, findSelectionPage, findUserForWrite } from "./ai-cath-source.js";
import { addFixtureOgCathAdmin, createFixtureOgCathTarget, inspectFixtureOgCathTarget, resetFixtureOgCathTarget } from "./fixture-target.js";
import type { OgCathTarget } from "./og-cath-target.js";
import { loadReverseReferenceData } from "./reference-data.js";
import { startReverseUserMigration } from "./reverse-migration.js";
import { createOgCathTarget } from "./target-factory.js";

vi.mock("../run/run-queries.js", () => ({
  findRunById: vi.fn(),
  finishRun: vi.fn(),
  incrementTallies: vi.fn(),
  recordFailures: vi.fn(),
  recordRunUsers: vi.fn(),
  recordHeartbeat: vi.fn(async () => true),
  setSourceTotals: vi.fn()
}));
vi.mock("../run/run-lifecycle.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../run/run-lifecycle.js")>()),
  acquireRun: vi.fn()
}));
vi.mock("../run/run-audit.js", () => ({ logRunFinished: vi.fn() }));
vi.mock("./ai-cath-source.js", () => ({
  countSelection: vi.fn(),
  findSelectionPage: vi.fn(),
  findMediaSelectionPage: vi.fn(),
  findUserForWrite: vi.fn(),
  findAdminIdentity: vi.fn()
}));
vi.mock("./reference-data.js", () => ({ loadReverseReferenceData: vi.fn() }));
vi.mock("./target-factory.js", () => ({ createOgCathTarget: vi.fn() }));
// The pacing itself is tested in writer.test.ts; here it would only slow every call by 100 ms
vi.mock("./writer.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./writer.js")>()),
  createPacer: () => async () => undefined
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const ADMIN_AI_USER_ID = "ad000000-0000-4000-8000-000000000001";
const ADMIN_ENTRA_ID = "E2E_REVERSE_admin-entra-oid";
const ACTOR = { userId: ADMIN_AI_USER_ID, email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };
const REFERENCE = {
  locationNameById: new Map([
    [9001, "Test Court Alpha"],
    [9002, "Test Court Beta"]
  ]),
  listTypeNameById: new Map([
    [11, "CIVIL_DAILY_CAUSE_LIST"],
    [12, "FAMILY_DAILY_CAUSE_LIST"],
    [13, "CROWN_ADVANCED_PDDA_LIST"]
  ])
};

function aiUser(suffix: string, overrides: Partial<AiUser>): AiUser {
  return {
    userId: `a1000000-0000-4000-8000-00000000000${suffix}`,
    email: `e2e-reverse-${suffix}@test.hmcts.net`,
    firstName: "Ai",
    surname: "AiSurname",
    userProvenance: "CFT_IDAM",
    userProvenanceId: `E2E_REVERSE_${suffix}`,
    role: "VERIFIED",
    createdDate: new Date("2001-01-02T09:00:00Z"),
    lastSignedInDate: null,
    lastVerifiedDate: new Date("2001-01-02T09:00:00Z"),
    subscriptions: [],
    subscriptionListTypes: [],
    ...overrides
  };
}

function subscription(searchType: string, searchValue: string) {
  return { searchType, searchValue, caseName: null, caseNumber: null, dateAdded: new Date("2001-01-15T09:00:00Z") };
}

// The users the reverse E2E spec seeds, against the fixture's OG CaTH seed
const AI_USERS: AiUser[] = [
  aiUser("1", {
    userProvenanceId: "E2E_REVERSE_unchanged",
    lastSignedInDate: new Date("2001-01-10T10:00:00Z"),
    subscriptions: [subscription("LOCATION_ID", "9002")],
    subscriptionListTypes: [{ listTypeIds: [11], listLanguage: ["ENGLISH"] }]
  }),
  aiUser("2", {
    userProvenanceId: "E2E_REVERSE_changed",
    lastSignedInDate: new Date("2001-01-20T09:00:00Z"),
    subscriptions: [subscription("LOCATION_ID", "9001"), subscription("CASE_NUMBER", "E2E-REV-CHANGED")],
    subscriptionListTypes: [{ listTypeIds: [11, 12], listLanguage: ["ENGLISH"] }]
  }),
  aiUser("3", {
    userProvenanceId: "E2E_REVERSE_new",
    lastSignedInDate: new Date("2001-01-25T08:00:00.400Z"),
    subscriptions: [subscription("CASE_ID", "E2E-CASE-ID"), subscription("CASE_NUMBER", "E2E-REV-001"), subscription("LOCATION_ID", "9001")]
  }),
  aiUser("4", { userProvenance: "SSO", userProvenanceId: "E2E_REVERSE_sso-admin", role: "SYSTEM_ADMIN", subscriptions: [subscription("LOCATION_ID", "9001")] }),
  aiUser("5", {
    userProvenance: "PI_AAD",
    userProvenanceId: "E2E_REVERSE_media-new",
    lastSignedInDate: new Date("2001-01-26T08:00:00Z"),
    subscriptions: [subscription("LOCATION_ID", "9001")],
    subscriptionListTypes: [{ listTypeIds: [12], listLanguage: ["ENGLISH"] }]
  }),
  // OG CaTH holds two rows for this sign-in, so CaTH fails it before any write
  aiUser("6", { userProvenanceId: "E2E_REVERSE_duplicate", subscriptions: [subscription("LOCATION_ID", "9001")] }),
  // An email PIP finds badly formed and CaTH does not check, so only the real run's create shows the rejection
  aiUser("7", { userProvenanceId: "E2E_REVERSE_bad-email", email: "e2e-reverse-bad-email@test", subscriptions: [subscription("LOCATION_ID", "9001")] })
];

let target: OgCathTarget;

function givenAiUsers(users: AiUser[], media: AiUser[] = users.filter((user) => user.userProvenance === "PI_AAD" && user.role === "VERIFIED")) {
  const sorted = [...users].sort((a, b) => a.userId.localeCompare(b.userId));
  const sortedMedia = [...media].sort((a, b) => a.userId.localeCompare(b.userId));
  const page = (list: AiUser[]) => async (_options: unknown, after: string | undefined, take: number) =>
    list.filter((user) => !after || user.userId > after).slice(0, take);
  vi.mocked(countSelection).mockResolvedValue({ users: users.length, subscriptions: users.reduce((total, user) => total + user.subscriptions.length, 0) });
  vi.mocked(findSelectionPage).mockImplementation(page(sorted));
  vi.mocked(findMediaSelectionPage).mockImplementation(page(sortedMedia));
  vi.mocked(findUserForWrite).mockImplementation(async (userId) => sorted.find((user) => user.userId === userId) ?? null);
}

function givenRun(mode: string, options: unknown = { scope: "DATE_RANGE", changedFrom: "2001-01-01", changedTo: "2001-01-31" }) {
  vi.mocked(findRunById).mockResolvedValue({ runId: RUN_ID, area: "REVERSE_USERS", mode, options, startedByUserId: ADMIN_AI_USER_ID, tallies: [] } as never);
}

// The admin who started the run, signed in to OG CaTH through SSO, which gave them an OG CaTH account
function givenOgAdmin(roles = "SYSTEM_ADMIN"): string {
  return addFixtureOgCathAdmin({ provenanceUserId: ADMIN_ENTRA_ID, email: "admin@example.com", roles });
}

async function run(mode: "DRY_RUN" | "MIGRATE") {
  vi.mocked(finishRun).mockClear();
  vi.mocked(incrementTallies).mockClear();
  vi.mocked(recordFailures).mockClear();
  vi.mocked(logRunFinished).mockClear();
  givenRun(mode);
  await startReverseUserMigration({ mode, options: { scope: "ALL" }, actor: ACTOR });
  await vi.waitFor(() => expect(finishRun).toHaveBeenCalled());
}

function finishedWith() {
  return vi.mocked(finishRun).mock.calls[0][1];
}

function recordedTallies() {
  return vi.mocked(incrementTallies).mock.calls.reduce((total, [, tallies]) => addTallies(total, tallies as UserTallies), emptyTallies());
}

function recordedSkips() {
  return vi
    .mocked(incrementTallies)
    .mock.calls.reduce<Record<string, SkipCounts>>(
      (total, [, , skips]) => Object.fromEntries(Object.entries(skips).map(([type, counts]) => [type, addSkipCounts(total[type] ?? {}, counts)])),
      { USER: {}, SUBSCRIPTION: {} }
    );
}

// What each user's row in the users Excel says, keyed by provenance ID suffix so the rows read like the seed
function recordedUsers() {
  const provenanceIdByUserId = new Map(AI_USERS.map((user) => [user.userId, user.userProvenanceId.replace("E2E_REVERSE_", "")]));
  return vi
    .mocked(recordRunUsers)
    .mock.calls.flatMap(([, users]) =>
      users.map(({ aiUserId, ogUserId, ...user }) => ({ user: provenanceIdByUserId.get(aiUserId ?? ""), hasOgUserId: ogUserId !== null, ...user }))
    );
}

function recordedFailures() {
  return vi.mocked(recordFailures).mock.calls.flatMap(([, failures]) => failures);
}

function expectSkipReasonsToAddUp() {
  expect(sumSkipCounts(recordedSkips().USER)).toBe(recordedTallies().USER.skipped);
  expect(sumSkipCounts(recordedSkips().SUBSCRIPTION)).toBe(recordedTallies().SUBSCRIPTION.skipped);
}

function spyOnTarget(): OgCathTarget {
  const fixture = createFixtureOgCathTarget();
  return {
    readAll: vi.fn(fixture.readAll),
    createUser: vi.fn(fixture.createUser),
    updateDates: vi.fn(fixture.updateDates),
    createSubscription: vi.fn(fixture.createSubscription),
    configureListTypes: vi.fn(fixture.configureListTypes)
  };
}

function writeCallCount() {
  return [target.createUser, target.updateDates, target.createSubscription, target.configureListTypes].reduce(
    (total, method) => total + vi.mocked(method).mock.calls.length,
    0
  );
}

function newUsers(count: number, prefix: string, overrides: Partial<AiUser> = {}): AiUser[] {
  return Array.from({ length: count }, (_, index) =>
    aiUser("9", { userId: `${prefix}000000-0000-4000-8000-${String(index).padStart(12, "0")}`, userProvenanceId: `${prefix}-${index}`, ...overrides })
  );
}

function ogUsers(provenanceUserId: string) {
  return inspectFixtureOgCathTarget().filter((user) => user.provenanceUserId === provenanceUserId);
}

function ogUser(provenanceUserId: string) {
  return ogUsers(provenanceUserId)[0];
}

function subscriptionKeys(provenanceUserId: string) {
  return ogUser(provenanceUserId)
    .subscriptions.map((sub) => `${sub.searchType}:${sub.searchValue}`)
    .sort();
}

const BAD_EMAIL_ERROR = "Invalid email provided. Should not be null, empty or badly formed.";
const MIGRATE_TALLIES = { USER: { migrated: 3, skipped: 2, failed: 2 }, SUBSCRIPTION: { migrated: 4, skipped: 5, failed: 1 } };
const MIGRATE_SKIPS = {
  USER: { ALREADY_IN_OG_CATH: 1, ADMIN_ACCOUNT: 1 },
  SUBSCRIPTION: { ALREADY_IN_OG_CATH: 2, ADMIN_ACCOUNT: 1, USER_NOT_MIGRATED: 2 }
};
// The dry run cannot know PIP finds the email badly formed, so it predicts that user as created
const DRY_RUN_TALLIES = { USER: { migrated: 4, skipped: 2, failed: 1 }, SUBSCRIPTION: { migrated: 5, skipped: 4, failed: 1 } };

describe("reverse user migration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    resetFixtureOgCathTarget();
    target = spyOnTarget();
    vi.mocked(createOgCathTarget).mockReturnValue(target);
    vi.mocked(acquireRun).mockResolvedValue({ kind: "acquired", runId: RUN_ID });
    vi.mocked(finishRun).mockResolvedValue(true);
    vi.mocked(loadReverseReferenceData).mockResolvedValue(REFERENCE);
    vi.mocked(findAdminIdentity).mockResolvedValue({ userProvenance: "SSO", userProvenanceId: ADMIN_ENTRA_ID });
    givenAiUsers(AI_USERS);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should take the lock for a reverse users run", async () => {
    // Arrange
    givenOgAdmin();

    // Act
    await run("DRY_RUN");

    // Assert
    expect(acquireRun).toHaveBeenCalledWith({
      area: "REVERSE_USERS",
      mode: "DRY_RUN",
      options: { scope: "ALL" },
      recordTypes: ["USER", "SUBSCRIPTION"],
      actor: ACTOR
    });
  });

  it("should dry run with no PIP write, predicting from the one read, and leave OG CaTH unchanged", async () => {
    // Arrange
    givenOgAdmin();
    const before = inspectFixtureOgCathTarget();

    // Act
    await run("DRY_RUN");

    // Assert
    expect(target.readAll).toHaveBeenCalledTimes(1);
    expect(writeCallCount()).toBe(0);
    expect(findUserForWrite).not.toHaveBeenCalled();
    expect(inspectFixtureOgCathTarget()).toEqual(before);
    expect(setSourceTotals).toHaveBeenCalledWith(RUN_ID, { USER: 7, SUBSCRIPTION: 10 });
    expect(recordedTallies()).toEqual(DRY_RUN_TALLIES);
    expect(recordedSkips()).toEqual({
      USER: { ALREADY_IN_OG_CATH: 1, ADMIN_ACCOUNT: 1 },
      SUBSCRIPTION: { ALREADY_IN_OG_CATH: 2, ADMIN_ACCOUNT: 1, USER_NOT_MIGRATED: 1 }
    });
    expectSkipReasonsToAddUp();
    expect(recordedFailures()).toEqual([
      { recordType: "SUBSCRIPTION", sourceId: "CASE_ID:E2E-CASE-ID", parentSourceId: AI_USERS[2].userId, reason: "UNMAPPED_SEARCH_TYPE" },
      { recordType: "USER", sourceId: AI_USERS[5].userId, reason: "OG_ACCOUNT_DUPLICATED", detail: "2 OG CaTH accounts" }
    ]);
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
    // The users Excel: an OG CaTH user ID only for matched users, as nothing is created yet
    expect(
      recordedUsers().map(({ listTypesRemoved, listLanguagesRemoved, subscriptionsRemoved, listTypesFailed, userProvenance, role, ...user }) => user)
    ).toEqual([
      {
        user: "unchanged",
        hasOgUserId: true,
        outcome: "EXISTING",
        reason: null,
        differingFields: [],
        subscriptionsAdded: 0,
        subscriptionsInAi: 1,
        subscriptionsSkipped: 0,
        subscriptionsFailed: 0,
        listTypesAdded: [],
        listLanguagesAdded: []
      },
      {
        user: "changed",
        hasOgUserId: true,
        outcome: "EXISTING",
        reason: null,
        differingFields: ["LAST_SIGNED_IN_DATE"],
        subscriptionsAdded: 1,
        subscriptionsInAi: 1,
        subscriptionsSkipped: 0,
        subscriptionsFailed: 0,
        listTypesAdded: ["FAMILY_DAILY_CAUSE_LIST"],
        listLanguagesAdded: []
      },
      {
        user: "new",
        hasOgUserId: false,
        outcome: "NEW",
        reason: null,
        differingFields: ["LAST_SIGNED_IN_DATE", "LAST_VERIFIED_DATE"],
        subscriptionsAdded: 2,
        subscriptionsInAi: 0,
        subscriptionsSkipped: 0,
        subscriptionsFailed: 1,
        listTypesAdded: [],
        listLanguagesAdded: []
      },
      {
        user: "sso-admin",
        hasOgUserId: false,
        outcome: "SKIPPED",
        reason: "ADMIN_ACCOUNT",
        differingFields: [],
        subscriptionsAdded: 0,
        subscriptionsInAi: 0,
        subscriptionsSkipped: 1,
        subscriptionsFailed: 0,
        listTypesAdded: [],
        listLanguagesAdded: []
      },
      {
        user: "media-new",
        hasOgUserId: false,
        outcome: "NEW",
        reason: null,
        differingFields: ["LAST_SIGNED_IN_DATE", "LAST_VERIFIED_DATE"],
        subscriptionsAdded: 1,
        subscriptionsInAi: 0,
        subscriptionsSkipped: 0,
        subscriptionsFailed: 0,
        listTypesAdded: ["FAMILY_DAILY_CAUSE_LIST"],
        listLanguagesAdded: ["ENGLISH"]
      },
      {
        user: "duplicate",
        hasOgUserId: false,
        outcome: "FAILED",
        reason: "OG_ACCOUNT_DUPLICATED",
        differingFields: [],
        subscriptionsAdded: 0,
        subscriptionsInAi: 0,
        subscriptionsSkipped: 1,
        subscriptionsFailed: 0,
        listTypesAdded: [],
        listLanguagesAdded: []
      },
      {
        user: "bad-email",
        hasOgUserId: false,
        outcome: "NEW",
        reason: null,
        differingFields: ["LAST_VERIFIED_DATE"],
        subscriptionsAdded: 1,
        subscriptionsInAi: 0,
        subscriptionsSkipped: 0,
        subscriptionsFailed: 0,
        listTypesAdded: [],
        listLanguagesAdded: []
      }
    ]);
  });

  it("should create the missing users, media included, update the changed one, and count PIP's rejection", async () => {
    // Arrange
    const adminOgId = givenOgAdmin();

    // Act
    await run("MIGRATE");

    // Assert
    expect(recordedTallies()).toEqual(MIGRATE_TALLIES);
    expect(recordedSkips()).toEqual(MIGRATE_SKIPS);
    expectSkipReasonsToAddUp();
    expect(recordedFailures().map(({ recordType, reason, detail }) => ({ recordType, reason, detail }))).toEqual([
      { recordType: "SUBSCRIPTION", reason: "UNMAPPED_SEARCH_TYPE", detail: undefined },
      { recordType: "USER", reason: "OG_ACCOUNT_DUPLICATED", detail: "2 OG CaTH accounts" },
      { recordType: "USER", reason: "REJECTED_BY_OG_CATH", detail: BAD_EMAIL_ERROR }
    ]);
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });

    // Only the media create carries the admin as requester
    expect(vi.mocked(target.createUser).mock.calls.map(([user, requesterId]) => [user.provenanceUserId, requesterId])).toEqual([
      ["E2E_REVERSE_new", undefined],
      ["E2E_REVERSE_media-new", adminOgId],
      ["E2E_REVERSE_bad-email", undefined]
    ]);

    const created = ogUser("E2E_REVERSE_new");
    expect(created).toMatchObject({ roles: "VERIFIED", surname: "AiSurname", lastSignedInDate: "2001-01-25T08:00:00Z" });
    expect(created.userId).not.toBe(AI_USERS[2].userId);
    expect(subscriptionKeys("E2E_REVERSE_new")).toEqual(["CASE_NUMBER:E2E-REV-001", "LOCATION_ID:9001"]);

    const media = ogUser("E2E_REVERSE_media-new");
    // AI CaTH's verified date, not add/pi's now, so the media user gets no fresh verification period
    expect(media).toMatchObject({
      userProvenance: "PI_AAD",
      roles: "VERIFIED",
      lastSignedInDate: "2001-01-26T08:00:00Z",
      lastVerifiedDate: "2001-01-02T09:00:00Z"
    });
    expect(media.subscriptionListType).toEqual({ listType: ["FAMILY_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] });

    const changed = ogUser("E2E_REVERSE_changed");
    expect(changed).toMatchObject({ surname: "OgSurname", email: "e2e-reverse-changed@test.hmcts.net", lastSignedInDate: "2001-01-20T09:00:00Z" });
    expect(subscriptionKeys("E2E_REVERSE_changed")).toEqual(["CASE_NUMBER:E2E-REV-CHANGED", "LOCATION_ID:9001"]);
    expect(changed.subscriptionListType).toEqual({ listType: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] });

    expect(ogUsers("E2E_REVERSE_duplicate").map((user) => user.subscriptions)).toEqual([[], []]);
    expect(ogUsers("E2E_REVERSE_bad-email")).toHaveLength(0);
    expect(ogUser("E2E_REVERSE_sso-admin")).toBeUndefined();
    // The users Excel: created users now have their OG CaTH user ID, and PIP's rejection is a failed row
    expect(
      recordedUsers().map(({ listTypesRemoved, listLanguagesRemoved, subscriptionsRemoved, listTypesFailed, userProvenance, role, ...user }) => user)
    ).toEqual([
      {
        user: "unchanged",
        hasOgUserId: true,
        outcome: "EXISTING",
        reason: null,
        differingFields: [],
        subscriptionsAdded: 0,
        subscriptionsInAi: 1,
        subscriptionsSkipped: 0,
        subscriptionsFailed: 0,
        listTypesAdded: [],
        listLanguagesAdded: []
      },
      {
        user: "changed",
        hasOgUserId: true,
        outcome: "EXISTING",
        reason: null,
        differingFields: ["LAST_SIGNED_IN_DATE"],
        subscriptionsAdded: 1,
        subscriptionsInAi: 1,
        subscriptionsSkipped: 0,
        subscriptionsFailed: 0,
        listTypesAdded: ["FAMILY_DAILY_CAUSE_LIST"],
        listLanguagesAdded: []
      },
      {
        user: "new",
        hasOgUserId: true,
        outcome: "NEW",
        reason: null,
        differingFields: ["LAST_SIGNED_IN_DATE", "LAST_VERIFIED_DATE"],
        subscriptionsAdded: 2,
        subscriptionsInAi: 0,
        subscriptionsSkipped: 0,
        subscriptionsFailed: 1,
        listTypesAdded: [],
        listLanguagesAdded: []
      },
      {
        user: "sso-admin",
        hasOgUserId: false,
        outcome: "SKIPPED",
        reason: "ADMIN_ACCOUNT",
        differingFields: [],
        subscriptionsAdded: 0,
        subscriptionsInAi: 0,
        subscriptionsSkipped: 1,
        subscriptionsFailed: 0,
        listTypesAdded: [],
        listLanguagesAdded: []
      },
      {
        user: "media-new",
        hasOgUserId: true,
        outcome: "NEW",
        reason: null,
        differingFields: ["LAST_SIGNED_IN_DATE", "LAST_VERIFIED_DATE"],
        subscriptionsAdded: 1,
        subscriptionsInAi: 0,
        subscriptionsSkipped: 0,
        subscriptionsFailed: 0,
        listTypesAdded: ["FAMILY_DAILY_CAUSE_LIST"],
        listLanguagesAdded: ["ENGLISH"]
      },
      {
        user: "duplicate",
        hasOgUserId: false,
        outcome: "FAILED",
        reason: "OG_ACCOUNT_DUPLICATED",
        differingFields: [],
        subscriptionsAdded: 0,
        subscriptionsInAi: 0,
        subscriptionsSkipped: 1,
        subscriptionsFailed: 0,
        listTypesAdded: [],
        listLanguagesAdded: []
      },
      {
        user: "bad-email",
        hasOgUserId: false,
        outcome: "FAILED",
        reason: "REJECTED_BY_OG_CATH",
        differingFields: [],
        subscriptionsAdded: 0,
        subscriptionsInAi: 0,
        subscriptionsSkipped: 1,
        subscriptionsFailed: 0,
        listTypesAdded: [],
        listLanguagesAdded: []
      }
    ]);
  });

  it("should never create an existing user: only its later sign-in date, missing subscription and the list-type union", async () => {
    // Arrange
    givenOgAdmin();
    const changedId = ogUser("E2E_REVERSE_changed").userId;

    // Act
    await run("MIGRATE");

    // Assert
    expect(vi.mocked(target.createUser).mock.calls.map(([user]) => user.provenanceUserId)).not.toContain("E2E_REVERSE_changed");
    expect(target.updateDates).toHaveBeenCalledWith("CFT_IDAM", "E2E_REVERSE_changed", { lastSignedInDate: new Date("2001-01-20T09:00:00Z") });
    expect(
      vi
        .mocked(target.createSubscription)
        .mock.calls.filter(([sub]) => sub.userId === changedId)
        .map(([sub]) => sub.searchValue)
    ).toEqual(["E2E-REV-CHANGED"]);
    expect(target.configureListTypes).toHaveBeenCalledWith(changedId, {
      listType: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"],
      listLanguage: ["ENGLISH"]
    });
    expect(ogUsers("E2E_REVERSE_changed")).toHaveLength(1);
  });

  it("should write nothing new when re-run, creating no duplicate user or subscription", async () => {
    // Arrange
    givenOgAdmin();
    await run("MIGRATE");
    const afterFirst = inspectFixtureOgCathTarget();
    vi.mocked(target.createUser).mockClear();
    vi.mocked(target.updateDates).mockClear();
    vi.mocked(target.createSubscription).mockClear();
    vi.mocked(target.configureListTypes).mockClear();

    // Act
    await run("MIGRATE");

    // Assert
    expect(recordedTallies()).toEqual({ USER: { migrated: 0, skipped: 5, failed: 2 }, SUBSCRIPTION: { migrated: 0, skipped: 9, failed: 1 } });
    expect(recordedSkips()).toEqual({
      USER: { ALREADY_IN_OG_CATH: 4, ADMIN_ACCOUNT: 1 },
      SUBSCRIPTION: { ALREADY_IN_OG_CATH: 6, ADMIN_ACCOUNT: 1, USER_NOT_MIGRATED: 2 }
    });
    // Only the still-missing user PIP rejects is tried again
    expect(vi.mocked(target.createUser).mock.calls.map(([user]) => user.provenanceUserId)).toEqual(["E2E_REVERSE_bad-email"]);
    expect(writeCallCount()).toBe(1);
    expect(inspectFixtureOgCathTarget()).toEqual(afterFirst);
  });

  describe("the requester check", () => {
    it.each([
      { name: "is not in OG CaTH", arrange: () => undefined },
      { name: "is in OG CaTH without an admin role", arrange: () => givenOgAdmin("INTERNAL_ADMIN_LOCAL") },
      { name: "is no longer in AI CaTH", arrange: () => vi.mocked(findAdminIdentity).mockResolvedValue(null) }
    ])("should stop the run before any write, a dry run too, when the admin $name and a PI_AAD create is planned", async ({ arrange }) => {
      // Arrange
      arrange();
      const before = inspectFixtureOgCathTarget();

      // Act
      await run("MIGRATE");
      const migrateOutcome = finishedWith();
      await run("DRY_RUN");

      // Assert
      expect(migrateOutcome).toEqual({ status: "FAILED", failureReason: "REQUESTER_NOT_OG_ADMIN" });
      expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "REQUESTER_NOT_OG_ADMIN" });
      expect(writeCallCount()).toBe(0);
      expect(incrementTallies).not.toHaveBeenCalled();
      expect(inspectFixtureOgCathTarget()).toEqual(before);
      expect(findAdminIdentity).toHaveBeenCalledWith(ADMIN_AI_USER_ID);
    });

    it("should need no OG CaTH admin when nothing planned is a PI_AAD create, an existing media user included", async () => {
      // Arrange
      const existingMedia = aiUser("8", {
        userProvenance: "PI_AAD",
        userProvenanceId: "E2E_REVERSE_og-only",
        subscriptions: [subscription("LOCATION_ID", "9001")]
      });
      givenAiUsers([...AI_USERS.filter((user) => user.userProvenance !== "PI_AAD"), existingMedia]);

      // Act
      await run("MIGRATE");

      // Assert
      expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
      expect(findMediaSelectionPage).toHaveBeenCalled();
      expect(subscriptionKeys("E2E_REVERSE_og-only")).toEqual(["LOCATION_ID:9001"]);
      expect(vi.mocked(target.createUser).mock.calls.every(([, requesterId]) => requesterId === undefined)).toBe(true);
    });

    it("should not look for media creates when the admin is an OG CaTH admin", async () => {
      // Arrange
      givenOgAdmin("INTERNAL_ADMIN_CTSC");

      // Act
      await run("DRY_RUN");

      // Assert
      expect(findMediaSelectionPage).not.toHaveBeenCalled();
      expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
    });

    it("should stop, keeping the users already written, when a media user joins the selection after the check", async () => {
      // Arrange
      givenAiUsers(AI_USERS, []);

      // Act
      await run("MIGRATE");

      // Assert
      expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "REQUESTER_NOT_OG_ADMIN" });
      expect(recordedTallies().USER).toEqual({ migrated: 2, skipped: 2, failed: 0 });
      expect(ogUser("E2E_REVERSE_media-new")).toBeUndefined();
    });
  });

  it("should skip as NO_LONGER_IN_AI_CATH a user deleted from AI CaTH before their write, sending nothing", async () => {
    // Arrange
    givenOgAdmin();
    vi.mocked(findUserForWrite).mockResolvedValue(null);

    // Act
    await run("MIGRATE");

    // Assert
    expect(writeCallCount()).toBe(0);
    expect(recordedSkips().USER).toMatchObject({ NO_LONGER_IN_AI_CATH: 4 });
    expect(recordedSkips().SUBSCRIPTION).toMatchObject({ NO_LONGER_IN_AI_CATH: 7 });
    expectSkipReasonsToAddUp();
  });

  it("should fail as SOURCE_UNAVAILABLE before any write when OG CaTH cannot be read", async () => {
    // Arrange
    vi.mocked(target.readAll).mockRejectedValue(new PipUnavailableError("unreachable"));

    // Act
    await run("MIGRATE");

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "SOURCE_UNAVAILABLE" });
    expect(writeCallCount()).toBe(0);
    expect(incrementTallies).not.toHaveBeenCalled();
  });

  it("should fail as SOURCE_UNAVAILABLE when the target is no longer configured", async () => {
    // Arrange
    vi.mocked(createOgCathTarget).mockReturnValue(undefined);

    // Act
    await run("MIGRATE");

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "SOURCE_UNAVAILABLE" });
  });

  it.each([
    { reason: "not-authorised" as const, stop: "SOURCE_UNAUTHORISED" },
    { reason: "unreachable" as const, stop: "SOURCE_UNAVAILABLE" },
    { reason: "unexpected-response" as const, stop: "UNEXPECTED_ERROR" }
  ])("should stop as $stop when a write fails with $reason, tallying the users already written", async ({ reason, stop }) => {
    // Arrange
    givenOgAdmin();
    vi.mocked(target.createSubscription).mockRejectedValue(new PipUnavailableError(reason));

    // Act
    await run("MIGRATE");

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: stop });
    // The unchanged user is settled before the changed one's subscription fails; the changed one is not tallied
    expect(recordedTallies().USER).toEqual({ migrated: 0, skipped: 1, failed: 0 });
    expect(target.configureListTypes).not.toHaveBeenCalled();
  });

  it("should stop as SOURCE_UNAVAILABLE after an uncertain create, without trying it again", async () => {
    // Arrange
    givenOgAdmin();
    vi.mocked(target.createUser).mockRejectedValue(new PipUnavailableError("unreachable"));

    // Act
    await run("MIGRATE");

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "SOURCE_UNAVAILABLE" });
    expect(target.createUser).toHaveBeenCalledTimes(1);
    expect(recordedTallies().USER).toEqual({ migrated: 1, skipped: 1, failed: 0 });
  });

  it("should keep the earlier batches' tallies when a later batch stops", async () => {
    // Arrange
    givenAiUsers(newUsers(150, "e1"));
    vi.mocked(target.createUser).mockImplementation(async (user, requesterId) => {
      if (vi.mocked(target.createUser).mock.calls.length > 120) throw new PipUnavailableError("unreachable");
      return createFixtureOgCathTarget().createUser(user, requesterId);
    });

    // Act
    await run("MIGRATE");

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "SOURCE_UNAVAILABLE" });
    expect(recordedTallies().USER).toEqual({ migrated: 120, skipped: 0, failed: 0 });
  });

  it("should stop as INTERRUPTED between users when the pod is asked to stop", async () => {
    // Arrange
    givenOgAdmin();
    let stopping: Promise<void> | undefined;
    vi.mocked(findUserForWrite).mockImplementationOnce(async (userId) => {
      stopping = stopActiveMigrationRuns();
      return AI_USERS.find((user) => user.userId === userId) ?? null;
    });

    // Act
    await run("MIGRATE");
    await stopping;

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "INTERRUPTED" });
    // The user in hand when the stop arrived is finished; no other user is written
    expect(findUserForWrite).toHaveBeenCalledTimes(1);
    expect(target.createUser).not.toHaveBeenCalled();
    expect(recordedTallies().USER).toEqual({ migrated: 1, skipped: 1, failed: 0 });
  });

  it("should stop with THRESHOLD_EXCEEDED once too many users fail in CaTH, but never stop a dry run", async () => {
    // Arrange
    givenAiUsers(newUsers(150, "b1", { userProvenance: "SSO" }));

    // Act
    await run("MIGRATE");
    const migrateOutcome = finishedWith();
    const migrateFailed = recordedTallies().USER.failed;
    await run("DRY_RUN");

    // Assert
    expect(migrateOutcome).toEqual({ status: "FAILED", failureReason: "THRESHOLD_EXCEEDED" });
    expect(migrateFailed).toBe(100);
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
    expect(recordedTallies().USER.failed).toBe(150);
  });

  it("should count PIP's rejections towards the threshold", async () => {
    // Arrange
    givenAiUsers(newUsers(150, "c1", { email: "not-an-email@localhost" }));

    // Act
    await run("MIGRATE");

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "THRESHOLD_EXCEEDED" });
    expect(recordedTallies().USER.failed).toBe(100);
    expect(recordedFailures()[0]).toMatchObject({ reason: "REJECTED_BY_OG_CATH", detail: BAD_EMAIL_ERROR });
  });

  it("should read AI CaTH in keyset pages of 100", async () => {
    // Arrange
    givenAiUsers(newUsers(150, "d1", { userProvenance: "SSO", role: "SYSTEM_ADMIN" }));

    // Act
    await run("DRY_RUN");

    // Assert
    expect(vi.mocked(findSelectionPage).mock.calls.map(([, after, take]) => [after, take])).toEqual([
      [undefined, 100],
      ["d1000000-0000-4000-8000-000000000099", 100]
    ]);
    expect(incrementTallies).toHaveBeenCalledTimes(2);
    expect(recordedTallies().USER.skipped).toBe(150);
  });
});
