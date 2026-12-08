import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "../locales/cy.js";
import { en } from "../locales/en.js";
import { findFailureSections } from "../run/failure-sections.js";
import { countRunUsers, findAllFailures, findRecentRuns, findRunById, findRunUsers } from "../run/run-queries.js";
import {
  buildUserMigrationFailureCsv,
  buildUserMigrationWorkbook,
  findMigratableDryRunOptions,
  findRecentUserRuns,
  getUserMigrationRun,
  toUserRunView
} from "./run-report.js";
import { buildUserRunWorkbook } from "./run-workbook.js";

vi.mock("../run/run-queries.js", () => ({
  countRunUsers: vi.fn(async () => 0),
  findAllFailures: vi.fn(),
  findRecentRuns: vi.fn(),
  findRunById: vi.fn(),
  findRunUsers: vi.fn(async () => [])
}));

vi.mock("../run/failure-sections.js", () => ({ findFailureSections: vi.fn() }));
vi.mock("./run-workbook.js", () => ({ buildUserRunWorkbook: vi.fn() }));

vi.mock("./user-migration.js", () => ({ USER_MIGRATION_AREA: "USERS" }));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const FAILURE = { recordType: "SUBSCRIPTION", sourceId: "LOCATION_ID:9999", parentSourceId: "user-2", reason: "LOCATION_NOT_FOUND", detail: null };
const ROLE_FAILURE = { recordType: "USER", sourceId: "user-5", parentSourceId: null, reason: "UNMAPPED_ROLE", detail: "role INTERNAL_SUPER_ADMIN_CTSC" };

function buildSection(reason: string, overrides = {}) {
  return { reason, total: 1, page: 1, totalPages: 1, hasDetail: false, isExpanded: false, failures: [], ...overrides };
}

function buildRun(overrides = {}) {
  return {
    runId: RUN_ID,
    area: "USERS",
    mode: "DRY_RUN",
    options: { scope: "ALL" },
    status: "COMPLETED_WITH_ERRORS",
    failureReason: null,
    startedAt: new Date("2026-11-30T10:00:00Z"),
    finishedAt: new Date("2026-11-30T10:01:00Z"),
    triggerType: "MANUAL",
    startedByEmail: "admin@example.com",
    tallies: [
      { recordType: "SUBSCRIPTION", sourceTotal: 12, migrated: 7, skipped: 3, failed: 2 },
      { recordType: "USER", sourceTotal: 8, migrated: 6, skipped: 1, failed: 1 }
    ],
    skips: [
      { recordType: "SUBSCRIPTION", reason: "USER_NOT_MIGRATED", count: 1 },
      { recordType: "SUBSCRIPTION", reason: "NON_EMAIL_CHANNEL", count: 1 },
      { recordType: "SUBSCRIPTION", reason: "THIRD_PARTY", count: 1 },
      { recordType: "USER", reason: "THIRD_PARTY", count: 1 }
    ],
    ...overrides
  } as never;
}

describe("run-report", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should list the 20 most recent migrations and dry runs of users", async () => {
    // Act
    await findRecentUserRuns();

    // Assert
    expect(findRecentRuns).toHaveBeenCalledWith("USERS", { modes: ["MIGRATE", "DRY_RUN"], take: 20 });
  });

  describe("getUserMigrationRun", () => {
    it("should return the run, its user count, its failure total and a labelled section per reason", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun());
      vi.mocked(countRunUsers).mockResolvedValueOnce(3);
      vi.mocked(findRunUsers).mockResolvedValueOnce([]);
      vi.mocked(findFailureSections).mockResolvedValue([
        buildSection("UNMAPPED_ROLE", { total: 1, hasDetail: true, failures: [ROLE_FAILURE] }),
        buildSection("LOCATION_NOT_FOUND", { total: 51, page: 2, totalPages: 2, isExpanded: true, failures: [FAILURE] })
      ]);

      // Act
      const report = await getUserMigrationRun(RUN_ID, { reason: "LOCATION_NOT_FOUND", page: 2 }, 50, en);

      // Assert
      expect(countRunUsers).toHaveBeenCalledWith(RUN_ID);
      expect(report).toEqual({
        run: buildRun(),
        userCount: 3,
        existingUserChanges: { usersChanged: 0, detailsUpdated: 0, subscriptionsAdded: 0, subscriptionsRemoved: 0, listPreferencesChanged: 0 },
        totalFailures: 52,
        failureSections: [
          {
            reason: "UNMAPPED_ROLE",
            label: en.failureReasons.UNMAPPED_ROLE,
            total: 1,
            page: 1,
            totalPages: 1,
            hasDetail: true,
            isExpanded: false,
            rows: [
              {
                ogUserId: "user-5",
                recordType: "User",
                searchType: "",
                searchValue: "",
                reason: en.failureReasons.UNMAPPED_ROLE,
                detail: "role INTERNAL_SUPER_ADMIN_CTSC"
              }
            ]
          },
          {
            reason: "LOCATION_NOT_FOUND",
            label: en.failureReasons.LOCATION_NOT_FOUND,
            total: 51,
            page: 2,
            totalPages: 2,
            hasDetail: false,
            isExpanded: true,
            rows: [
              {
                ogUserId: "user-2",
                recordType: "Subscription",
                searchType: "LOCATION_ID",
                searchValue: "9999",
                reason: en.failureReasons.LOCATION_NOT_FOUND,
                detail: ""
              }
            ]
          }
        ]
      });
    });

    it("should sum what the run changes for its existing users to match OG CaTH", async () => {
      // Arrange
      const existing = (overrides = {}) => ({
        differingFields: [],
        subscriptionsAdded: 0,
        subscriptionsRemoved: 0,
        listTypesAdded: [],
        listTypesRemoved: [],
        listLanguagesAdded: [],
        listLanguagesRemoved: [],
        ...overrides
      });
      vi.mocked(findRunById).mockResolvedValue(buildRun());
      vi.mocked(findFailureSections).mockResolvedValue([]);
      vi.mocked(findRunUsers).mockResolvedValueOnce([
        existing({ differingFields: ["ROLE"], subscriptionsRemoved: 2 }),
        existing({ differingFields: ["EMAIL"], subscriptionsAdded: 1, listLanguagesRemoved: ["WELSH"] }),
        existing({ differingFields: ["EMAIL"] }),
        existing({ subscriptionsRemoved: 1, listTypesAdded: ["CIVIL_DAILY_CAUSE_LIST"] })
      ] as never);

      // Act
      const report = await getUserMigrationRun(RUN_ID, { page: 1 }, 50, en);

      // Assert
      expect(findRunUsers).toHaveBeenCalledWith(RUN_ID, { outcome: "EXISTING" });
      expect(report?.existingUserChanges).toEqual({
        usersChanged: 3,
        detailsUpdated: 1,
        subscriptionsAdded: 1,
        subscriptionsRemoved: 3,
        listPreferencesChanged: 2
      });
    });

    it("should order the sections by the failure reason labels and pass the requested reason and page", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun());
      vi.mocked(findFailureSections).mockResolvedValue([]);

      // Act
      const report = await getUserMigrationRun(RUN_ID, { reason: "UNMAPPED_ROLE", page: 3 }, 50, en);

      // Assert
      expect(findFailureSections).toHaveBeenCalledWith(RUN_ID, {
        reasonOrder: Object.keys(en.failureReasons),
        reason: "UNMAPPED_ROLE",
        page: 3,
        pageSize: 50
      });
      expect(report).toEqual(expect.objectContaining({ run: buildRun(), userCount: 0, totalFailures: 0, failureSections: [] }));
    });

    it("should label a reason it has no label for by its code, and use Welsh labels for Welsh", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun());
      vi.mocked(findFailureSections).mockResolvedValue([
        buildSection("LOCATION_NOT_FOUND", { failures: [FAILURE] }),
        buildSection("NEW_REASON", { failures: [{ ...FAILURE, reason: "NEW_REASON" }] })
      ]);

      // Act
      const report = await getUserMigrationRun(RUN_ID, { page: 1 }, 50, cy);

      // Assert
      expect(report?.failureSections.map((section) => section.label)).toEqual([cy.failureReasons.LOCATION_NOT_FOUND, "NEW_REASON"]);
      expect(report?.failureSections[0].rows[0].recordType).toBe(cy.recordTypes.SUBSCRIPTION);
    });

    it("should not look up an ID that is not a UUID", async () => {
      expect(await getUserMigrationRun("../etc", { page: 1 }, 50, en)).toBeUndefined();
      expect(findRunById).not.toHaveBeenCalled();
      expect(findFailureSections).not.toHaveBeenCalled();
    });

    it.each([null, buildRun({ area: "PUBLICATIONS" })])("should return nothing for a missing or other-area run", async (run) => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(run);

      // Act & Assert
      expect(await getUserMigrationRun(RUN_ID, { page: 1 }, 50, en)).toBeUndefined();
      expect(findFailureSections).not.toHaveBeenCalled();
    });
  });

  describe("buildUserMigrationFailureCsv", () => {
    it("should build the CSV of every failure in the run", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun());
      vi.mocked(findAllFailures).mockResolvedValue([FAILURE]);

      // Act
      const csv = await buildUserMigrationFailureCsv(RUN_ID, en);

      // Assert
      expect(findAllFailures).toHaveBeenCalledWith(RUN_ID, undefined);
      expect(csv?.split("\r\n")[0]).toBe("OG CaTH user ID,Record type,Search type,Search value,Reason,Detail");
      expect(csv).toContain("user-2,Subscription,LOCATION_ID,9999,Location does not exist in AI CaTH,");
    });

    it("should build the CSV of one reason's failures with the same columns", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun());
      vi.mocked(findAllFailures).mockResolvedValue([FAILURE]);

      // Act
      const csv = await buildUserMigrationFailureCsv(RUN_ID, en, "LOCATION_NOT_FOUND");

      // Assert
      expect(findAllFailures).toHaveBeenCalledWith(RUN_ID, "LOCATION_NOT_FOUND");
      expect(csv?.split("\r\n")).toEqual([
        "OG CaTH user ID,Record type,Search type,Search value,Reason,Detail",
        "user-2,Subscription,LOCATION_ID,9999,Location does not exist in AI CaTH,"
      ]);
    });

    it("should return nothing for a reason with no failures in the run", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun());
      vi.mocked(findAllFailures).mockResolvedValue([]);

      // Act & Assert
      expect(await buildUserMigrationFailureCsv(RUN_ID, en, "WRITE_FAILED")).toBeUndefined();
    });

    it("should return nothing for an unknown run", async () => {
      expect(await buildUserMigrationFailureCsv("not-a-uuid", en)).toBeUndefined();
      vi.mocked(findRunById).mockResolvedValue(null);
      expect(await buildUserMigrationFailureCsv(RUN_ID, en)).toBeUndefined();
    });
  });

  describe("toUserRunView", () => {
    it("should say a scheduled run was started by the schedule, not by its null email", () => {
      // Act
      const view = toUserRunView(buildRun({ mode: "MIGRATE", triggerType: "SCHEDULED", startedByEmail: null }), en);

      // Assert
      expect(view).toMatchObject({ isScheduled: true, startedByEmail: null, startedByText: en.triggers.SCHEDULED });
    });

    it("should say Scheduled in Welsh for a scheduled run in the cy locale", () => {
      expect(toUserRunView(buildRun({ triggerType: "SCHEDULED", startedByEmail: null }), cy).startedByText).toBe(cy.triggers.SCHEDULED);
    });

    it("should label the run, tag its status and order the tallies users first", () => {
      expect(toUserRunView(buildRun(), en)).toEqual({
        runId: RUN_ID,
        startedAt: "30 November 2026 at 10:00",
        finishedAt: "30 November 2026 at 10:01",
        startedByEmail: "admin@example.com",
        isScheduled: false,
        startedByText: "admin@example.com",
        modeText: "Dry run",
        isDryRun: true,
        isInProgress: false,
        statusTag: { text: "Completed with errors", classes: "govuk-tag--orange" },
        reasonText: undefined,
        optionsText: "All users",
        tallies: [
          { recordType: "User", sourceTotal: 8, migrated: 6, skipped: 1, failed: 1 },
          { recordType: "Subscription", sourceTotal: 12, migrated: 7, skipped: 3, failed: 2 }
        ],
        skipReasons: [
          { reason: en.skipReasons.THIRD_PARTY, users: 1, subscriptions: 1 },
          { reason: en.skipReasons.NON_EMAIL_CHANNEL, users: 0, subscriptions: 1 },
          { reason: en.skipReasons.USER_NOT_MIGRATED, users: 0, subscriptions: 1 }
        ],
        canStartMigration: true
      });
    });

    it.each([
      { mode: "DRY_RUN", status: "COMPLETED", canStartMigration: true },
      { mode: "DRY_RUN", status: "COMPLETED_WITH_ERRORS", canStartMigration: true },
      { mode: "DRY_RUN", status: "IN_PROGRESS", canStartMigration: false },
      { mode: "DRY_RUN", status: "FAILED", canStartMigration: false },
      { mode: "MIGRATE", status: "COMPLETED", canStartMigration: false }
    ])("should offer to start a migration from a $status $mode run: $canStartMigration", ({ mode, status, canStartMigration }) => {
      expect(toUserRunView(buildRun({ mode, status }), en).canStartMigration).toBe(canStartMigration);
    });

    it("should list every skip reason in a fixed order, leaving out reasons with nothing skipped", () => {
      // Arrange
      const skips = [
        { recordType: "SUBSCRIPTION", reason: "USER_NOT_MIGRATED", count: 2 },
        { recordType: "SUBSCRIPTION", reason: "DUPLICATE_IN_OG_CATH", count: 4 },
        { recordType: "SUBSCRIPTION", reason: "NON_EMAIL_CHANNEL", count: 4 },
        { recordType: "SUBSCRIPTION", reason: "ALREADY_IN_AI_CATH", count: 30 },
        { recordType: "USER", reason: "ALREADY_IN_AI_CATH", count: 2 },
        { recordType: "USER", reason: "THIRD_PARTY", count: 643 },
        { recordType: "SUBSCRIPTION", reason: "THIRD_PARTY", count: 5 },
        { recordType: "USER", reason: "NON_EMAIL_CHANNEL", count: 0 }
      ];

      // Act
      const view = toUserRunView(buildRun({ skips }), en);

      // Assert
      expect(view.skipReasons).toEqual([
        { reason: "Third-party account (not migrated, managed separately)", users: 643, subscriptions: 5 },
        { reason: "Already in AI CaTH", users: 2, subscriptions: 30 },
        { reason: "Non-email channel (API_COURTEL)", users: 0, subscriptions: 4 },
        { reason: "Duplicate in OG CaTH", users: 0, subscriptions: 4 },
        { reason: "User was not migrated", users: 0, subscriptions: 2 }
      ]);
    });

    it("should list no skip reasons when nothing was skipped", () => {
      expect(toUserRunView(buildRun({ skips: [{ recordType: "USER", reason: "THIRD_PARTY", count: 0 }] }), en).skipReasons).toEqual([]);
    });

    it("should list a skip reason it has no label for last, by its code", () => {
      // Act
      const view = toUserRunView(
        buildRun({
          skips: [
            { recordType: "USER", reason: "NEW_REASON", count: 1 },
            { recordType: "USER", reason: "THIRD_PARTY", count: 1 }
          ]
        }),
        en
      );

      // Assert
      expect(view.skipReasons.map((row) => row.reason)).toEqual([en.skipReasons.THIRD_PARTY, "NEW_REASON"]);
    });

    it.each([
      { status: "COMPLETED", classes: "govuk-tag--green" },
      { status: "IN_PROGRESS", classes: "govuk-tag--blue" },
      { status: "FAILED", classes: "govuk-tag--red" },
      { status: "COMPLETED_WITH_ERRORS", classes: "govuk-tag--orange" }
    ])("should tag $status with $classes", ({ status, classes }) => {
      expect(toUserRunView(buildRun({ status }), en).statusTag.classes).toBe(classes);
    });

    it("should show why a failed run stopped, and an unfinished run's empty tallies", () => {
      // Act
      const view = toUserRunView(buildRun({ status: "FAILED", failureReason: "THRESHOLD_EXCEEDED", finishedAt: null, tallies: [] }), en);

      // Assert
      expect(view.reasonText).toBe("Stopped: too many failures");
      expect(view.finishedAt).toBeUndefined();
      expect(view.tallies[0]).toEqual({ recordType: "User", sourceTotal: undefined, migrated: 0, skipped: 0, failed: 0 });
    });

    it("should describe a date range and an individual user", () => {
      expect(toUserRunView(buildRun({ options: { scope: "DATE_RANGE", lastSignedInFrom: "2026-01-01", lastSignedInTo: "2026-02-01" } }), en).optionsText).toBe(
        "Users who last signed in between dates: 1 January 2026 to 1 February 2026"
      );
      expect(toUserRunView(buildRun({ options: { scope: "INDIVIDUAL", query: "a@b.com" } }), en).optionsText).toBe("Individual user: a@b.com");
      expect(toUserRunView(buildRun({ options: {} }), en).optionsText).toBe("");
    });

    it("should use Welsh labels for the Welsh locale", () => {
      expect(toUserRunView(buildRun({ mode: "MIGRATE", status: "COMPLETED" }), cy)).toEqual(
        expect.objectContaining({ modeText: cy.modes.MIGRATE, isDryRun: false, statusTag: { text: cy.statuses.COMPLETED, classes: "govuk-tag--green" } })
      );
      expect(toUserRunView(buildRun(), cy).skipReasons[0].reason).toBe(cy.skipReasons.THIRD_PARTY);
    });

    it("should fall back to codes and a grey tag for values it does not know", () => {
      expect(toUserRunView(buildRun({ mode: "OTHER", status: "QUEUED", failureReason: "NEW_REASON" }), en)).toEqual(
        expect.objectContaining({ modeText: "OTHER", statusTag: { text: "QUEUED", classes: "govuk-tag--grey" }, reasonText: "NEW_REASON" })
      );
    });
  });

  describe("buildUserMigrationWorkbook", () => {
    const RUN_USER = {
      ogUserId: "pip-1",
      aiUserId: "pip-1",
      userProvenance: "PI_AAD",
      role: "VERIFIED",
      outcome: "NEW",
      reason: null,
      differingFields: [],
      subscriptionsAdded: 1,
      subscriptionsInAi: 0,
      subscriptionsSkipped: 0,
      subscriptionsFailed: 0,
      listTypesAdded: [],
      listLanguagesAdded: [],
      listTypesFailed: 0
    };

    it("should build the workbook from the run's users, as a dry run for a dry run", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue({ ...buildRun(), mode: "DRY_RUN" });
      vi.mocked(findRunUsers).mockResolvedValue([RUN_USER]);
      vi.mocked(buildUserRunWorkbook).mockResolvedValue(Buffer.from("xlsx"));

      // Act
      const workbook = await buildUserMigrationWorkbook(RUN_ID, cy);

      // Assert
      expect(workbook).toEqual(Buffer.from("xlsx"));
      expect(buildUserRunWorkbook).toHaveBeenCalledWith([RUN_USER], { isDryRun: true }, cy);
    });

    it("should build a migration's workbook as not a dry run", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue({ ...buildRun(), mode: "MIGRATE" });
      vi.mocked(findRunUsers).mockResolvedValue([RUN_USER]);

      // Act
      await buildUserMigrationWorkbook(RUN_ID, en);

      // Assert
      expect(buildUserRunWorkbook).toHaveBeenCalledWith([RUN_USER], { isDryRun: false }, en);
    });

    it("should not build a workbook for a run with no users recorded", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun());
      vi.mocked(findRunUsers).mockResolvedValue([]);

      // Act
      const workbook = await buildUserMigrationWorkbook(RUN_ID, en);

      // Assert
      expect(workbook).toBeUndefined();
      expect(buildUserRunWorkbook).not.toHaveBeenCalled();
    });

    it("should not build a workbook for another area's run or an invalid run ID", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue({ ...buildRun(), area: "PUBLICATIONS" });

      // Act
      const otherArea = await buildUserMigrationWorkbook(RUN_ID, en);
      const invalidId = await buildUserMigrationWorkbook("not-a-uuid", en);

      // Assert
      expect(otherArea).toBeUndefined();
      expect(invalidId).toBeUndefined();
      expect(findRunUsers).not.toHaveBeenCalled();
    });
  });

  describe("findMigratableDryRunOptions", () => {
    it("should return a finished dry run's options", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(
        buildRun({ status: "COMPLETED", options: { scope: "DATE_RANGE", lastSignedInFrom: "2026-01-01", lastSignedInTo: "2026-06-30" } })
      );

      // Act
      const options = await findMigratableDryRunOptions(RUN_ID);

      // Assert
      expect(findRunById).toHaveBeenCalledWith(RUN_ID);
      expect(options).toEqual({ scope: "DATE_RANGE", lastSignedInFrom: "2026-01-01", lastSignedInTo: "2026-06-30" });
    });

    it.each([
      { case: "a dry run still in progress", run: { status: "IN_PROGRESS" } },
      { case: "a dry run that failed", run: { status: "FAILED" } },
      { case: "a migration", run: { mode: "MIGRATE", status: "COMPLETED" } },
      { case: "another area's run", run: { area: "PUBLICATIONS" } },
      { case: "a run whose options cannot be read", run: { options: { scope: "NOT_A_SCOPE" } } }
    ])("should return nothing for $case", async ({ run }) => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun(run));

      // Act
      const options = await findMigratableDryRunOptions(RUN_ID);

      // Assert
      expect(options).toBeUndefined();
    });

    it("should not look up an invalid run ID", async () => {
      // Act
      const options = await findMigratableDryRunOptions("not-a-uuid");

      // Assert
      expect(options).toBeUndefined();
      expect(findRunById).not.toHaveBeenCalled();
    });
  });
});
