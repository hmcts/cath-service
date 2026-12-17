import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addSkipCounts, addTallies, emptyTallies, sumSkipCounts, type UserTallies } from "../run/batch-tally.js";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import { logRunFinished } from "../run/run-audit.js";
import { acquireRun, stopActiveMigrationRuns } from "../run/run-lifecycle.js";
import {
  findRunById,
  finishRun,
  incrementTallies,
  recordFailures,
  recordHeartbeat,
  recordRunUsers,
  type SkipCounts,
  setSourceTotals
} from "../run/run-queries.js";
import { createFixtureUserSource } from "./fixture-source.js";
import { loadReferenceData } from "./reference-data.js";
import { isExistingUserChanged } from "./run-user-report.js";
import type { SourceUser } from "./source.js";
import { createUserSource } from "./source-factory.js";
import { findExistingUsers, findListTypePreferences, findSubscriptionKeys, writeMigratedUser } from "./target-queries.js";
import { runUserMigration, startUserMigration } from "./user-migration.js";

vi.mock("../run/run-queries.js", () => ({
  findRunById: vi.fn(),
  finishRun: vi.fn(),
  incrementTallies: vi.fn(),
  recordFailures: vi.fn(),
  recordHeartbeat: vi.fn(async () => true),
  recordRunUsers: vi.fn(),
  setSourceTotals: vi.fn()
}));

vi.mock("../run/run-lifecycle.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../run/run-lifecycle.js")>()),
  acquireRun: vi.fn()
}));

vi.mock("../run/run-audit.js", () => ({ logRunFinished: vi.fn() }));
vi.mock("./source-factory.js", () => ({ createUserSource: vi.fn() }));
vi.mock("./reference-data.js", () => ({ loadReferenceData: vi.fn() }));
vi.mock("./target-queries.js", () => ({
  findExistingUsers: vi.fn(),
  findListTypePreferences: vi.fn(async () => new Map()),
  findSubscriptionKeys: vi.fn(),
  NO_LIST_TYPES: { listTypeIds: [], listLanguage: [] },
  writeMigratedUser: vi.fn()
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const REFERENCE = { locationIds: new Set([9001, 9002]), listTypeIdByName: new Map([["CIVIL_DAILY_CAUSE_LIST", 11]]) };
const ACTOR = { userId: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };

function buildRun(mode: string, options: unknown = { scope: "ALL" }) {
  return { runId: RUN_ID, area: "USERS", mode, options, startedByUserId: "admin-id", startedByEmail: "admin@example.com", tallies: [] };
}

function givenRun(mode: string, options?: unknown) {
  vi.mocked(findRunById).mockResolvedValue(buildRun(mode, options) as never);
}

function givenSource(users: SourceUser[]) {
  vi.mocked(createUserSource).mockReturnValue({ fetchUsers: async () => users });
}

function finishedWith() {
  return vi.mocked(finishRun).mock.calls[0][1];
}

function totals() {
  return vi.mocked(logRunFinished).mock.calls[0][2];
}

function recordedUsers() {
  return vi.mocked(recordRunUsers).mock.calls.flatMap(([, users]) => users);
}

function recordedFailures() {
  return vi.mocked(recordFailures).mock.calls.flatMap(([, failures]) => failures);
}

// What the run stored: the tallies and skip reasons summed over every batch
function recordedTallies() {
  return vi.mocked(incrementTallies).mock.calls.reduce((total, [, tallies]) => addTallies(total, tallies as UserTallies), emptyTallies());
}

function recordedSkips() {
  return vi
    .mocked(incrementTallies)
    .mock.calls.reduce<Record<string, SkipCounts>>(
      (total, [, , skips]) =>
        Object.fromEntries(Object.entries(skips).map(([recordType, counts]) => [recordType, addSkipCounts(total[recordType] ?? {}, counts)])),
      { USER: {}, SUBSCRIPTION: {} }
    );
}

function expectSkipReasonsToAddUp() {
  const tallies = recordedTallies();
  const skips = recordedSkips();
  expect(sumSkipCounts(skips.USER)).toBe(tallies.USER.skipped);
  expect(sumSkipCounts(skips.SUBSCRIPTION)).toBe(tallies.SUBSCRIPTION.skipped);
}

async function givenEveryMappableUserMigrated() {
  const users = await createFixtureUserSource().fetchUsers({});
  const migrated = users.filter((user) => user.userProvenance !== "THIRD_PARTY" && user.roles !== "INTERNAL_SUPER_ADMIN_CTSC");
  vi.mocked(findExistingUsers).mockResolvedValue({
    userIdByProvenanceId: new Map(migrated.map((user) => [user.provenanceUserId, user.userId as string])),
    takenUserIds: new Set(migrated.map((user) => user.userId as string)),
    detailsByUserId: new Map()
  });
  vi.mocked(findSubscriptionKeys).mockResolvedValue(
    new Map(
      migrated.map((user) => [
        user.userId as string,
        new Set((user.subscriptions ?? []).map((subscription) => `${subscription.searchType}|${subscription.searchValue}`))
      ])
    )
  );
}

function nothingExists() {
  vi.mocked(findExistingUsers).mockResolvedValue({ userIdByProvenanceId: new Map(), takenUserIds: new Set(), detailsByUserId: new Map() });
  vi.mocked(findSubscriptionKeys).mockResolvedValue(new Map());
}

function superAdmins(count: number): SourceUser[] {
  return Array.from({ length: count }, (_, index) => ({
    userId: `7f1d6c1e-0000-4000-8000-${String(index).padStart(12, "0")}`,
    userProvenance: "PI_AAD",
    provenanceUserId: `super-${index}`,
    email: `super-${index}@example.com`,
    roles: "INTERNAL_SUPER_ADMIN_CTSC"
  }));
}

describe("runUserMigration", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let consoleInfoSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    consoleInfoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.mocked(createUserSource).mockReturnValue(createFixtureUserSource());
    vi.mocked(loadReferenceData).mockResolvedValue(REFERENCE);
    vi.mocked(finishRun).mockResolvedValue(true);
    nothingExists();
    vi.mocked(writeMigratedUser).mockImplementation(async (plan) => ({
      kind: "written",
      userId: plan.user.userId,
      isUserCreated: !plan.existingUserId,
      subscriptionsCreated: plan.subscriptions.length,
      listTypes: { listTypeIds: plan.listTypeIds, listLanguage: plan.listLanguage }
    }));
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    consoleInfoSpy.mockRestore();
  });

  it("should dry run all users: count what would migrate, skip and fail, and write nothing", async () => {
    // Arrange
    givenRun("DRY_RUN");

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(setSourceTotals).toHaveBeenCalledWith(RUN_ID, { USER: 8, SUBSCRIPTION: 12 });
    expect(totals()).toEqual({ USER: { migrated: 6, skipped: 1, failed: 1 }, SUBSCRIPTION: { migrated: 7, skipped: 3, failed: 2 } });
    expect(writeMigratedUser).not.toHaveBeenCalled();
    expect(recordedFailures().map((failure) => failure.reason)).toEqual(["LOCATION_NOT_FOUND", "LIST_TYPE_NOT_FOUND", "UNMAPPED_SEARCH_TYPE", "UNMAPPED_ROLE"]);
    expect(recordedSkips()).toEqual({
      USER: { THIRD_PARTY: 1 },
      SUBSCRIPTION: { THIRD_PARTY: 1, NON_EMAIL_CHANNEL: 1, USER_NOT_MIGRATED: 1 }
    });
    expectSkipReasonsToAddUp();
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
    expect(logRunFinished).toHaveBeenCalledWith(expect.objectContaining({ runId: RUN_ID }), { status: "COMPLETED_WITH_ERRORS" }, expect.any(Object));
  });

  describe("recording each user for the users Excel", () => {
    const VERIFIED_MEDIA = "e2e00000-0000-4000-8000-000000000001";
    const VERIFIED_MEDIA_PROVENANCE_ID = "E2E_MIGRATION_verified-media";

    it("should record one row per user, with outcomes matching the user tallies", async () => {
      // Arrange
      givenRun("DRY_RUN");

      // Act
      await runUserMigration(RUN_ID);

      // Assert
      const users = recordedUsers();
      const outcomes = users.map((user) => user.outcome);
      expect(users).toHaveLength(8);
      expect(outcomes.filter((outcome) => outcome === "NEW")).toHaveLength(totals().USER.migrated);
      expect(outcomes.filter((outcome) => outcome === "SKIPPED")).toHaveLength(totals().USER.skipped);
      expect(outcomes.filter((outcome) => outcome === "FAILED")).toHaveLength(totals().USER.failed);
      expect(users.find((user) => user.role === "GENERAL_THIRD_PARTY")).toEqual(expect.objectContaining({ outcome: "SKIPPED", reason: "THIRD_PARTY" }));
      expect(users.find((user) => user.role === "INTERNAL_SUPER_ADMIN_CTSC")).toEqual(expect.objectContaining({ outcome: "FAILED", reason: "UNMAPPED_ROLE" }));
    });

    it("should record a new user with what a dry run would add, and no email or name", async () => {
      // Arrange
      givenRun("DRY_RUN", { scope: "INDIVIDUAL", query: VERIFIED_MEDIA });

      // Act
      await runUserMigration(RUN_ID);

      // Assert
      expect(recordRunUsers).toHaveBeenCalledWith(RUN_ID, [
        expect.objectContaining({
          ogUserId: VERIFIED_MEDIA,
          aiUserId: VERIFIED_MEDIA,
          outcome: "NEW",
          subscriptionsAdded: 2,
          subscriptionsInAi: 0,
          listTypesAdded: ["CIVIL_DAILY_CAUSE_LIST"],
          listLanguagesAdded: ["ENGLISH"]
        })
      ]);
      const stored = JSON.stringify(recordedUsers());
      expect(stored).not.toContain("e2e-migration-verified@test.hmcts.net");
      expect(stored).not.toContain("Ellis");
    });

    it("should record an existing user's differing details and only the list types and subscriptions it lacks", async () => {
      // Arrange
      givenRun("DRY_RUN", { scope: "INDIVIDUAL", query: VERIFIED_MEDIA });
      vi.mocked(findExistingUsers).mockResolvedValue({
        userIdByProvenanceId: new Map([[VERIFIED_MEDIA_PROVENANCE_ID, "ai-user"]]),
        takenUserIds: new Set(["ai-user"]),
        detailsByUserId: new Map([["ai-user", { email: "different@example.com", firstName: "Ellis", surname: "Example", role: "VERIFIED" }]])
      });
      vi.mocked(findSubscriptionKeys).mockResolvedValue(new Map([["ai-user", new Set(["LOCATION_ID|9001"])]]));
      vi.mocked(findListTypePreferences).mockResolvedValue(new Map([["ai-user", { listTypeIds: [11], listLanguage: [] }]]));

      // Act
      await runUserMigration(RUN_ID);

      // Assert
      expect(findListTypePreferences).toHaveBeenCalledWith(["ai-user"]);
      expect(recordedUsers()).toEqual([
        expect.objectContaining({
          aiUserId: "ai-user",
          outcome: "EXISTING",
          differingFields: ["EMAIL"],
          subscriptionsAdded: 1,
          subscriptionsInAi: 1,
          listTypesAdded: [],
          listLanguagesAdded: ["ENGLISH"]
        })
      ]);
    });

    it("should record a migrated user as existing when the write found them already in AI CaTH", async () => {
      // Arrange
      givenRun("MIGRATE", { scope: "INDIVIDUAL", query: VERIFIED_MEDIA });
      vi.mocked(writeMigratedUser).mockResolvedValue({
        kind: "written",
        userId: "ai-user",
        isUserCreated: false,
        subscriptionsCreated: 1,
        listTypes: { listTypeIds: [], listLanguage: [] }
      });

      // Act
      await runUserMigration(RUN_ID);

      // Assert
      expect(recordedUsers()).toEqual([expect.objectContaining({ aiUserId: "ai-user", outcome: "EXISTING", subscriptionsAdded: 1, subscriptionsInAi: 1 })]);
    });

    it("should record a user that could not be written as failed", async () => {
      // Arrange
      givenRun("MIGRATE", { scope: "INDIVIDUAL", query: VERIFIED_MEDIA });
      vi.mocked(writeMigratedUser).mockRejectedValue(new Error("database down"));

      // Act
      await runUserMigration(RUN_ID);

      // Assert
      expect(recordedUsers()).toEqual([expect.objectContaining({ outcome: "FAILED", reason: "WRITE_FAILED", aiUserId: null, subscriptionsSkipped: 2 })]);
    });

    it("should record a user whose user ID belongs to a different AI CaTH user as failed", async () => {
      // Arrange
      givenRun("DRY_RUN", { scope: "INDIVIDUAL", query: VERIFIED_MEDIA });
      vi.mocked(findExistingUsers).mockResolvedValue({ userIdByProvenanceId: new Map(), takenUserIds: new Set([VERIFIED_MEDIA]), detailsByUserId: new Map() });

      // Act
      await runUserMigration(RUN_ID);

      // Assert
      expect(recordedUsers()).toEqual([expect.objectContaining({ outcome: "FAILED", reason: "USER_ID_CONFLICT" })]);
    });

    describe("a user with only case subscriptions", () => {
      // Fixture user 0002: their only email court maps to a missing location, so OG CaTH's list types have no court to filter
      const CASE_ONLY = "e2e00000-0000-4000-8000-000000000002";
      const CASE_ONLY_PROVENANCE_ID = "E2E_MIGRATION_cft-professional";
      const LIST_FIELDS = ["listTypesAdded", "listLanguagesAdded", "listTypesRemoved", "listLanguagesRemoved"] as const;

      function givenExistingCaseOnlyUser(aiKeys: string[], preferences?: { listTypeIds: number[]; listLanguage: string[] }) {
        vi.mocked(findExistingUsers).mockResolvedValue({
          userIdByProvenanceId: new Map([[CASE_ONLY_PROVENANCE_ID, "ai-user"]]),
          takenUserIds: new Set(["ai-user"]),
          detailsByUserId: new Map([["ai-user", { email: "e2e-migration-cft@test.hmcts.net", firstName: "Casey", surname: "Professional", role: "VERIFIED" }]])
        });
        vi.mocked(findSubscriptionKeys).mockResolvedValue(new Map([["ai-user", new Set(aiKeys)]]));
        vi.mocked(findListTypePreferences).mockResolvedValue(new Map(preferences ? [["ai-user", preferences]] : []));
      }

      function recordedListFields() {
        const [user] = recordedUsers();
        return Object.fromEntries(LIST_FIELDS.map((field) => [field, user[field]]));
      }

      it("should not report a new case-only user as gaining list types in a dry run", async () => {
        // Arrange
        givenRun("DRY_RUN", { scope: "INDIVIDUAL", query: CASE_ONLY });

        // Act
        await runUserMigration(RUN_ID);

        // Assert
        expect(recordedUsers()).toEqual([
          expect.objectContaining({ outcome: "NEW", listTypesAdded: [], listLanguagesAdded: [], listTypesRemoved: [], listLanguagesRemoved: [] })
        ]);
      });

      it("should report the list types the write stored, not OG CaTH's, in a migration", async () => {
        // Arrange
        givenRun("MIGRATE", { scope: "INDIVIDUAL", query: CASE_ONLY });
        vi.mocked(writeMigratedUser).mockImplementation(async (plan) => ({
          kind: "written",
          userId: plan.user.userId,
          isUserCreated: true,
          subscriptionsCreated: plan.subscriptions.length,
          subscriptionsRemoved: 0,
          listTypes: { listTypeIds: [], listLanguage: [] }
        }));

        // Act
        await runUserMigration(RUN_ID);

        // Assert
        expect(vi.mocked(writeMigratedUser).mock.calls[0][0]).toEqual(expect.objectContaining({ listTypeIds: [11], listLanguage: ["ENGLISH", "WELSH"] }));
        expect(recordedUsers()).toEqual([expect.objectContaining({ outcome: "NEW", listTypesAdded: [], listLanguagesAdded: [] })]);
      });

      it("should report the same list type outcome in a dry run as in the migration that follows it", async () => {
        // Arrange
        givenExistingCaseOnlyUser(["LOCATION_ID|9002"], { listTypeIds: [11], listLanguage: ["ENGLISH"] });
        vi.mocked(writeMigratedUser).mockImplementation(async (plan) => ({
          kind: "written",
          userId: plan.existingUserId as string,
          isUserCreated: false,
          subscriptionsCreated: plan.subscriptions.length,
          subscriptionsRemoved: 1,
          listTypes: { listTypeIds: [], listLanguage: [] }
        }));
        givenRun("DRY_RUN", { scope: "INDIVIDUAL", query: CASE_ONLY });
        await runUserMigration(RUN_ID);
        const dryRun = recordedListFields();
        vi.mocked(recordRunUsers).mockClear();
        givenRun("MIGRATE", { scope: "INDIVIDUAL", query: CASE_ONLY });

        // Act
        await runUserMigration(RUN_ID);

        // Assert
        expect(dryRun).toEqual({ listTypesAdded: [], listLanguagesAdded: [], listTypesRemoved: ["CIVIL_DAILY_CAUSE_LIST"], listLanguagesRemoved: ["ENGLISH"] });
        expect(recordedListFields()).toEqual(dryRun);
      });

      it("should report an existing case-only user as unchanged on a re-run", async () => {
        // Arrange
        givenRun("DRY_RUN", { scope: "INDIVIDUAL", query: CASE_ONLY });
        givenExistingCaseOnlyUser(["CASE_NAME|E2E Smith v Jones"]);

        // Act
        await runUserMigration(RUN_ID);

        // Assert
        const [user] = recordedUsers();
        expect(user).toEqual(expect.objectContaining({ outcome: "EXISTING", subscriptionsAdded: 0, subscriptionsRemoved: 0 }));
        expect(isExistingUserChanged(user)).toBe(false);
      });

      it("should report the removal of an existing user's list types when the run removes their last court", async () => {
        // Arrange
        givenRun("DRY_RUN", { scope: "INDIVIDUAL", query: CASE_ONLY });
        givenExistingCaseOnlyUser(["LOCATION_ID|9002", "CASE_NAME|E2E Smith v Jones"], { listTypeIds: [11], listLanguage: ["ENGLISH"] });

        // Act
        await runUserMigration(RUN_ID);

        // Assert
        expect(recordedUsers()).toEqual([
          expect.objectContaining({
            subscriptionsRemoved: 1,
            listTypesAdded: [],
            listLanguagesAdded: [],
            listTypesRemoved: ["CIVIL_DAILY_CAUSE_LIST"],
            listLanguagesRemoved: ["ENGLISH"]
          })
        ]);
      });

      it("should keep reporting OG CaTH's list types in a dry run when the user keeps a court already in AI CaTH", async () => {
        // Arrange
        givenRun("DRY_RUN", { scope: "INDIVIDUAL", query: CASE_ONLY });
        givenExistingCaseOnlyUser(["LOCATION_ID|999999999"]);

        // Act
        await runUserMigration(RUN_ID);

        // Assert
        expect(recordedUsers()).toEqual([
          expect.objectContaining({ subscriptionsRemoved: 0, listTypesAdded: ["CIVIL_DAILY_CAUSE_LIST"], listLanguagesAdded: ["ENGLISH", "WELSH"] })
        ]);
      });
    });
  });

  it("should migrate all users, writing each mappable user once, with the same counts as the dry run", async () => {
    // Arrange
    givenRun("MIGRATE");

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(writeMigratedUser).toHaveBeenCalledTimes(6);
    expect(writeMigratedUser).toHaveBeenCalledWith(
      expect.objectContaining({
        user: expect.objectContaining({ userId: "e2e00000-0000-4000-8000-000000000001" }),
        existingUserId: undefined,
        listTypeIds: [11],
        listLanguage: ["ENGLISH"]
      })
    );
    expect(totals()).toEqual({ USER: { migrated: 6, skipped: 1, failed: 1 }, SUBSCRIPTION: { migrated: 7, skipped: 3, failed: 2 } });
    expect(incrementTallies).toHaveBeenCalledWith(RUN_ID, totals(), {
      USER: { THIRD_PARTY: 1 },
      SUBSCRIPTION: { THIRD_PARTY: 1, NON_EMAIL_CHANNEL: 1, USER_NOT_MIGRATED: 1 }
    });
    expectSkipReasonsToAddUp();
  });

  it("should skip every user and subscription already migrated when re-run, creating no duplicates", async () => {
    // Arrange
    givenRun("MIGRATE");
    await givenEveryMappableUserMigrated();

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(totals()).toEqual({ USER: { migrated: 0, skipped: 7, failed: 1 }, SUBSCRIPTION: { migrated: 0, skipped: 10, failed: 2 } });
    expect(recordedSkips()).toEqual({
      USER: { THIRD_PARTY: 1, ALREADY_IN_AI_CATH: 6 },
      SUBSCRIPTION: { ALREADY_IN_AI_CATH: 7, NON_EMAIL_CHANNEL: 1, THIRD_PARTY: 1, USER_NOT_MIGRATED: 1 }
    });
    expectSkipReasonsToAddUp();
    expect(vi.mocked(writeMigratedUser).mock.calls.every(([plan]) => plan.existingUserId && plan.subscriptions.length === 0)).toBe(true);
  });

  it("should migrate only users who last signed in within the date range", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "DATE_RANGE", lastSignedInFrom: "2026-01-15", lastSignedInTo: "2026-02-01" });

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(setSourceTotals).toHaveBeenCalledWith(RUN_ID, { USER: 3, SUBSCRIPTION: 4 });
    expect(totals()).toEqual({ USER: { migrated: 2, skipped: 1, failed: 0 }, SUBSCRIPTION: { migrated: 3, skipped: 1, failed: 0 } });
    expect(recordedSkips()).toEqual({ USER: { THIRD_PARTY: 1 }, SUBSCRIPTION: { THIRD_PARTY: 1 } });
    expectSkipReasonsToAddUp();
    expect(finishedWith()).toEqual({ status: "COMPLETED" });
  });

  it("should migrate an individual user found by user ID", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "INDIVIDUAL", query: "e2e00000-0000-4000-8000-000000000001" });

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(setSourceTotals).toHaveBeenCalledWith(RUN_ID, { USER: 1, SUBSCRIPTION: 2 });
    expect(writeMigratedUser).toHaveBeenCalledTimes(1);
    expect(totals().USER).toEqual({ migrated: 1, skipped: 0, failed: 0 });
    expect(totals().SUBSCRIPTION).toEqual({ migrated: 2, skipped: 0, failed: 0 });
    expect(recordedSkips()).toEqual({ USER: {}, SUBSCRIPTION: {} });
    expect(finishedWith()).toEqual({ status: "COMPLETED" });
  });

  it("should complete with nothing processed when the individual user is no longer in OG CaTH", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "INDIVIDUAL", query: "gone@example.com" });

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(setSourceTotals).toHaveBeenCalledWith(RUN_ID, { USER: 0, SUBSCRIPTION: 0 });
    expect(finishedWith()).toEqual({ status: "COMPLETED" });
  });

  it("should fail a user whose PIP user ID belongs to a different AI CaTH user, and write nothing for them", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "INDIVIDUAL", query: "e2e00000-0000-4000-8000-000000000001" });
    vi.mocked(findExistingUsers).mockResolvedValue({
      userIdByProvenanceId: new Map(),
      takenUserIds: new Set(["e2e00000-0000-4000-8000-000000000001"]),
      detailsByUserId: new Map()
    });

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(writeMigratedUser).not.toHaveBeenCalled();
    expect(recordedFailures()).toEqual([{ recordType: "USER", sourceId: "e2e00000-0000-4000-8000-000000000001", reason: "USER_ID_CONFLICT" }]);
    expect(totals()).toEqual({ USER: { migrated: 0, skipped: 0, failed: 1 }, SUBSCRIPTION: { migrated: 0, skipped: 2, failed: 0 } });
    expect(recordedSkips()).toEqual({ USER: {}, SUBSCRIPTION: { USER_NOT_MIGRATED: 2 } });
    expectSkipReasonsToAddUp();
  });

  it("should skip every subscription of a conflicting user as USER_NOT_MIGRATED, including ones that would skip or fail", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "INDIVIDUAL", query: "e2e00000-0000-4000-8000-000000000002" });
    vi.mocked(findExistingUsers).mockResolvedValue({
      userIdByProvenanceId: new Map(),
      takenUserIds: new Set(["e2e00000-0000-4000-8000-000000000002"]),
      detailsByUserId: new Map()
    });

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(totals()).toEqual({ USER: { migrated: 0, skipped: 0, failed: 1 }, SUBSCRIPTION: { migrated: 0, skipped: 3, failed: 0 } });
    expect(recordedSkips()).toEqual({ USER: {}, SUBSCRIPTION: { USER_NOT_MIGRATED: 3 } });
    expectSkipReasonsToAddUp();
  });

  it("should fail a user the database reports as a conflict while writing", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "INDIVIDUAL", query: "e2e00000-0000-4000-8000-000000000001" });
    vi.mocked(writeMigratedUser).mockResolvedValue({ kind: "user-id-conflict" });

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(recordedFailures()).toEqual([expect.objectContaining({ reason: "USER_ID_CONFLICT" })]);
    expect(recordedSkips()).toEqual({ USER: {}, SUBSCRIPTION: { USER_NOT_MIGRATED: 2 } });
    expectSkipReasonsToAddUp();
  });

  it("should skip as ALREADY_IN_AI_CATH a subscription that createMany did not create as a duplicate", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "INDIVIDUAL", query: "e2e00000-0000-4000-8000-000000000001" });
    vi.mocked(writeMigratedUser).mockResolvedValue({
      kind: "written",
      userId: "e2e00000-0000-4000-8000-000000000001",
      isUserCreated: true,
      subscriptionsCreated: 1,
      listTypes: { listTypeIds: [], listLanguage: [] }
    });

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(totals().SUBSCRIPTION).toEqual({ migrated: 1, skipped: 1, failed: 0 });
    expect(recordedSkips()).toEqual({ USER: {}, SUBSCRIPTION: { ALREADY_IN_AI_CATH: 1 } });
    expectSkipReasonsToAddUp();
  });

  it("should skip as ALREADY_IN_AI_CATH a user who signed in to AI CaTH during the run", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "INDIVIDUAL", query: "e2e00000-0000-4000-8000-000000000001" });
    vi.mocked(writeMigratedUser).mockResolvedValue({
      kind: "written",
      userId: "ai-user",
      isUserCreated: false,
      subscriptionsCreated: 2,
      listTypes: { listTypeIds: [], listLanguage: [] }
    });

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(totals()).toEqual({ USER: { migrated: 0, skipped: 1, failed: 0 }, SUBSCRIPTION: { migrated: 2, skipped: 0, failed: 0 } });
    expect(recordedSkips()).toEqual({ USER: { ALREADY_IN_AI_CATH: 1 }, SUBSCRIPTION: {} });
  });

  it("should skip as DUPLICATE_IN_OG_CATH a user's second subscription to the same search type and value", async () => {
    // Arrange
    givenRun("MIGRATE");
    givenSource([
      {
        userId: "7f1d6c1e-0000-4000-8000-000000000001",
        userProvenance: "PI_AAD",
        provenanceUserId: "b2c-1",
        email: "person@example.com",
        roles: "VERIFIED",
        subscriptions: [
          { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "9001" },
          { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "9001" }
        ]
      }
    ]);

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(vi.mocked(writeMigratedUser).mock.calls[0][0].subscriptions).toHaveLength(1);
    expect(totals().SUBSCRIPTION).toEqual({ migrated: 1, skipped: 1, failed: 0 });
    expect(recordedSkips()).toEqual({ USER: {}, SUBSCRIPTION: { DUPLICATE_IN_OG_CATH: 1 } });
    expectSkipReasonsToAddUp();
  });

  it("should record a user that cannot be written and carry on with the rest", async () => {
    // Arrange
    givenRun("MIGRATE");
    vi.mocked(writeMigratedUser).mockRejectedValueOnce(new Error("deadlock"));

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(writeMigratedUser).toHaveBeenCalledTimes(6);
    expect(recordedFailures()).toContainEqual({ recordType: "USER", sourceId: "e2e00000-0000-4000-8000-000000000001", reason: "WRITE_FAILED" });
    expect(totals().USER).toEqual({ migrated: 5, skipped: 1, failed: 2 });
    expect(recordedSkips()).toEqual({ USER: { THIRD_PARTY: 1 }, SUBSCRIPTION: { THIRD_PARTY: 1, NON_EMAIL_CHANNEL: 1, USER_NOT_MIGRATED: 3 } });
    expectSkipReasonsToAddUp();
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
  });

  it.each([
    { error: new PipUnavailableError("unreachable"), failureReason: "SOURCE_UNAVAILABLE" },
    { error: new PipUnavailableError("not-authorised"), failureReason: "SOURCE_UNAUTHORISED" },
    { error: new PipUnavailableError("unexpected-response"), failureReason: "UNEXPECTED_ERROR" },
    { error: new Error("boom"), failureReason: "UNEXPECTED_ERROR" }
  ])("should fail the run with $failureReason when fetching from OG CaTH throws $error.message", async ({ error, failureReason }) => {
    // Arrange
    givenRun("MIGRATE");
    vi.mocked(createUserSource).mockReturnValue({
      fetchUsers: async () => {
        throw error;
      }
    });

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason });
    expect(logRunFinished).toHaveBeenCalled();
    expect(writeMigratedUser).not.toHaveBeenCalled();
  });

  it("should fail as unavailable when the source is no longer configured", async () => {
    // Arrange
    givenRun("MIGRATE");
    vi.mocked(createUserSource).mockReturnValue(undefined);

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "SOURCE_UNAVAILABLE" });
  });

  it("should fail unexpectedly when the run's options cannot be read", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "NONSENSE" });

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "UNEXPECTED_ERROR" });
    expect(logRunFinished).toHaveBeenCalled();
  });

  it("should stop with THRESHOLD_EXCEEDED once too many users fail", async () => {
    // Arrange
    givenRun("MIGRATE");
    givenSource(superAdmins(250));

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(incrementTallies).toHaveBeenCalledTimes(1);
    expect(totals().USER).toEqual({ migrated: 0, skipped: 0, failed: 100 });
    expect(recordedSkips()).toEqual({ USER: {}, SUBSCRIPTION: {} });
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "THRESHOLD_EXCEEDED" });
  });

  it("should never stop a dry run on the threshold", async () => {
    // Arrange
    givenRun("DRY_RUN");
    givenSource(superAdmins(250));

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(incrementTallies).toHaveBeenCalledTimes(3);
    expect(totals().USER.failed).toBe(250);
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
  });

  it("should finish the current user, then stop as INTERRUPTED when the pod is asked to stop", async () => {
    // Arrange
    givenRun("MIGRATE");
    let stopping: Promise<void> | undefined;
    vi.mocked(writeMigratedUser).mockImplementationOnce(async (plan) => {
      stopping = stopActiveMigrationRuns();
      return {
        kind: "written",
        userId: plan.user.userId,
        isUserCreated: true,
        subscriptionsCreated: plan.subscriptions.length,
        listTypes: { listTypeIds: plan.listTypeIds, listLanguage: plan.listLanguage }
      };
    });

    // Act
    await runUserMigration(RUN_ID);
    await stopping;

    // Assert
    expect(writeMigratedUser).toHaveBeenCalledTimes(1);
    expect(totals().USER).toEqual({ migrated: 1, skipped: 0, failed: 0 });
    expectSkipReasonsToAddUp();
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "INTERRUPTED" });
  });

  it("should complete, not interrupt, a run asked to stop after its last user", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "INDIVIDUAL", query: "e2e00000-0000-4000-8000-000000000001" });
    let stopping: Promise<void> | undefined;
    vi.mocked(writeMigratedUser).mockImplementationOnce(async (plan) => {
      stopping = stopActiveMigrationRuns();
      return {
        kind: "written",
        userId: plan.user.userId,
        isUserCreated: true,
        subscriptionsCreated: plan.subscriptions.length,
        listTypes: { listTypeIds: plan.listTypeIds, listLanguage: plan.listLanguage }
      };
    });

    // Act
    await runUserMigration(RUN_ID);
    await stopping;

    // Assert
    expect(finishedWith()).toEqual({ status: "COMPLETED" });
  });

  it("should stop as INTERRUPTED and write nothing when the run lost its lock during the fetch", async () => {
    // Arrange
    givenRun("MIGRATE");
    vi.mocked(recordHeartbeat).mockResolvedValueOnce(false);

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(setSourceTotals).not.toHaveBeenCalled();
    expect(writeMigratedUser).not.toHaveBeenCalled();
    expect(incrementTallies).not.toHaveBeenCalled();
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "INTERRUPTED" });
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).toContain(`Migrate users run lost its lock and stopped: runId=${RUN_ID}`);
  });

  it("should stop before the next batch when the run lost its lock between batches", async () => {
    // Arrange
    givenRun("DRY_RUN");
    givenSource(superAdmins(250));
    vi.mocked(recordHeartbeat).mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(incrementTallies).toHaveBeenCalledTimes(1);
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "INTERRUPTED" });
  });

  it("should not write a second completion audit when the run was already recovered elsewhere", async () => {
    // Arrange
    givenRun("DRY_RUN");
    vi.mocked(finishRun).mockResolvedValue(false);

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    expect(logRunFinished).not.toHaveBeenCalled();
  });

  it("should log the outcome with run ID, status and counts but no email", async () => {
    // Arrange
    givenRun("DRY_RUN");

    // Act
    await runUserMigration(RUN_ID);

    // Assert
    const logged = JSON.stringify(consoleErrorSpy.mock.calls);
    expect(logged).toContain(`runId=${RUN_ID}`);
    expect(logged).toContain("status=COMPLETED_WITH_ERRORS");
    expect(logged).not.toContain("@test.hmcts.net");
  });

  it("should not throw when the run cannot be finished", async () => {
    // Arrange
    givenRun("DRY_RUN");
    vi.mocked(finishRun).mockRejectedValue(new Error("db down"));

    // Act & Assert
    await expect(runUserMigration(RUN_ID)).resolves.toBeUndefined();
  });
});

describe("runUserMigration skip reasons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.mocked(createUserSource).mockReturnValue(createFixtureUserSource());
    vi.mocked(loadReferenceData).mockResolvedValue(REFERENCE);
    vi.mocked(finishRun).mockResolvedValue(true);
    nothingExists();
    vi.mocked(writeMigratedUser).mockImplementation(async (plan) => ({
      kind: "written",
      userId: plan.user.userId,
      isUserCreated: !plan.existingUserId,
      subscriptionsCreated: plan.subscriptions.length,
      listTypes: { listTypeIds: plan.listTypeIds, listLanguage: plan.listLanguage }
    }));
  });

  const SCENARIOS = [
    { name: "the fixture source", arrange: async () => {} },
    { name: "a re-run", arrange: givenEveryMappableUserMigrated },
    {
      name: "a partial createMany",
      arrange: async () => {
        vi.mocked(writeMigratedUser).mockImplementation(async (plan) => ({
          kind: "written",
          userId: plan.user.userId,
          isUserCreated: !plan.existingUserId,
          subscriptionsCreated: Math.max(0, plan.subscriptions.length - 1),
          listTypes: { listTypeIds: plan.listTypeIds, listLanguage: plan.listLanguage }
        }));
      }
    },
    {
      name: "users failing to write",
      arrange: async () => {
        vi.mocked(writeMigratedUser).mockRejectedValue(new Error("deadlock"));
      }
    },
    {
      name: "a user ID conflict",
      arrange: async () => {
        vi.mocked(findExistingUsers).mockResolvedValue({
          userIdByProvenanceId: new Map(),
          takenUserIds: new Set(["e2e00000-0000-4000-8000-000000000002"]),
          detailsByUserId: new Map()
        });
      }
    },
    { name: "a large batch of failing users", arrange: async () => givenSource(superAdmins(250)) }
  ];

  it.each(["DRY_RUN", "MIGRATE"].flatMap((mode) => SCENARIOS.map((scenario) => ({ mode, ...scenario }))))(
    "should record skip reasons adding up to the skipped tallies for a $mode run of $name",
    async ({ mode, arrange }) => {
      // Arrange
      givenRun(mode);
      await arrange();

      // Act
      await runUserMigration(RUN_ID);

      // Assert
      expect(incrementTallies).toHaveBeenCalled();
      expectSkipReasonsToAddUp();
      expect(recordedTallies()).toEqual(totals());
    }
  );
});

describe("startUserMigration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.mocked(findRunById).mockResolvedValue(null);
    vi.mocked(finishRun).mockResolvedValue(true);
  });

  it("should take the lock for a users run and start it without waiting", async () => {
    // Arrange
    vi.mocked(acquireRun).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

    // Act
    const result = await startUserMigration({ mode: "DRY_RUN", options: { scope: "ALL" }, actor: ACTOR });

    // Assert
    expect(result).toEqual({ kind: "acquired", runId: RUN_ID });
    expect(acquireRun).toHaveBeenCalledWith({ area: "USERS", mode: "DRY_RUN", options: { scope: "ALL" }, recordTypes: ["USER", "SUBSCRIPTION"], actor: ACTOR });
    await vi.waitFor(() => expect(finishRun).toHaveBeenCalled());
  });

  it("should start nothing when a migration is already running", async () => {
    // Arrange
    vi.mocked(acquireRun).mockResolvedValue({ kind: "already-running", activeRun: null });

    // Act
    const result = await startUserMigration({ mode: "MIGRATE", options: { scope: "ALL" }, actor: ACTOR });

    // Assert
    expect(result).toEqual({ kind: "already-running", activeRun: null });
    expect(findRunById).not.toHaveBeenCalled();
  });
});
