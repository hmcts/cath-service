import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "../locales/cy.js";
import { en } from "../locales/en.js";
import { findAllFailures, findFailuresPage, findRecentRuns, findRunById } from "../run/run-queries.js";
import { buildUserMigrationFailureCsv, findRecentUserRuns, getUserMigrationRun, toFailureRows, toUserRunView } from "./run-report.js";

vi.mock("../run/run-queries.js", () => ({
  findAllFailures: vi.fn(),
  findFailuresPage: vi.fn(),
  findRecentRuns: vi.fn(),
  findRunById: vi.fn()
}));

vi.mock("./user-migration.js", () => ({ USER_MIGRATION_AREA: "USERS" }));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const FAILURE = { recordType: "SUBSCRIPTION", sourceId: "LOCATION_ID:9999", parentSourceId: "user-2", reason: "LOCATION_NOT_FOUND", detail: null };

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
    it("should return the run and a page of its failures", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun());
      vi.mocked(findFailuresPage).mockResolvedValue({ failures: [FAILURE], total: 51 });

      // Act
      const report = await getUserMigrationRun(RUN_ID, 2, 50);

      // Assert
      expect(findFailuresPage).toHaveBeenCalledWith(RUN_ID, 2, 50);
      expect(report).toEqual({ run: buildRun(), failures: [FAILURE], totalFailures: 51 });
    });

    it("should not look up an ID that is not a UUID", async () => {
      expect(await getUserMigrationRun("../etc", 1, 50)).toBeUndefined();
      expect(findRunById).not.toHaveBeenCalled();
    });

    it.each([null, buildRun({ area: "PUBLICATIONS" })])("should return nothing for a missing or other-area run", async (run) => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(run);

      // Act & Assert
      expect(await getUserMigrationRun(RUN_ID, 1, 50)).toBeUndefined();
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
      expect(csv).toContain("user-2,Subscription,LOCATION_ID,9999");
    });

    it("should return nothing for an unknown run", async () => {
      expect(await buildUserMigrationFailureCsv("not-a-uuid", en)).toBeUndefined();
      vi.mocked(findRunById).mockResolvedValue(null);
      expect(await buildUserMigrationFailureCsv(RUN_ID, en)).toBeUndefined();
    });
  });

  describe("toUserRunView", () => {
    it("should label the run, tag its status and order the tallies users first", () => {
      expect(toUserRunView(buildRun(), en)).toEqual({
        runId: RUN_ID,
        startedAt: "30 November 2026 at 10:00",
        finishedAt: "30 November 2026 at 10:01",
        startedByEmail: "admin@example.com",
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
        ]
      });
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

  it("should turn the report's failures into rows", () => {
    expect(toFailureRows({ run: buildRun(), failures: [FAILURE], totalFailures: 1 }, en)).toEqual([
      {
        ogUserId: "user-2",
        recordType: "Subscription",
        searchType: "LOCATION_ID",
        searchValue: "9999",
        reason: en.failureReasons.LOCATION_NOT_FOUND,
        detail: ""
      }
    ]);
  });
});
