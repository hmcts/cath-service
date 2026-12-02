import Papa from "papaparse";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "../locales/publications/cy.js";
import { en } from "../locales/publications/en.js";
import { findFailureSections } from "../run/failure-sections.js";
import { findAllFailures, findRecentRuns, findRunById } from "../run/run-queries.js";
import {
  buildPublicationMigrationFailureCsv,
  describePublicationMigrationOptions,
  findRecentPublicationRuns,
  getPublicationMigrationRun,
  toPublicationRunView
} from "./run-report.js";
import { findRunSourceSummary } from "./run-summary-queries.js";

vi.mock("../run/run-queries.js", () => ({ findAllFailures: vi.fn(), findRecentRuns: vi.fn(), findRunById: vi.fn() }));
vi.mock("../run/failure-sections.js", () => ({ findFailureSections: vi.fn() }));
vi.mock("./run-summary-queries.js", () => ({ findRunSourceSummary: vi.fn() }));
vi.mock("./publication-migration.js", () => ({ PUBLICATION_MIGRATION_AREA: "PUBLICATIONS" }));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const ARTEFACT_FAILURE = { recordType: "ARTEFACT", sourceId: "a-1", parentSourceId: null, reason: "LOCATION_NOT_FOUND", detail: "location NoMatch1" };
const FILE_FAILURE = { recordType: "FILE", sourceId: "a-2.pdf", parentSourceId: "a-2", reason: "FILE_MISSING", detail: null };
const FORMULA_FAILURE = { recordType: "ARTEFACT", sourceId: "a-3", parentSourceId: null, reason: "INVALID_PAYLOAD", detail: "=HYPERLINK(1)" };

function buildRun(overrides = {}) {
  return {
    runId: RUN_ID,
    area: "PUBLICATIONS",
    mode: "DRY_RUN",
    options: { scope: "ALL", sourceSystems: ["SNL", "PDDA"], includeExpired: true },
    status: "COMPLETED_WITH_ERRORS",
    failureReason: null,
    startedAt: new Date("2026-11-30T10:00:00Z"),
    finishedAt: new Date("2026-11-30T10:01:00Z"),
    startedByEmail: "admin@example.com",
    tallies: [
      { recordType: "FILE", sourceTotal: 19, migrated: 8, skipped: 10, failed: 1 },
      { recordType: "ARTEFACT", sourceTotal: 14, migrated: 5, skipped: 0, failed: 9 }
    ],
    skips: [
      { recordType: "FILE", reason: "ARTEFACT_NOT_MIGRATED", count: 9 },
      { recordType: "FILE", reason: "ADDITIONAL_PDF_NOT_SUPPORTED", count: 1 },
      { recordType: "ARTEFACT", reason: "E2E_NEW_REASON", count: 2 }
    ],
    ...overrides
  };
}

function buildSection(reason: string, overrides = {}) {
  return { reason, total: 1, page: 1, totalPages: 1, hasDetail: false, isExpanded: false, failures: [], ...overrides };
}

describe("run-report", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should list the 20 most recent publication migrations and dry runs", async () => {
    // Arrange
    vi.mocked(findRecentRuns).mockResolvedValue([]);

    // Act
    await findRecentPublicationRuns();

    // Assert
    expect(findRecentRuns).toHaveBeenCalledWith("PUBLICATIONS", { modes: ["MIGRATE", "DRY_RUN"], take: 20 });
  });

  describe("getPublicationMigrationRun", () => {
    it("should return the run, its summary and its failure sections in the publications reason order", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun() as never);
      vi.mocked(findRunSourceSummary).mockResolvedValue({
        artefacts: 15,
        flatFiles: 2,
        payloadKb: 1,
        byProvenance: {},
        files: 19,
        bytes: 6000,
        bytesCopied: 2000
      });
      vi.mocked(findFailureSections).mockResolvedValue([
        buildSection("LOCATION_NOT_FOUND", { total: 2, hasDetail: true, failures: [ARTEFACT_FAILURE] }),
        buildSection("FILE_MISSING", { failures: [FILE_FAILURE] })
      ]);

      // Act
      const report = await getPublicationMigrationRun(RUN_ID, { reason: "FILE_MISSING", page: 2 }, 50, en);

      // Assert
      expect(findFailureSections).toHaveBeenCalledWith(RUN_ID, {
        reasonOrder: expect.arrayContaining(["LIST_TYPE_NOT_FOUND", "FILE_VERIFY_FAILED"]),
        reason: "FILE_MISSING",
        page: 2,
        pageSize: 50
      });
      expect(vi.mocked(findFailureSections).mock.calls[0][1].reasonOrder[0]).toBe("INVALID_ARTEFACT_ID");
      expect(report?.totalFailures).toBe(3);
      expect(report?.sourceSummary?.bytesCopied).toBe(2000);
      expect(report?.failureSections.map(({ label, rows }) => ({ label, rows }))).toEqual([
        {
          label: "Location does not exist in AI CaTH",
          rows: [{ artefactId: "a-1", recordType: "Artefact", fileName: "", reason: "Location does not exist in AI CaTH", detail: "location NoMatch1" }]
        },
        {
          label: "File is missing in OG CaTH",
          rows: [{ artefactId: "a-2", recordType: "File", fileName: "a-2.pdf", reason: "File is missing in OG CaTH", detail: "" }]
        }
      ]);
    });

    it.each([
      ["an ID that is not a UUID", "not-a-uuid", undefined],
      ["a run of another area", RUN_ID, buildRun({ area: "USERS" })],
      ["a run that does not exist", RUN_ID, null]
    ])("should not find %s", async (_name, runId, run) => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(run as never);

      // Act & Assert
      await expect(getPublicationMigrationRun(runId, { page: 1 }, 50, en)).resolves.toBeUndefined();
      expect(findFailureSections).not.toHaveBeenCalled();
    });
  });

  describe("buildPublicationMigrationFailureCsv", () => {
    it("should list every failure with the artefact ID, record type, file name, reason and detail, escaping formulae", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun() as never);
      vi.mocked(findAllFailures).mockResolvedValue([ARTEFACT_FAILURE, FILE_FAILURE, FORMULA_FAILURE]);

      // Act
      const csv = await buildPublicationMigrationFailureCsv(RUN_ID, en);

      // Assert
      expect(Papa.parse(csv as string).data).toEqual([
        ["OG CaTH artefact ID", "Record type", "File name", "Reason", "Detail"],
        ["a-1", "Artefact", "", "Location does not exist in AI CaTH", "location NoMatch1"],
        ["a-2", "File", "a-2.pdf", "File is missing in OG CaTH", ""],
        ["a-3", "Artefact", "", "Payload is not valid for its list type", "'=HYPERLINK(1)"]
      ]);
      expect(findAllFailures).toHaveBeenCalledWith(RUN_ID, undefined);
    });

    it("should use Welsh headings and labels", async () => {
      // Arrange
      vi.mocked(findRunById).mockResolvedValue(buildRun() as never);
      vi.mocked(findAllFailures).mockResolvedValue([FILE_FAILURE]);

      // Act
      const csv = await buildPublicationMigrationFailureCsv(RUN_ID, cy, "FILE_MISSING");

      // Assert
      expect(csv?.split("\r\n")[0]).toContain(cy.csvHeadings.artefactId);
      expect(csv).toContain(cy.failureReasons.FILE_MISSING);
      expect(findAllFailures).toHaveBeenCalledWith(RUN_ID, "FILE_MISSING");
    });

    it("should not find a reason with no failures in the run, or a run that is not found", async () => {
      // Arrange
      vi.mocked(findRunById)
        .mockResolvedValueOnce(buildRun() as never)
        .mockResolvedValueOnce(null);
      vi.mocked(findAllFailures).mockResolvedValue([]);

      // Act & Assert
      await expect(buildPublicationMigrationFailureCsv(RUN_ID, en, "WRITE_FAILED")).resolves.toBeUndefined();
      await expect(buildPublicationMigrationFailureCsv(RUN_ID, en)).resolves.toBeUndefined();
    });

    it("should give an empty CSV with headings for a run with no failures", async () => {
      vi.mocked(findRunById).mockResolvedValue(buildRun() as never);
      vi.mocked(findAllFailures).mockResolvedValue([]);
      expect((await buildPublicationMigrationFailureCsv(RUN_ID, en))?.trim()).toBe("OG CaTH artefact ID,Record type,File name,Reason,Detail");
    });
  });

  describe("toPublicationRunView", () => {
    it("should give the run's labels, tallies in record type order and skip reasons in a fixed order", () => {
      // Act
      const view = toPublicationRunView(buildRun() as never, en);

      // Assert
      expect(view).toEqual({
        runId: RUN_ID,
        startedAt: "30 November 2026 at 10:00",
        finishedAt: "30 November 2026 at 10:01",
        startedByEmail: "admin@example.com",
        modeText: "Dry run",
        isDryRun: true,
        isInProgress: false,
        statusTag: { text: "Completed with errors", classes: "govuk-tag--orange" },
        reasonText: undefined,
        optionsText: "All publications; source systems: SNL, PDDA; including expired",
        tallies: [
          { recordType: "Artefact", sourceTotal: 14, migrated: 5, skipped: 0, failed: 9 },
          { recordType: "File", sourceTotal: 19, migrated: 8, skipped: 10, failed: 1 }
        ],
        skipReasons: [
          { reason: "Welsh PDF (_cy.pdf) not migrated: AI CaTH has nowhere to keep a second PDF for a publication", artefacts: 0, files: 1 },
          { reason: "Publication was not migrated", artefacts: 0, files: 9 },
          { reason: "E2E_NEW_REASON", artefacts: 2, files: 0 }
        ]
      });
    });

    it.each([
      ["COMPLETED", "govuk-tag--green"],
      ["IN_PROGRESS", "govuk-tag--blue"],
      ["FAILED", "govuk-tag--red"],
      ["E2E_UNKNOWN", "govuk-tag--grey"]
    ])("should tag %s with %s", (status, classes) => {
      expect(toPublicationRunView(buildRun({ status }) as never, en).statusTag.classes).toBe(classes);
    });

    it("should explain why a run stopped and show a run not yet finished", () => {
      // Act
      const view = toPublicationRunView(
        buildRun({ mode: "MIGRATE", status: "FAILED", failureReason: "THRESHOLD_EXCEEDED", finishedAt: null, tallies: [] }) as never,
        en
      );

      // Assert
      expect(view).toMatchObject({ isDryRun: false, modeText: "Migration", reasonText: "Stopped: too many failures", finishedAt: undefined });
      expect(view.tallies[0]).toEqual({ recordType: "Artefact", sourceTotal: undefined, migrated: 0, skipped: 0, failed: 0 });
    });
  });

  describe("describePublicationMigrationOptions", () => {
    it.each([
      [{ scope: "ALL" }, "All publications; source systems: all source systems"],
      [
        { scope: "DATE_RANGE", dateFrom: "2026-01-01", dateTo: "2026-01-31", sourceSystems: ["OTHER"] },
        "Publications between dates: 1 January 2026 to 31 January 2026; source systems: Other source systems"
      ],
      [{ scope: "INDIVIDUAL", artefactId: RUN_ID }, `Individual publication: ${RUN_ID}`],
      [{ scope: "UNKNOWN" }, ""]
    ])("should describe %j", (options, expected) => {
      expect(describePublicationMigrationOptions(options, en)).toBe(expected);
    });

    it("should describe the options in Welsh", () => {
      expect(describePublicationMigrationOptions({ scope: "ALL", includeExpired: true }, cy)).toContain(cy.includingExpired);
    });
  });
});
