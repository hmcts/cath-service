import { findMigratablePublicationDryRunOptions, getPublicationMigrationRun, previewPublicationMigration } from "@hmcts/migration";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/migration")>()),
  getPublicationMigrationRun: vi.fn(),
  findMigratablePublicationDryRunOptions: vi.fn(),
  previewPublicationMigration: vi.fn()
}));

const TEMPLATE = "migration-publications-run/[runId]/index";
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const STARTED_AT = new Date("2026-11-30T10:00:00Z");

function buildRun(overrides = {}) {
  return {
    runId: RUN_ID,
    area: "PUBLICATIONS",
    mode: "MIGRATE",
    options: { scope: "ALL", sourceSystems: ["MANUAL_UPLOAD"], includeExpired: false },
    status: "IN_PROGRESS",
    failureReason: null,
    startedAt: STARTED_AT,
    finishedAt: null,
    startedByEmail: "admin@example.com",
    tallies: [
      { recordType: "ARTEFACT", sourceTotal: 3, migrated: 2, skipped: 0, failed: 1 },
      { recordType: "FILE", sourceTotal: 4, migrated: 3, skipped: 1, failed: 0 }
    ],
    skips: [{ recordType: "FILE", reason: "ARTEFACT_NOT_MIGRATED", count: 1 }],
    ...overrides
  };
}

function buildSection(overrides = {}) {
  return {
    reason: "INVALID_PAYLOAD",
    label: "Payload is not valid for its list type",
    total: 1,
    page: 1,
    totalPages: 1,
    hasDetail: true,
    isExpanded: false,
    rows: [{ artefactId: "a-1", recordType: "Artefact", fileName: "", reason: "Payload is not valid for its list type", detail: "not valid JSON" }],
    ...overrides
  };
}

function buildNoteSection(overrides = {}) {
  return {
    reason: "NO_MATCH_LOCATION",
    label: "OG CaTH could not match the publication to a court",
    total: 1,
    page: 1,
    totalPages: 1,
    isExpanded: false,
    rows: [{ artefactId: "a-6", reason: "OG CaTH could not match the publication to a court", detail: "location NoMatch999" }],
    ...overrides
  };
}

function givenReport(overrides = {}) {
  vi.mocked(getPublicationMigrationRun).mockResolvedValue({
    run: buildRun(),
    sourceSummary: { artefacts: 15, flatFiles: 2, payloadKb: 1, byProvenance: {}, files: 4, bytes: 3072, bytesCopied: 2048, checksumOnlyFiles: 1 },
    totalFailures: 1,
    failureSections: [buildSection()],
    totalNotMigrated: 0,
    notMigratedSections: [],
    totalPublications: 2,
    ...overrides
  } as never);
}

describe("migration-publications-run page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { params: { runId: RUN_ID }, query: {} };
    res = { render: vi.fn(), status: vi.fn().mockReturnThis(), locals: { locale: "en" } };
  });

  function rendered() {
    return vi.mocked(res.render!).mock.calls[0][1] as Record<string, any>;
  }

  it("should require the system admin role", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  it("should render the run, its details, the data copied and a collapsed section per failure reason", async () => {
    // Arrange
    givenReport();

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getPublicationMigrationRun).toHaveBeenCalledWith(
      RUN_ID,
      { reason: undefined, page: 1 },
      50,
      expect.objectContaining({ csvHeadings: expect.any(Object) })
    );
    expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ pageTitle: en.pageTitle, totalFailures: 1 }));
    const view = rendered();
    expect(view.run).toMatchObject({ isInProgress: true, statusTag: { text: "In progress", classes: "govuk-tag--blue" } });
    expect(view.detailRows.map((row: { value: { text: string } }) => row.value.text)).toEqual([
      "Migration",
      "All publications; source systems: Manual upload",
      "30 November 2026 at 10:00",
      "admin@example.com",
      en.details.notFinished
    ]);
    expect(view.bytesRows).toEqual([
      { key: { text: en.bytes.found }, value: { text: "3.0 KB" } },
      { key: { text: en.bytes.copied }, value: { text: "2.0 KB" } },
      { key: { text: en.bytes.checksumOnly }, value: { text: "1" } }
    ]);
    expect(view.run.skipReasons).toEqual([{ reason: "Publication was not migrated", artefacts: 0, files: 1 }]);
    expect(view.failureHeadings.artefactId).toBe("OG CaTH artefact ID");
    expect(view.failureSections).toEqual([
      expect.objectContaining({
        id: "failures-invalid-payload",
        summary: "1 record",
        caption: "Failed records: Payload is not valid for its list type",
        csvHref: `/migration-publications-run/${RUN_ID}/failures?reason=INVALID_PAYLOAD`,
        pagination: undefined
      })
    ]);
    expect(view.csvHref).toBe(`/migration-publications-run/${RUN_ID}/failures`);
    expect(view.refreshHref).toBe(`/migration-publications-run/${RUN_ID}`);
    expect(view).toMatchObject({
      totalPublications: 2,
      publicationsCountText: "2 publications migrated",
      publicationsHref: `/migration-publications-run/${RUN_ID}/publications`,
      migrateAction: `/migration-publications-run/${RUN_ID}`,
      errors: undefined
    });
    expect(view.run.isMigratable).toBe(false);
  });

  it("should let a dry run that completed without a failure be migrated", async () => {
    // Arrange
    givenReport({ run: buildRun({ mode: "DRY_RUN", status: "COMPLETED", finishedAt: STARTED_AT }) });

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    const view = rendered();
    expect(view.run.isMigratable).toBe(true);
    expect(view.publicationsCountText).toBe("2 publications would be migrated");
  });

  it("should label a dry run's data as would be copied, and say when it was not counted", async () => {
    // Arrange
    givenReport({ run: buildRun({ mode: "DRY_RUN" }), sourceSummary: undefined });

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rendered().bytesRows).toEqual([
      { key: { text: en.bytes.found }, value: { text: en.bytes.notCountedYet } },
      { key: { text: en.bytes.wouldCopy }, value: { text: en.bytes.notCountedYet } },
      { key: { text: en.bytes.checksumOnly }, value: { text: en.bytes.notCountedYet } }
    ]);
  });

  it("should expand the requested reason at its page, with page links to that section", async () => {
    // Arrange
    req.query = { reason: "FILE_MISSING", page: "2" };
    givenReport({
      failureSections: [buildSection({ reason: "FILE_MISSING", label: "File is missing", total: 120, page: 2, totalPages: 3, isExpanded: true })]
    });

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getPublicationMigrationRun).toHaveBeenCalledWith(RUN_ID, { reason: "FILE_MISSING", page: 2 }, 50, expect.any(Object));
    const [section] = rendered().failureSections;
    expect(section.summary).toBe("120 records");
    expect(section.pagination.previous.href).toBe(`/migration-publications-run/${RUN_ID}?reason=FILE_MISSING&page=1#failures-file-missing`);
    expect(section.pagination.next.href).toBe(`/migration-publications-run/${RUN_ID}?reason=FILE_MISSING&page=3#failures-file-missing`);
    expect(section.pagination.items.map((item: { current: boolean }) => item.current)).toEqual([false, true, false]);
  });

  it("should leave out previous on the first page and next on the last", async () => {
    // Arrange
    givenReport({
      failureSections: [buildSection({ totalPages: 2, page: 1 }), buildSection({ reason: "WRITE_FAILED", totalPages: 2, page: 2 })]
    });

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    const [first, last] = rendered().failureSections;
    expect(first.pagination.previous).toBeUndefined();
    expect(last.pagination.next).toBeUndefined();
  });

  it("should treat a page that is not a positive number as page 1", async () => {
    // Arrange
    req.query = { page: "-3", reason: ["A", "B"] as never };
    givenReport();

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getPublicationMigrationRun).toHaveBeenCalledWith(RUN_ID, { reason: undefined, page: 1, note: undefined }, 50, expect.any(Object));
  });

  it("should render the not migrated sections with their detail", async () => {
    // Arrange
    givenReport({
      totalNotMigrated: 2,
      notMigratedSections: [buildNoteSection({ total: 2 })]
    });

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    const view = rendered();
    expect(view.notMigratedGroup).toEqual({
      total: 2,
      countText: "2 publications not migrated",
      csvHref: `/migration-publications-run/${RUN_ID}/notes?kind=NOT_MIGRATED`,
      sections: [
        expect.objectContaining({
          id: "not-migrated-no-match-location",
          summary: "2 records",
          caption: "Not migrated: OG CaTH could not match the publication to a court",
          csvHref: `/migration-publications-run/${RUN_ID}/notes?kind=NOT_MIGRATED&reason=NO_MATCH_LOCATION`,
          csvHiddenText: ": OG CaTH could not match the publication to a court",
          hasDetail: true,
          pagination: undefined
        })
      ]
    });
    expect(view.notMigrated.heading).toBe(en.notMigrated.heading);
  });

  it("should request a note section's page with its own parameters, and link pages back to that section", async () => {
    // Arrange
    req.query = { reason: "FILE_MISSING", page: "2", noteKind: "NOT_MIGRATED", noteReason: "TEST_LOCATION", notePage: "3" };
    givenReport({
      totalNotMigrated: 120,
      notMigratedSections: [buildNoteSection({ reason: "TEST_LOCATION", label: "Test court in OG CaTH", total: 120, page: 3, totalPages: 3, isExpanded: true })]
    });

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getPublicationMigrationRun).toHaveBeenCalledWith(
      RUN_ID,
      { reason: "FILE_MISSING", page: 2, note: { kind: "NOT_MIGRATED", reason: "TEST_LOCATION", page: 3 } },
      50,
      expect.any(Object)
    );
    const [section] = rendered().notMigratedGroup.sections;
    expect(section.isExpanded).toBe(true);
    expect(section.pagination.landmarkLabel).toBe("Pages of publications not migrated: Test court in OG CaTH");
    expect(section.pagination.previous.href).toBe(
      `/migration-publications-run/${RUN_ID}?noteKind=NOT_MIGRATED&noteReason=TEST_LOCATION&notePage=2#not-migrated-test-location`
    );
    expect(section.pagination.next).toBeUndefined();
  });

  it.each([
    ["no note reason", { noteKind: "NOT_MIGRATED", notePage: "2" }],
    ["no note kind", { noteReason: "TEST_LOCATION" }],
    ["a repeated note reason", { noteKind: "NOT_MIGRATED", noteReason: ["A", "B"] }]
  ])("should request no note page for %s", async (_name, query) => {
    // Arrange
    req.query = query as Request["query"];
    givenReport();

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getPublicationMigrationRun).toHaveBeenCalledWith(RUN_ID, { reason: undefined, page: 1, note: undefined }, 50, expect.any(Object));
  });

  it("should treat a note page that is not a positive number as page 1", async () => {
    // Arrange
    req.query = { noteKind: "NOT_MIGRATED", noteReason: "TEST_LOCATION", notePage: "abc" };
    givenReport();

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getPublicationMigrationRun).toHaveBeenCalledWith(
      RUN_ID,
      expect.objectContaining({ note: { kind: "NOT_MIGRATED", reason: "TEST_LOCATION", page: 1 } }),
      50,
      expect.any(Object)
    );
  });

  it("should return a 404 page for a run that is not a publications run", async () => {
    // Arrange
    vi.mocked(getPublicationMigrationRun).mockResolvedValue(undefined);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404");
  });

  it("should render Welsh content and keep the language on links", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    givenReport();

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    const view = rendered();
    expect(view).toMatchObject({ pageTitle: cy.pageTitle, lngParam: "?lng=cy" });
    expect(view.csvHref).toBe(`/migration-publications-run/${RUN_ID}/failures?lng=cy`);
    expect(view.publicationsHref).toBe(`/migration-publications-run/${RUN_ID}/publications?lng=cy`);
    expect(view.migrateAction).toBe(`/migration-publications-run/${RUN_ID}?lng=cy`);
    expect(view.failureSections[0].csvHref).toBe(`/migration-publications-run/${RUN_ID}/failures?reason=INVALID_PAYLOAD&lng=cy`);
  });

  it("should render the note sections in Welsh and keep the language on their links", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    givenReport({
      totalNotMigrated: 2,
      notMigratedSections: [buildNoteSection({ reason: "TEST_LOCATION", label: "x", total: 2, totalPages: 2, page: 1 })]
    });

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    const { notMigratedGroup } = rendered();
    expect(notMigratedGroup.countText).toBe(cy.notMigrated.count(2));
    expect(notMigratedGroup.csvHref).toBe(`/migration-publications-run/${RUN_ID}/notes?kind=NOT_MIGRATED&lng=cy`);
    expect(notMigratedGroup.sections[0].csvHref).toBe(`/migration-publications-run/${RUN_ID}/notes?kind=NOT_MIGRATED&reason=TEST_LOCATION&lng=cy`);
    expect(notMigratedGroup.sections[0].pagination.next.href).toBe(
      `/migration-publications-run/${RUN_ID}?noteKind=NOT_MIGRATED&noteReason=TEST_LOCATION&notePage=2&lng=cy#not-migrated-test-location`
    );
  });

  describe("POST", () => {
    const postHandler = POST[POST.length - 1];
    const OPTIONS = { scope: "ALL", sourceSystems: [], includeExpired: false };
    const COUNTS = { artefacts: 8, jsonPayloads: 6, flatFiles: 2, payloadKb: 10 };

    beforeEach(() => {
      req = { params: { runId: RUN_ID }, query: {}, session: {} as never };
      res = { render: vi.fn(), redirect: vi.fn(), status: vi.fn().mockReturnThis(), locals: { locale: "en" } };
    });

    it("should require the system admin role", () => {
      expect(POST).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
    });

    it("should count OG CaTH for the dry run's options and go to the confirmation page", async () => {
      // Arrange
      vi.mocked(findMigratablePublicationDryRunOptions).mockResolvedValue(OPTIONS as never);
      vi.mocked(previewPublicationMigration).mockResolvedValue({ kind: "ready", counts: COUNTS });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(findMigratablePublicationDryRunOptions).toHaveBeenCalledWith(RUN_ID);
      expect(previewPublicationMigration).toHaveBeenCalledWith(OPTIONS);
      expect(req.session?.migrationPublications?.pendingConfirmation).toEqual({
        options: OPTIONS,
        countedAt: expect.any(String),
        counts: COUNTS,
        publication: undefined
      });
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications-confirm");
    });

    it("should keep the Welsh language on the way to the confirmation page", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(findMigratablePublicationDryRunOptions).mockResolvedValue(OPTIONS as never);
      vi.mocked(previewPublicationMigration).mockResolvedValue({ kind: "ready", counts: COUNTS });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications-confirm?lng=cy");
    });

    it("should go back to Migration > Publications when the run cannot be migrated", async () => {
      // Arrange
      vi.mocked(findMigratablePublicationDryRunOptions).mockResolvedValue(undefined);

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(previewPublicationMigration).not.toHaveBeenCalled();
      expect(req.session?.migrationPublications).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications");
    });

    it("should go back to Migration > Publications when OG CaTH is not configured", async () => {
      // Arrange
      vi.mocked(findMigratablePublicationDryRunOptions).mockResolvedValue(OPTIONS as never);
      vi.mocked(previewPublicationMigration).mockResolvedValue({ kind: "not-configured" });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications");
    });

    it.each([
      ["OG CaTH timed out", { kind: "unavailable", reason: "timeout" }, "OG CaTH took too long to answer"],
      ["OG CaTH could not be reached", { kind: "unavailable", reason: "unreachable" }, "OG CaTH"],
      ["the publication is no longer in OG CaTH", { kind: "not-found" }, en.lookupNotFound]
    ])("should show the run again with an error when %s", async (_label, preview, message) => {
      // Arrange
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(findMigratablePublicationDryRunOptions).mockResolvedValue(OPTIONS as never);
      vi.mocked(previewPublicationMigration).mockResolvedValue(preview as never);
      givenReport();

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).not.toHaveBeenCalled();
      expect(req.session?.migrationPublications).toBeUndefined();
      expect(rendered().errors).toEqual([{ text: expect.stringContaining(message) }]);
      consoleErrorSpy.mockRestore();
    });
  });
});
