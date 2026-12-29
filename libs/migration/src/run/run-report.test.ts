import { beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "../locales/en.js";
import { REVERSE_USERS_AREA } from "../reverse-users/area.js";
import { findFailureSections } from "./failure-sections.js";
import { findAllFailures, findRecentRuns, findRunById } from "./run-queries.js";
import { buildAreaFailureCsv, findRecentAreaRuns, getAreaRunReport, toAreaRunView } from "./run-report.js";

vi.mock("./run-queries.js", () => ({ findAllFailures: vi.fn(), findRecentRuns: vi.fn(), findRunById: vi.fn() }));
vi.mock("./failure-sections.js", () => ({ findFailureSections: vi.fn() }));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const AI_USER_ID = "a1000000-0000-4000-8000-000000000001";

function buildRun(overrides = {}) {
  return {
    runId: RUN_ID,
    area: "REVERSE_USERS",
    mode: "DRY_RUN",
    options: { scope: "DATE_RANGE", changedFrom: "2001-01-01", changedTo: "2001-01-31" },
    status: "COMPLETED_WITH_ERRORS",
    failureReason: null,
    startedAt: new Date("2026-12-01T10:00:00Z"),
    finishedAt: null,
    startedByEmail: "admin@example.com",
    tallies: [{ recordType: "USER", sourceTotal: 5, migrated: 2, skipped: 3, failed: 0 }],
    skips: [
      { recordType: "SUBSCRIPTION", reason: "ALREADY_IN_OG_CATH", count: 2 },
      { recordType: "USER", reason: "ADMIN_ACCOUNT", count: 1 },
      { recordType: "USER", reason: "SOMETHING_NEW", count: 1 }
    ],
    ...overrides
  } as never;
}

describe("run-report for the reverse users area", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should list the area's 20 most recent migrations and dry runs", async () => {
    // Act
    await findRecentAreaRuns(REVERSE_USERS_AREA);

    // Assert
    expect(findRecentRuns).toHaveBeenCalledWith("REVERSE_USERS", { modes: ["MIGRATE", "DRY_RUN"], take: 20 });
  });

  it("should build the run view with the reverse options, Dry run flag and skip reasons in the area's order", () => {
    // Act
    const view = toAreaRunView(REVERSE_USERS_AREA, buildRun(), en);

    // Assert
    expect(view).toMatchObject({
      isDryRun: true,
      modeText: "Dry run",
      optionsText: "Records created or changed between dates: 1 January 2001 to 31 January 2001",
      statusTag: { text: "Completed with errors", classes: "govuk-tag--orange" },
      tallies: [
        { recordType: "User", sourceTotal: 5, migrated: 2, skipped: 3, failed: 0 },
        { recordType: "Subscription", sourceTotal: undefined, migrated: 0, skipped: 0, failed: 0 }
      ],
      skipReasons: [
        { reason: "Admin account (created by OG CaTH at sign-in)", users: 1, subscriptions: 0 },
        { reason: "Already in OG CaTH and unchanged", users: 0, subscriptions: 2 },
        { reason: "SOMETHING_NEW", users: 1, subscriptions: 0 }
      ]
    });
  });

  it("should label failure sections with the reverse reasons, in the area's order", async () => {
    // Arrange
    vi.mocked(findRunById).mockResolvedValue(buildRun());
    vi.mocked(findFailureSections).mockResolvedValue([
      {
        reason: "REJECTED_BY_OG_CATH",
        total: 1,
        page: 1,
        totalPages: 1,
        hasDetail: true,
        isExpanded: false,
        failures: [
          { recordType: "SUBSCRIPTION", sourceId: "CASE_NUMBER:E2E-REJECT-1", parentSourceId: AI_USER_ID, reason: "REJECTED_BY_OG_CATH", detail: "HTTP 400" }
        ]
      }
    ]);

    // Act
    const report = await getAreaRunReport(REVERSE_USERS_AREA, RUN_ID, { page: 1 }, 50, en);

    // Assert
    expect(findFailureSections).toHaveBeenCalledWith(RUN_ID, expect.objectContaining({ reasonOrder: REVERSE_USERS_AREA.failureReasonOrder }));
    expect(report?.failureSections[0]).toMatchObject({
      label: "OG CaTH rejected the record",
      rows: [
        {
          ogUserId: AI_USER_ID,
          recordType: "Subscription",
          searchType: "CASE_NUMBER",
          searchValue: "E2E-REJECT-1",
          reason: "OG CaTH rejected the record",
          detail: "HTTP 400"
        }
      ]
    });
  });

  it.each([
    { name: "another area's run", runId: RUN_ID, run: buildRun({ area: "USERS" }) },
    { name: "a run ID that is not a UUID", runId: "not-a-uuid", run: buildRun() },
    { name: "an unknown run", runId: RUN_ID, run: null }
  ])("should not find $name", async ({ runId, run }) => {
    // Arrange
    vi.mocked(findRunById).mockResolvedValue(run);

    // Act & Assert
    expect(await getAreaRunReport(REVERSE_USERS_AREA, runId, { page: 1 }, 50, en)).toBeUndefined();
    expect(await buildAreaFailureCsv(REVERSE_USERS_AREA, runId, en)).toBeUndefined();
  });

  it("should head the CSV's ID column AI CaTH user ID, with the reverse reason labels", async () => {
    // Arrange
    vi.mocked(findRunById).mockResolvedValue(buildRun());
    vi.mocked(findAllFailures).mockResolvedValue([
      {
        recordType: "USER",
        sourceId: AI_USER_ID,
        parentSourceId: null,
        reason: "REJECTED_BY_OG_CATH",
        detail: "More than one user already exists for this userProvenance and provenanceUserId"
      }
    ]);

    // Act
    const csv = await buildAreaFailureCsv(REVERSE_USERS_AREA, RUN_ID, en, "REJECTED_BY_OG_CATH");

    // Assert
    expect(csv?.split(/\r?\n/)).toEqual([
      "AI CaTH user ID,Record type,Search type,Search value,Reason,Detail",
      `${AI_USER_ID},User,,,OG CaTH rejected the record,More than one user already exists for this userProvenance and provenanceUserId`
    ]);
    expect(findAllFailures).toHaveBeenCalledWith(RUN_ID, "REJECTED_BY_OG_CATH");
  });

  it("should not find a reason's CSV when the run has no failures for it", async () => {
    // Arrange
    vi.mocked(findRunById).mockResolvedValue(buildRun());
    vi.mocked(findAllFailures).mockResolvedValue([]);

    // Act & Assert
    expect(await buildAreaFailureCsv(REVERSE_USERS_AREA, RUN_ID, en, "WRITE_FAILED")).toBeUndefined();
  });
});
