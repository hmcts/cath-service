import { validateListTypeJson } from "@hmcts/list-types-common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logRunFinished } from "../run/run-audit.js";
import { acquireRun, stopActiveMigrationRuns } from "../run/run-lifecycle.js";
import {
  findRunById,
  finishRun,
  incrementTallies,
  recordFailures,
  recordHeartbeat,
  recordNotes,
  type SkipCounts,
  setSourceTotals,
  type TallyCounts
} from "../run/run-queries.js";
import { uploadVerified } from "./blob-copy.js";
import { createFixturePublicationSource, FIXTURE_ARTEFACT_ID_PREFIX } from "./fixture-source.js";
import { runPublicationMigration, startPublicationMigration } from "./publication-migration.js";
import { loadPublicationReferenceData } from "./reference-data.js";
import { recordRunPublications } from "./run-publication-queries.js";
import { saveRunSourceSummary } from "./run-summary-queries.js";
import {
  type DayRange,
  FileBundleError,
  type PublicationSource,
  PublicationSourceUnavailableError,
  RunStoppedError,
  type SourcePublication
} from "./source.js";
import { createPublicationSource } from "./source-factory.js";
import { findArtefactSnapshot, findExistingArtefacts, findSupersedeKeyHolders, writeMigratedArtefact } from "./target-queries.js";

vi.mock("@hmcts/list-types-common", () => ({ validateListTypeJson: vi.fn() }));
vi.mock("../run/run-queries.js", () => ({
  findRunById: vi.fn(),
  finishRun: vi.fn(),
  incrementTallies: vi.fn(),
  recordFailures: vi.fn(),
  recordNotes: vi.fn(),
  recordHeartbeat: vi.fn(async () => true),
  setSourceTotals: vi.fn()
}));
vi.mock("../run/run-lifecycle.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../run/run-lifecycle.js")>()),
  acquireRun: vi.fn()
}));
vi.mock("../run/run-audit.js", () => ({ logRunFinished: vi.fn() }));
vi.mock("./source-factory.js", () => ({ createPublicationSource: vi.fn() }));
vi.mock("./reference-data.js", () => ({ loadPublicationReferenceData: vi.fn() }));
vi.mock("./run-summary-queries.js", () => ({ saveRunSourceSummary: vi.fn() }));
vi.mock("./run-publication-queries.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./run-publication-queries.js")>()),
  recordRunPublications: vi.fn()
}));
vi.mock("./target-queries.js", () => ({
  findExistingArtefacts: vi.fn(),
  findSupersedeKeyHolders: vi.fn(),
  writeMigratedArtefact: vi.fn(),
  findArtefactSnapshot: vi.fn(),
  finaliseMigratedArtefact: vi.fn(),
  restoreArtefactSnapshot: vi.fn()
}));
vi.mock("./blob-copy.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./blob-copy.js")>()),
  uploadVerified: vi.fn(),
  deleteBlobs: vi.fn(),
  readBackup: vi.fn(async () => null),
  restoreBlob: vi.fn(async () => true)
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const ACTOR = { userId: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };
const REFERENCE = {
  locationIds: new Set([1, 2]),
  listTypeIdByName: new Map([
    ["CIVIL_AND_FAMILY_DAILY_CAUSE_LIST", 901],
    ["CIVIL_DAILY_CAUSE_LIST", 902],
    ["INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST", 903],
    ["IAC_DAILY_LIST", 904]
  ]),
  listTypes: []
};
const ALL = { scope: "ALL", sourceSystems: [], includeExpired: false };
const MIGRATED_BY_ALL = ["01", "02", "03", "04", "13", "17", "18", "19"];

function id(number: string) {
  return `${FIXTURE_ARTEFACT_ID_PREFIX}${number}`;
}

function givenRun(mode: string, options: unknown = ALL) {
  vi.mocked(findRunById).mockResolvedValue({ runId: RUN_ID, area: "PUBLICATIONS", mode, options, startedByEmail: "admin@example.com", tallies: [] } as never);
}

function givenSource(source: PublicationSource = createFixturePublicationSource()) {
  vi.mocked(createPublicationSource).mockReturnValue(source);
}

function finishedWith() {
  return vi.mocked(finishRun).mock.calls[0][1];
}

// What the run stored, summed over every chunk
function recordedTallies() {
  const sum = (a: TallyCounts, b: TallyCounts) => ({ migrated: a.migrated + b.migrated, skipped: a.skipped + b.skipped, failed: a.failed + b.failed });
  const empty = { migrated: 0, skipped: 0, failed: 0 };
  return vi
    .mocked(incrementTallies)
    .mock.calls.reduce((total, [, tallies]) => ({ ARTEFACT: sum(total.ARTEFACT, tallies.ARTEFACT), FILE: sum(total.FILE, tallies.FILE) }), {
      ARTEFACT: empty,
      FILE: empty
    });
}

function recordedSkips() {
  const add = (a: SkipCounts, b: SkipCounts) => {
    const total = { ...a };
    for (const [reason, count] of Object.entries(b)) total[reason] = (total[reason] ?? 0) + count;
    return total;
  };
  return vi
    .mocked(incrementTallies)
    .mock.calls.reduce((total, [, , skips]) => ({ ARTEFACT: add(total.ARTEFACT, skips.ARTEFACT ?? {}), FILE: add(total.FILE, skips.FILE ?? {}) }), {
      ARTEFACT: {} as SkipCounts,
      FILE: {} as SkipCounts
    });
}

function recordedNotes() {
  return vi
    .mocked(recordNotes)
    .mock.calls.flatMap(([, notes]) => notes)
    .map((note) => `${note.kind}:${note.sourceId.slice(-2)}:${note.reason}`)
    .sort();
}

function recordedPublicationIds() {
  return vi
    .mocked(recordRunPublications)
    .mock.calls.flatMap(([, publications]) => publications)
    .map((publication) => publication.artefactId.slice(-2));
}

function recordedFailureReasons() {
  return vi
    .mocked(recordFailures)
    .mock.calls.flatMap(([, failures]) => failures)
    .map((failure) => `${failure.recordType}:${failure.sourceId.slice(-2)}:${failure.reason}`)
    .sort();
}

// A publication that maps cleanly against REFERENCE, received at the given time
function mappable(number: string, lastReceivedDate: string): SourcePublication {
  return {
    artefactId: id(number),
    provenance: "MANUAL_UPLOAD",
    type: "LIST",
    sensitivity: "PUBLIC",
    language: "ENGLISH",
    listType: "CIVIL_DAILY_CAUSE_LIST",
    locationId: "1",
    contentDate: `2031-03-${number}T00:00:00Z`,
    isFlatFile: true,
    sourceArtefactId: "list.pdf",
    lastReceivedDate
  };
}

// A bundle whose manifest holds these artefacts' flat files
function bundleOf(numbers: string[]) {
  const content = Buffer.from("%PDF");
  return {
    manifest: numbers.map((number) => ({
      artefactId: id(number),
      files: [{ fileName: `${id(number)}.pdf`, fileType: "FLAT_FILE", status: "FOUND", size: content.length, path: `artefact/${id(number)}.pdf` }]
    })),
    readEntry: async () => content,
    dispose: async () => undefined
  };
}

function writtenIds() {
  return vi.mocked(writeMigratedArtefact).mock.calls.map(([artefact]) => artefact.artefactId.slice(-2));
}

describe("runPublicationMigration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.mocked(finishRun).mockResolvedValue(true);
    vi.mocked(recordHeartbeat).mockResolvedValue(true);
    vi.mocked(loadPublicationReferenceData).mockResolvedValue(REFERENCE);
    vi.mocked(findExistingArtefacts).mockResolvedValue(new Map());
    vi.mocked(findSupersedeKeyHolders).mockResolvedValue(new Map());
    vi.mocked(validateListTypeJson).mockResolvedValue({ isValid: true, errors: [], schemaVersion: "1" });
    vi.mocked(uploadVerified).mockResolvedValue(true);
    vi.mocked(writeMigratedArtefact).mockResolvedValue();
    vi.mocked(findArtefactSnapshot).mockResolvedValue({
      fields: { sensitivity: "PUBLIC", lastReceivedDate: new Date("2026-11-01T00:00:00Z") } as never,
      search: []
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    givenSource();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should dry run all publications, validating every record and writing nothing but the run", async () => {
    // Arrange
    givenRun("DRY_RUN");

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(uploadVerified).not.toHaveBeenCalled();
    expect(writeMigratedArtefact).not.toHaveBeenCalled();
    expect(recordedTallies()).toEqual({ ARTEFACT: { migrated: 8, skipped: 2, failed: 8 }, FILE: { migrated: 11, skipped: 12, failed: 0 } });
    expect(recordedPublicationIds()).toEqual(MIGRATED_BY_ALL);
    expect(recordedSkips()).toEqual({
      ARTEFACT: { NO_MATCH_LOCATION: 1, TEST_LOCATION: 1 },
      FILE: { ADDITIONAL_PDF_NOT_SUPPORTED: 1, NOT_IN_OG_CATH: 1, ARTEFACT_NOT_MIGRATED: 10 }
    });
    expect(recordedNotes()).toEqual(["NOT_MIGRATED:06:NO_MATCH_LOCATION", "NOT_MIGRATED:16:TEST_LOCATION"]);
    expect(recordedFailureReasons()).toEqual([
      "ARTEFACT:07:LOCATION_NOT_FOUND",
      "ARTEFACT:08:LIST_TYPE_NOT_FOUND",
      "ARTEFACT:09:UNMAPPED_SENSITIVITY",
      "ARTEFACT:10:UNMAPPED_TYPE",
      "ARTEFACT:11:INVALID_PAYLOAD",
      "ARTEFACT:12:FILE_MISSING",
      "ARTEFACT:14:FILE_SIZE_MISMATCH",
      "ARTEFACT:15:FILE_CHECKSUM_MISMATCH"
    ]);
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
    expect(logRunFinished).toHaveBeenCalledWith(expect.objectContaining({ runId: RUN_ID }), { status: "COMPLETED_WITH_ERRORS" }, recordedTallies());
  });

  it("should record OG CaTH's totals for the summary and the selection's file totals as each day finishes", async () => {
    // Arrange
    givenRun("DRY_RUN");

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(setSourceTotals).toHaveBeenNthCalledWith(1, RUN_ID, { ARTEFACT: 18, FILE: 0 });
    expect(setSourceTotals).toHaveBeenLastCalledWith(RUN_ID, { ARTEFACT: 18, FILE: 23 });
    expect(saveRunSourceSummary).toHaveBeenLastCalledWith(
      RUN_ID,
      expect.objectContaining({
        artefacts: 19,
        flatFiles: 2,
        byProvenance: { MANUAL_UPLOAD: 8, SNL: 4, COMMON_PLATFORM: 2, CP_CATH: 2, PDDA: 2, E2E_OTHER_SYSTEM: 1 },
        files: 23,
        bytesCopied: expect.any(Number)
      })
    );
  });

  it("should migrate all publications, writing each artefact only after its files were copied", async () => {
    // Arrange
    givenRun("MIGRATE");

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(writtenIds()).toEqual(MIGRATED_BY_ALL);
    expect(recordedPublicationIds()).toEqual(MIGRATED_BY_ALL);
    expect(recordedTallies().ARTEFACT).toEqual({ migrated: 8, skipped: 2, failed: 8 });
    expect(uploadVerified).toHaveBeenCalledTimes(11);
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
  });

  it.each([
    ["one source system", { scope: "ALL", sourceSystems: ["MANUAL_UPLOAD"], includeExpired: false }, ["01", "02", "17", "18", "19"], 1, 1],
    ["the other source systems", { scope: "ALL", sourceSystems: ["OTHER"], includeExpired: false }, [], 0, 1],
    ["all, with expired publications", { scope: "ALL", sourceSystems: [], includeExpired: true }, [...MIGRATED_BY_ALL, "05"].sort(), 2, 8],
    // Every fixture but 05 is displayed from 2026 to 2099, so only a range before 2026 tells them apart
    ["a date range", { scope: "DATE_RANGE", dateFrom: "2024-12-01", dateTo: "2025-06-30", sourceSystems: [], includeExpired: true }, ["05"], 0, 0],
    [
      "a date range and a matching source system",
      { scope: "DATE_RANGE", dateFrom: "2024-12-01", dateTo: "2025-06-30", sourceSystems: ["MANUAL_UPLOAD"], includeExpired: true },
      ["05"],
      0,
      0
    ],
    [
      "a date range and another source system",
      { scope: "DATE_RANGE", dateFrom: "2024-12-01", dateTo: "2025-06-30", sourceSystems: ["SNL"], includeExpired: true },
      [],
      0,
      0
    ],
    [
      "a date range in the display period, for one source system",
      { scope: "DATE_RANGE", dateFrom: "2031-01-01", dateTo: "2031-01-31", sourceSystems: ["COMMON_PLATFORM"], includeExpired: false },
      ["04"],
      0,
      1
    ],
    ["an individual expired publication", { scope: "INDIVIDUAL", artefactId: id("05") }, ["05"], 0, 0]
  ])("should migrate %s", async (_name, options, migrated, skipped, failed) => {
    // Arrange
    givenRun("MIGRATE", options);

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(writtenIds().sort()).toEqual(migrated);
    expect(recordedTallies().ARTEFACT).toEqual({ migrated: migrated.length, skipped, failed });
  });

  it("should complete with nothing to do for an individual publication not in OG CaTH", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "INDIVIDUAL", artefactId: "1b2c3d4e-0000-4000-8000-000000000099" });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(setSourceTotals).toHaveBeenCalledWith(RUN_ID, { ARTEFACT: 0, FILE: 0 });
    expect(finishedWith()).toEqual({ status: "COMPLETED" });
  });

  it("should create no duplicates when run again: everything already migrated is skipped", async () => {
    // Arrange
    givenRun("MIGRATE");
    const received = new Map(MIGRATED_BY_ALL.map((number) => [id(number), new Date("2026-11-30T00:00:00Z")]));
    vi.mocked(findExistingArtefacts).mockImplementation(
      async (ids) => new Map(ids.filter((artefactId) => received.has(artefactId)).map((artefactId) => [artefactId, received.get(artefactId) as Date]))
    );

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(writeMigratedArtefact).not.toHaveBeenCalled();
    expect(uploadVerified).not.toHaveBeenCalled();
    expect(recordedTallies()).toEqual({ ARTEFACT: { migrated: 0, skipped: 10, failed: 8 }, FILE: { migrated: 0, skipped: 23, failed: 0 } });
    expect(recordedSkips().ARTEFACT).toEqual({ ALREADY_IN_AI_CATH: 8, NO_MATCH_LOCATION: 1, TEST_LOCATION: 1 });
  });

  it("should update an artefact OG CaTH has received again since it was migrated", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "INDIVIDUAL", artefactId: id("01") });
    vi.mocked(findExistingArtefacts).mockResolvedValue(new Map([[id("01"), new Date("2026-11-01T00:00:00Z")]]));

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(writtenIds()).toEqual(["01"]);
    expect(recordedTallies().ARTEFACT).toEqual({ migrated: 1, skipped: 0, failed: 0 });
    expect(finishedWith()).toEqual({ status: "COMPLETED" });
  });

  it("should fail a day's artefacts when its files cannot be used, and carry on with the other days", async () => {
    // Arrange
    givenRun("DRY_RUN", { scope: "ALL", sourceSystems: ["MANUAL_UPLOAD"], includeExpired: false });
    const fixture = createFixturePublicationSource();
    givenSource({
      fetchPublications: fixture.fetchPublications,
      fetchPublicationFiles: async (range, tag) => {
        if (range.from === "2026-11-02") throw new FileBundleError("corrupt zip");
        return fixture.fetchPublicationFiles(range, tag);
      }
    });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(recordedFailureReasons()).toEqual(["ARTEFACT:01:FILE_ERROR", "ARTEFACT:02:FILE_ERROR", "ARTEFACT:11:INVALID_PAYLOAD"]);
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
  });

  it("should stop as source unavailable when no day's files can be used", async () => {
    // Arrange
    givenRun("DRY_RUN", { scope: "ALL", sourceSystems: ["SNL"], includeExpired: false });
    givenSource({
      fetchPublications: createFixturePublicationSource().fetchPublications,
      fetchPublicationFiles: async () => {
        throw new FileBundleError("OG CaTH returned HTTP 400");
      }
    });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "SOURCE_UNAVAILABLE" });
  });

  it("should stop when the temporary disk is full", async () => {
    // Arrange
    givenRun("MIGRATE");
    givenSource({
      fetchPublications: createFixturePublicationSource().fetchPublications,
      fetchPublicationFiles: async () => {
        throw new FileBundleError("temp storage", true, "TEMP_STORAGE_LOW");
      }
    });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(vi.mocked(recordFailures).mock.calls[0][1]).toEqual([
      { recordType: "ARTEFACT", sourceId: id("01"), reason: "TEMP_STORAGE_LOW", detail: "temp storage" },
      { recordType: "ARTEFACT", sourceId: id("02"), reason: "TEMP_STORAGE_LOW", detail: "temp storage" },
      { recordType: "ARTEFACT", sourceId: id("03"), reason: "TEMP_STORAGE_LOW", detail: "temp storage" }
    ]);
    expect(vi.mocked(recordFailures)).toHaveBeenCalledTimes(1);
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "UNEXPECTED_ERROR" });
  });

  it("should fail a day over the size limits with that reason and carry on, without calling OG CaTH unavailable", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "ALL", sourceSystems: ["MANUAL_UPLOAD"], includeExpired: false });
    givenSource({
      fetchPublications: createFixturePublicationSource().fetchPublications,
      fetchPublicationFiles: async () => {
        throw new FileBundleError("zip larger than 100 bytes", false, "FILE_LIMIT_EXCEEDED");
      }
    });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(recordedFailureReasons()).toEqual([
      "ARTEFACT:01:FILE_LIMIT_EXCEEDED",
      "ARTEFACT:02:FILE_LIMIT_EXCEEDED",
      "ARTEFACT:11:FILE_LIMIT_EXCEEDED",
      "ARTEFACT:17:FILE_LIMIT_EXCEEDED",
      "ARTEFACT:18:FILE_LIMIT_EXCEEDED",
      "ARTEFACT:19:FILE_LIMIT_EXCEEDED"
    ]);
    // The test court's publication needed no files to be left out
    expect(recordedNotes()).toEqual(["NOT_MIGRATED:16:TEST_LOCATION"]);
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
  });

  it("should fail an artefact with no last received date without fetching any files for it", async () => {
    // Arrange
    givenRun("DRY_RUN");
    const fetchPublicationFiles = vi.fn();
    givenSource({ fetchPublications: async () => [{ artefactId: id("90"), displayTo: null }], fetchPublicationFiles });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(fetchPublicationFiles).not.toHaveBeenCalled();
    expect(vi.mocked(recordFailures).mock.calls[0][1]).toEqual([
      { recordType: "ARTEFACT", sourceId: id("90"), reason: "FILE_MISSING", detail: "no last received date" }
    ]);
  });

  it("should remove each day's files, even when the day fails part way", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "ALL", sourceSystems: ["MANUAL_UPLOAD"], includeExpired: false });
    const fixture = createFixturePublicationSource();
    const dispose = vi.fn(async () => undefined);
    givenSource({
      fetchPublications: fixture.fetchPublications,
      fetchPublicationFiles: async (range, tag) => ({ ...(await fixture.fetchPublicationFiles(range, tag)), dispose })
    });
    vi.mocked(incrementTallies).mockRejectedValueOnce(new Error("db down"));

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "UNEXPECTED_ERROR" });
  });

  it.each([
    [new PublicationSourceUnavailableError("unreachable"), "SOURCE_UNAVAILABLE"],
    [new PublicationSourceUnavailableError("not-authorised"), "SOURCE_UNAUTHORISED"],
    [new PublicationSourceUnavailableError("unexpected-response"), "UNEXPECTED_ERROR"],
    [new PublicationSourceUnavailableError("timeout"), "SOURCE_UNAVAILABLE"],
    [new RunStoppedError(), "INTERRUPTED"],
    [new Error("boom"), "UNEXPECTED_ERROR"]
  ])("should fail the run when the metadata cannot be fetched: %s", async (error, failureReason) => {
    // Arrange
    givenRun("MIGRATE");
    givenSource({
      fetchPublications: async () => {
        throw error;
      },
      fetchPublicationFiles: vi.fn()
    });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason });
    expect(logRunFinished).toHaveBeenCalled();
  });

  it("should stop as unauthorised when the files endpoint refuses the token", async () => {
    // Arrange
    givenRun("MIGRATE");
    givenSource({
      fetchPublications: createFixturePublicationSource().fetchPublications,
      fetchPublicationFiles: async () => {
        throw new PublicationSourceUnavailableError("not-authorised");
      }
    });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "SOURCE_UNAUTHORISED" });
  });

  it("should fail when the source is not configured or the run cannot be read", async () => {
    // Arrange
    givenRun("MIGRATE");
    vi.mocked(createPublicationSource).mockReturnValue(undefined);

    // Act
    await runPublicationMigration(RUN_ID);
    vi.mocked(findRunById).mockResolvedValue(null);
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(vi.mocked(finishRun).mock.calls.map(([, outcome]) => outcome)).toEqual([
      { status: "FAILED", failureReason: "SOURCE_UNAVAILABLE" },
      { status: "FAILED", failureReason: "UNEXPECTED_ERROR" }
    ]);
    expect(logRunFinished).toHaveBeenCalledTimes(1);
  });

  it("should write nothing when the lock was lost while the metadata was fetched", async () => {
    // Arrange
    givenRun("MIGRATE");
    vi.mocked(recordHeartbeat).mockResolvedValue(false);
    vi.mocked(finishRun).mockResolvedValue(false);

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(setSourceTotals).not.toHaveBeenCalled();
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "INTERRUPTED" });
    expect(logRunFinished).not.toHaveBeenCalled();
  });

  it("should finish the current artefact, then stop, when the pod is shutting down", async () => {
    // Arrange
    givenRun("MIGRATE");
    let stopping: Promise<void> | undefined;
    vi.mocked(writeMigratedArtefact).mockImplementationOnce(async () => {
      stopping = stopActiveMigrationRuns();
    });

    // Act
    await runPublicationMigration(RUN_ID);
    await stopping;

    // Assert
    expect(writtenIds()).toEqual(["01"]);
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "INTERRUPTED" });
  });

  it("should stop between days when asked to stop after a day's last artefact", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "ALL", sourceSystems: ["MANUAL_UPLOAD"], includeExpired: false });
    let stopping: Promise<void> | undefined;
    vi.mocked(writeMigratedArtefact)
      .mockResolvedValueOnce()
      .mockImplementationOnce(async () => {
        stopping = stopActiveMigrationRuns();
      });

    // Act
    await runPublicationMigration(RUN_ID);
    await stopping;

    // Assert
    expect(writtenIds()).toEqual(["01", "02"]);
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "INTERRUPTED" });
  });

  it("should stop a migration once too many artefacts fail, but never a dry run", async () => {
    // Arrange: every artefact maps but OG CaTH has none of their files, a failure the threshold counts
    const failing = Array.from({ length: 500 }, (_, index) => ({
      ...mappable("01", "2026-11-02T00:00:00Z"),
      artefactId: `1b2c3d4e-0000-4000-8000-${String(index).padStart(12, "0")}`
    }));
    givenSource({
      fetchPublications: async () => failing,
      fetchPublicationFiles: async () => ({ manifest: [], readEntry: vi.fn(), dispose: async () => undefined })
    });

    // Act
    givenRun("MIGRATE");
    await runPublicationMigration(RUN_ID);
    const migration = vi.mocked(finishRun).mock.calls[0][1];
    vi.mocked(incrementTallies).mockClear();
    givenRun("DRY_RUN");
    await runPublicationMigration(RUN_ID);
    const dryRun = vi.mocked(finishRun).mock.calls[1][1];

    // Assert
    expect(migration).toEqual({ status: "FAILED", failureReason: "THRESHOLD_EXCEEDED" });
    expect(dryRun).toEqual({ status: "COMPLETED_WITH_ERRORS" });
    expect(recordedTallies().ARTEFACT.failed).toBe(500);
  });

  it("should not stop a migration for OG CaTH data AI CaTH cannot map, however much of it there is", async () => {
    // Arrange
    const unmappable = Array.from({ length: 500 }, (_, index) => ({
      artefactId: `1b2c3d4e-0000-4000-8000-${String(index).padStart(12, "0")}`,
      lastReceivedDate: "2026-11-02T00:00:00Z",
      listType: "E2E_UNKNOWN_LIST"
    }));
    givenSource({
      fetchPublications: async () => unmappable,
      fetchPublicationFiles: async () => ({ manifest: [], readEntry: vi.fn(), dispose: async () => undefined })
    });
    givenRun("MIGRATE");

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
    expect(recordedTallies().ARTEFACT.failed).toBe(500);
  });

  it("should try the days either side for an artefact PIP files under another day, such as one received late on a BST evening", async () => {
    // Arrange: 23:30 UTC on 1 June is 00:30 on 2 June in London, so a London-time filter puts it in the next day
    givenRun("MIGRATE");
    const requested: DayRange[] = [];
    givenSource({
      fetchPublications: async () => [mappable("01", "2026-06-01T23:30:00Z"), mappable("02", "2026-06-01T10:00:00Z")],
      fetchPublicationFiles: async (range) => {
        requested.push(range);
        return range.from === range.to ? bundleOf(["02"]) : bundleOf(["01", "02"]);
      }
    });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(requested).toEqual([
      { from: "2026-06-01", to: "2026-06-01" },
      { from: "2026-05-31", to: "2026-06-02" }
    ]);
    expect(writtenIds().sort()).toEqual(["01", "02"]);
    expect(recordedTallies().ARTEFACT).toEqual({ migrated: 2, skipped: 0, failed: 0 });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("count=1"));
  });

  it("should fail an artefact as missing, naming the days searched, when it is in neither download", async () => {
    // Arrange
    givenRun("MIGRATE");
    givenSource({ fetchPublications: async () => [mappable("01", "2026-06-01T23:30:00Z")], fetchPublicationFiles: async () => bundleOf([]) });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(vi.mocked(recordFailures).mock.calls.flatMap(([, failures]) => failures)).toEqual([
      { recordType: "ARTEFACT", sourceId: id("01"), reason: "FILE_MISSING", detail: "not in the manifest for 2026-05-31 to 2026-06-02" }
    ]);
  });

  it("should fail the missing artefacts when the days either side cannot be downloaded, and stop if that is fatal", async () => {
    // Arrange
    givenRun("MIGRATE");
    givenSource({
      fetchPublications: async () => [mappable("01", "2026-06-01T23:30:00Z"), mappable("02", "2026-06-01T10:00:00Z")],
      fetchPublicationFiles: async (range) => {
        if (range.from !== range.to) throw new FileBundleError("temp storage", true, "TEMP_STORAGE_LOW");
        return bundleOf(["02"]);
      }
    });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(writtenIds()).toEqual(["02"]);
    expect(vi.mocked(recordFailures).mock.calls.flatMap(([, failures]) => failures)).toEqual([
      {
        recordType: "ARTEFACT",
        sourceId: id("01"),
        reason: "FILE_MISSING",
        detail: "not in the manifest for 2026-06-01, and the files for 2026-05-31 to 2026-06-02 could not be used: temp storage"
      }
    ]);
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "UNEXPECTED_ERROR" });
  });

  it("should not download the days either side for an artefact that cannot be mapped anyway", async () => {
    // Arrange
    givenRun("DRY_RUN");
    const fetchPublicationFiles = vi.fn(async () => bundleOf([]));
    givenSource({ fetchPublications: async () => [{ ...mappable("01", "2026-06-01T10:00:00Z"), locationId: "ABC1" }], fetchPublicationFiles });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(fetchPublicationFiles).toHaveBeenCalledTimes(1);
    expect(recordedFailureReasons()).toEqual(["ARTEFACT:01:LOCATION_NOT_FOUND"]);
  });

  it("should download each day once when every artefact is in its day's manifest", async () => {
    // Arrange
    givenRun("DRY_RUN");
    const fixture = createFixturePublicationSource();
    const fetchPublicationFiles = vi.fn(fixture.fetchPublicationFiles);
    givenSource({ fetchPublications: fixture.fetchPublications, fetchPublicationFiles });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(fetchPublicationFiles.mock.calls.map(([range]) => range)).toEqual([
      { from: "2026-11-02", to: "2026-11-02" },
      { from: "2026-11-03", to: "2026-11-03" },
      { from: "2026-11-04", to: "2026-11-04" }
    ]);
  });

  it("should abort a download in progress when the pod is shutting down", async () => {
    // Arrange
    givenRun("MIGRATE");
    let stopping: Promise<void> | undefined;
    givenSource({
      fetchPublications: async () => [mappable("01", "2026-06-01T10:00:00Z")],
      fetchPublicationFiles: (_range, _tag, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new RunStoppedError()));
          stopping = stopActiveMigrationRuns();
        })
    });

    // Act
    await runPublicationMigration(RUN_ID);
    await stopping;

    // Assert
    expect(writeMigratedArtefact).not.toHaveBeenCalled();
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "INTERRUPTED" });
  });

  it("should skip the second of two new artefacts with the same supersede key in one chunk", async () => {
    // Arrange
    givenRun("MIGRATE");
    const first = mappable("01", "2026-06-01T10:00:00Z");
    givenSource({
      fetchPublications: async () => [first, { ...first, artefactId: id("02") }],
      fetchPublicationFiles: async () => bundleOf(["01", "02"])
    });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(writtenIds()).toEqual(["01"]);
    expect(recordedSkips().ARTEFACT).toEqual({ SAME_PUBLICATION_IN_AI_CATH: 1 });
  });

  it("should record how many copied files were checked by CRC-32 only", async () => {
    // Arrange
    givenRun("MIGRATE");
    const bundle = bundleOf(["01"]);
    bundle.manifest[0].files[0] = { ...bundle.manifest[0].files[0], size: null as unknown as number };
    givenSource({ fetchPublications: async () => [mappable("01", "2026-06-01T10:00:00Z")], fetchPublicationFiles: async () => bundle });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(saveRunSourceSummary).toHaveBeenLastCalledWith(RUN_ID, expect.objectContaining({ checksumOnlyFiles: 1 }));
  });

  it("should complete a run with nothing selected", async () => {
    // Arrange
    givenRun("MIGRATE", { scope: "DATE_RANGE", dateFrom: "1990-01-01", dateTo: "1990-01-02", sourceSystems: [], includeExpired: false });

    // Act
    await runPublicationMigration(RUN_ID);

    // Assert
    expect(incrementTallies).not.toHaveBeenCalled();
    expect(finishedWith()).toEqual({ status: "COMPLETED" });
  });

  it("should log the outcome but carry on when the run cannot be finished", async () => {
    // Arrange
    givenRun("DRY_RUN", { scope: "INDIVIDUAL", artefactId: id("01") });
    vi.mocked(finishRun).mockRejectedValue(new Error("db down"));

    // Act & Assert
    await expect(runPublicationMigration(RUN_ID)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("could not be finished"));
  });
});

describe("startPublicationMigration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(findRunById).mockResolvedValue(null);
    vi.mocked(finishRun).mockResolvedValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should take the lock for the publications area and start the run without waiting for it", async () => {
    // Arrange
    vi.mocked(acquireRun).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

    // Act
    const result = await startPublicationMigration({ mode: "DRY_RUN", options: { scope: "ALL", sourceSystems: [], includeExpired: false }, actor: ACTOR });

    // Assert
    expect(result).toEqual({ kind: "acquired", runId: RUN_ID });
    expect(acquireRun).toHaveBeenCalledWith({ area: "PUBLICATIONS", mode: "DRY_RUN", options: ALL, recordTypes: ["ARTEFACT", "FILE"], actor: ACTOR });
    await vi.waitFor(() => expect(finishRun).toHaveBeenCalled());
  });

  it("should not start a run when another migration holds the lock", async () => {
    // Arrange
    vi.mocked(acquireRun).mockResolvedValue({ kind: "already-running", activeRun: null });

    // Act
    const result = await startPublicationMigration({ mode: "MIGRATE", options: { scope: "INDIVIDUAL", artefactId: id("01") }, actor: ACTOR });

    // Assert
    expect(result.kind).toBe("already-running");
    expect(findRunById).not.toHaveBeenCalled();
  });
});
