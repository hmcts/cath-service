import {
  checkForNewPublications,
  findRecentPublicationRuns,
  getPublicationMigrationSummary,
  isPublicationSourceConfigured,
  previewPublicationMigration,
  publicationMigrationCy,
  recoverStaleRuns,
  startPublicationMigration,
  validatePublicationMigrationRequest
} from "@hmcts/migration";
import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/migration")>();
  return {
    ...actual,
    validatePublicationMigrationRequest: vi.fn(actual.validatePublicationMigrationRequest),
    checkForNewPublications: vi.fn(),
    findRecentPublicationRuns: vi.fn(),
    getPublicationMigrationSummary: vi.fn(),
    isPublicationSourceConfigured: vi.fn(),
    isOgTestUploadEnabled: vi.fn(() => false),
    previewPublicationMigration: vi.fn(),
    recoverStaleRuns: vi.fn(),
    startPublicationMigration: vi.fn()
  };
});

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: {
    MIGRATE_PUBLICATIONS: "Migrate publications",
    MIGRATE_PUBLICATIONS_DRY_RUN: "Migrate publications dry run",
    MIGRATE_PUBLICATIONS_CHECK_NEW_DATA: "Migrate publications check for new data"
  }
}));

const TEMPLATE = "migration-publications/index";
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const ARTEFACT_ID = "1b2c3d4e-0000-4000-8000-000000000001";
const STARTED_AT = new Date("2026-11-30T10:00:00Z");
const ADMIN = { id: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };
const ALL = { scope: "ALL", sourceSystems: [], includeExpired: false };
const COUNTS = { selected: 14, notInAiCath: 6, newerInOgCath: 1, alreadyInAiCath: 2, cannotBeMapped: 5, payloadKb: 3 };

function buildRun(overrides = {}) {
  return {
    runId: RUN_ID,
    area: "PUBLICATIONS",
    mode: "DRY_RUN",
    options: ALL,
    status: "COMPLETED_WITH_ERRORS",
    failureReason: null,
    startedAt: STARTED_AT,
    finishedAt: STARTED_AT,
    startedByEmail: "admin@example.com",
    tallies: [
      { recordType: "ARTEFACT", sourceTotal: 14, migrated: 5, skipped: 0, failed: 9 },
      { recordType: "FILE", sourceTotal: 19, migrated: 8, skipped: 10, failed: 1 }
    ],
    skips: [],
    ...overrides
  };
}

const EMPTY_SUMMARY = { aiCath: { artefacts: 40, flatFiles: 3, byProvenance: { SNL: 40 } }, activeRun: null };

describe("migration-publications page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];
  const postHandler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {}, query: {}, session: {} as Request["session"], user: ADMIN as Request["user"] };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(isPublicationSourceConfigured).mockReturnValue(true);
    vi.mocked(getPublicationMigrationSummary).mockResolvedValue(EMPTY_SUMMARY);
    vi.mocked(findRecentPublicationRuns).mockResolvedValue([]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function rendered() {
    return vi.mocked(res.render!).mock.calls[0][1] as Record<string, any>;
  }

  it("should require the system admin role on GET and POST", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
    expect(POST).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  describe("GET", () => {
    it("should recover stale runs, then render the summary, form and history", async () => {
      // Arrange
      vi.mocked(findRecentPublicationRuns).mockResolvedValue([buildRun()] as never);

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(recoverStaleRuns).toHaveBeenCalled();
      expect(vi.mocked(recoverStaleRuns).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(getPublicationMigrationSummary).mock.invocationCallOrder[0]);
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ pageTitle: en.pageTitle, isConfigured: true, lngParam: "" }));
      const view = rendered();
      expect(view.countRows.map((row: { text: string }[]) => row.map((cell) => cell.text))).toEqual([
        ["Artefacts", "Not counted yet", "40"],
        ["Flat files", "Not counted yet", "3"],
        ["Publication files", "Not counted yet", "Not tracked"]
      ]);
      expect(view.countsHint).toBe(en.ogNotCounted);
      expect(view.breakdownRows).toEqual([[{ text: "SNL" }, { text: "Not counted yet", format: "numeric" }, { text: "40", format: "numeric" }]]);
      expect(view.summaryRows).toEqual([
        { key: { text: "New data available" }, value: { text: en.summary.newDataNotChecked } },
        { key: { text: "Last run" }, value: { text: "No runs yet" } }
      ]);
      expect(view.sourceSystemItems.map((item: { value: string }) => item.value)).toEqual([
        "SNL",
        "COMMON_PLATFORM",
        "CP_CATH",
        "PDDA",
        "MANUAL_UPLOAD",
        "OTHER"
      ]);
      expect(view.history).toEqual([
        expect.objectContaining({
          runId: RUN_ID,
          isDryRun: true,
          optionsText: "All publications; source systems: all source systems",
          artefactCounts: ["5 would migrate", "0 skipped", "9 would fail"],
          fileCounts: ["8 would migrate", "10 skipped", "1 would fail"],
          href: `/migration-publications-run/${RUN_ID}`
        })
      ]);
      expect(view.data).toEqual({ sourceSystems: [], courtLocationId: "", courtText: "" });
    });

    it("should show OG CaTH counts, the breakdown by source system, the last run and a banner when it needs attention", async () => {
      // Arrange
      vi.mocked(getPublicationMigrationSummary).mockResolvedValue({
        aiCath: { artefacts: 5, flatFiles: 2, byProvenance: { MANUAL_UPLOAD: 2, E2E_NEW: 3 } },
        ogCath: {
          artefacts: 15,
          flatFiles: 2,
          byProvenance: { MANUAL_UPLOAD: 4, SNL: 4 },
          asAt: STARTED_AT,
          files: { count: 19, bytes: 2048, asAt: STARTED_AT }
        },
        lastRun: buildRun({ mode: "MIGRATE", status: "FAILED", failureReason: "SOURCE_UNAVAILABLE" }),
        activeRun: null
      } as never);

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      const view = rendered();
      expect(view.countRows.map((row: { text: string }[]) => row.map((cell) => cell.text))).toEqual([
        ["Artefacts", "15", "5"],
        ["Flat files", "2", "2"],
        ["Publication files", "19 (2.0 KB)", "Not tracked"]
      ]);
      expect(view.countsHint).toContain("30 November 2026 at 10:00");
      expect(view.breakdownRows.map((row: { text: string }[]) => row.map((cell) => cell.text))).toEqual([
        ["E2E_NEW", "0", "3"],
        ["Manual upload", "4", "2"],
        ["SNL", "4", "0"]
      ]);
      expect(view.summaryRows[1].value.text).toBe("Migration at 30 November 2026 at 10:00 by admin@example.com (Failed)");
      expect(view.latestRunBanner).toEqual({
        title: en.latestRunProblem,
        text: "The run started at 30 November 2026 at 10:00 finished as failed. OG CaTH could not be reached",
        href: `/migration-publications-run/${RUN_ID}`
      });
    });

    it("should show the latest Check for new data in the summary", async () => {
      // Arrange
      req.session = { migrationPublications: { newDataCheck: { checkedAt: STARTED_AT.toISOString(), options: ALL, counts: COUNTS } } } as never;

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().summaryRows[0].value.text).toBe(
        "6 not yet in AI CaTH and 1 newer in OG CaTH, before their files are checked (All publications; source systems: all source systems), checked at 30 November 2026 at 10:00"
      );
    });

    it("should link to a migration in progress in any area", async () => {
      // Arrange
      vi.mocked(getPublicationMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        activeRun: { runId: RUN_ID, area: "USERS", mode: "MIGRATE", startedByEmail: "other@example.com", startedAt: STARTED_AT }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().activeRun).toEqual({
        text: "A migration of users is already in progress, started by other@example.com at 30 November 2026 at 10:00.",
        href: `/migration-users-run/${RUN_ID}`
      });
    });

    it("should render Welsh content and keep the language on links", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(findRecentPublicationRuns).mockResolvedValue([buildRun()] as never);

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered()).toMatchObject({ pageTitle: cy.pageTitle, lngParam: "?lng=cy", scopeLabels: publicationMigrationCy.scopes });
      expect(rendered().history[0].href).toBe(`/migration-publications-run/${RUN_ID}?lng=cy`);
    });
  });

  describe("POST", () => {
    it("should re-render with the not configured text when there is no source", async () => {
      // Arrange
      vi.mocked(isPublicationSourceConfigured).mockReturnValue(false);
      req.body = { scope: "ALL" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().isConfigured).toBe(false);
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(startPublicationMigration).not.toHaveBeenCalled();
    });

    it("should re-render with the error summary and keep the answers when the options are invalid", async () => {
      // Arrange
      req.body = {
        scope: "DATE_RANGE",
        "dateFrom-day": "2",
        "dateFrom-month": "3",
        "dateFrom-year": "2026",
        "dateTo-day": "1",
        "dateTo-month": "3",
        "dateTo-year": "2026",
        sourceSystems: "PDDA"
      };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered()).toMatchObject({
        errors: [{ text: en.validation.fromAfterTo, href: "#dateFrom-day" }],
        data: { scope: "DATE_RANGE", "dateFrom-day": "2", sourceSystems: ["PDDA"] }
      });
      expect(req.auditMetadata).toEqual({ action: "Migrate publications dry run" });
    });

    it("should count OG CaTH once, hold the options and counts in the session and go to the confirmation page", async () => {
      // Arrange
      req.body = { scope: "ALL", sourceSystems: ["SNL", "PDDA"], includeExpired: "true", action: "start" };
      res.locals = { locale: "cy" };
      const counts = { artefacts: 3, jsonPayloads: 2, flatFiles: 1, payloadKb: 4 };
      vi.mocked(previewPublicationMigration).mockResolvedValue({ kind: "ready", counts });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      const options = { scope: "ALL", sourceSystems: ["SNL", "PDDA"], includeExpired: true };
      expect(previewPublicationMigration).toHaveBeenCalledWith(options);
      expect(req.session.migrationPublications?.pendingConfirmation).toEqual({ options, countedAt: expect.any(String), counts, publication: undefined });
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications-confirm?lng=cy");
      expect(startPublicationMigration).not.toHaveBeenCalled();
    });

    it("should show a field error, without going to the confirmation page, when the individual publication is not in OG CaTH", async () => {
      // Arrange
      req.body = { scope: "INDIVIDUAL", artefactId: ARTEFACT_ID, action: "start" };
      vi.mocked(previewPublicationMigration).mockResolvedValue({ kind: "not-found" });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered()).toMatchObject({
        errors: [{ text: en.lookupErrors.notFound, href: "#artefactId" }],
        fieldErrors: { artefactId: { text: en.lookupErrors.notFound } },
        data: { scope: "INDIVIDUAL", artefactId: ARTEFACT_ID }
      });
      expect(req.session.migrationPublications?.pendingConfirmation).toBeUndefined();
      expect(req.auditMetadata).toEqual({ shouldLog: false });
    });

    it.each([
      ["unreachable", "OG CaTH could not be reached. Try again later."],
      ["timeout", "OG CaTH took too long to answer. It may be busy counting a large number of publications. Try again in a few minutes."]
    ] as const)("should show an error without a link when OG CaTH is %s on Start migration", async (reason, text) => {
      // Arrange
      req.body = { scope: "ALL", action: "start" };
      vi.mocked(previewPublicationMigration).mockResolvedValue({ kind: "unavailable", reason });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().errors).toEqual([{ text }]);
      expect(res.redirect).not.toHaveBeenCalled();
      expect(req.auditMetadata).toEqual({ shouldLog: false });
    });

    it("should re-render without an error when the source stops being configured on Start migration", async () => {
      // Arrange
      req.body = { scope: "ALL", action: "start" };
      vi.mocked(previewPublicationMigration).mockResolvedValue({ kind: "not-configured" });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().errors).toBeUndefined();
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it("should start a dry run, audit it and go to its run page", async () => {
      // Arrange
      req.body = { scope: "INDIVIDUAL", artefactId: ARTEFACT_ID, action: "dryRun" };
      vi.mocked(startPublicationMigration).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startPublicationMigration).toHaveBeenCalledWith({
        mode: "DRY_RUN",
        options: { scope: "INDIVIDUAL", artefactId: ARTEFACT_ID },
        actor: { userId: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" }
      });
      expect(req.auditMetadata).toEqual({
        shouldLog: true,
        action: "Migrate publications dry run",
        entityInfo: `Run ID: ${RUN_ID}; Mode: DRY_RUN; Scope: INDIVIDUAL; Artefact id: ${ARTEFACT_ID}`
      });
      expect(res.redirect).toHaveBeenCalledWith(`/migration-publications-run/${RUN_ID}`);
    });

    it("should dry run one court's publications, describing the court in the audit entry", async () => {
      // Arrange
      req.body = { scope: "ALL", locationId: "240", "court-display": "Oxford Combined Court Centre", action: "dryRun" };
      const court = { locationId: 240, locationName: "Oxford Combined Court Centre", locationWelshName: "Canolfan Llys Cyfun Rhydychen" };
      vi.mocked(validatePublicationMigrationRequest).mockResolvedValueOnce({ kind: "valid", options: { ...ALL, sourceSystems: [], ...court } });
      vi.mocked(startPublicationMigration).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(validatePublicationMigrationRequest).toHaveBeenCalledWith(req.body, en.validation);
      expect(vi.mocked(startPublicationMigration).mock.calls[0][0].options).toEqual({ scope: "ALL", sourceSystems: [], includeExpired: false, ...court });
      expect(req.auditMetadata?.entityInfo).toContain("Location id: 240; Location name: Oxford Combined Court Centre");
      expect(res.redirect).toHaveBeenCalledWith(`/migration-publications-run/${RUN_ID}`);
    });

    it("should show a court error, and keep what was typed, when a court was typed but not chosen", async () => {
      // Arrange
      req.body = { scope: "ALL", locationId: "", "court-display": "Oxf", action: "dryRun" };
      vi.mocked(validatePublicationMigrationRequest).mockResolvedValueOnce({
        kind: "invalid",
        errors: [{ text: en.validation.courtNotSelected, href: "#court" }],
        fieldErrors: { court: { text: en.validation.courtNotSelected, highlight: [] } }
      });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startPublicationMigration).not.toHaveBeenCalled();
      expect(rendered()).toMatchObject({
        errors: [{ text: en.validation.courtNotSelected, href: "#court" }],
        fieldErrors: { court: { text: en.validation.courtNotSelected } },
        data: { courtText: "Oxf", courtLocationId: "" }
      });
    });

    it("should keep the chosen court's ID and name when the form is shown again", async () => {
      // Arrange
      req.body = { scope: "DATE_RANGE", locationId: "240", "court-display": "Oxford Combined Court Centre" };
      vi.mocked(validatePublicationMigrationRequest).mockResolvedValueOnce({
        kind: "invalid",
        errors: [{ text: en.validation.dateFrom.required, href: "#dateFrom-day" }],
        fieldErrors: {}
      });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().data).toMatchObject({ courtLocationId: "240", courtText: "Oxford Combined Court Centre" });
    });

    it("should dry run when the form is submitted without an action", async () => {
      // Arrange
      req.body = { scope: "ALL" };
      vi.mocked(startPublicationMigration).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(vi.mocked(startPublicationMigration).mock.calls[0][0].mode).toBe("DRY_RUN");
    });

    it("should return to the page without an audit entry when another migration is running", async () => {
      // Arrange
      req.body = { scope: "ALL", action: "dryRun" };
      vi.mocked(startPublicationMigration).mockResolvedValue({ kind: "already-running", activeRun: null });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications");
    });

    it("should not start a dry run when the user has gone from the request", async () => {
      // Arrange
      req.body = { scope: "ALL", action: "dryRun" };
      req.user = undefined;

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startPublicationMigration).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications");
    });

    it("should check for new data with the chosen options, keep the result and audit it, without starting a run", async () => {
      // Arrange
      req.body = { scope: "ALL", sourceSystems: "MANUAL_UPLOAD", action: "checkNewData" };
      vi.mocked(checkForNewPublications).mockResolvedValue({ kind: "checked", counts: COUNTS });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      const options = { scope: "ALL", sourceSystems: ["MANUAL_UPLOAD"], includeExpired: false };
      expect(checkForNewPublications).toHaveBeenCalledWith(options);
      expect(startPublicationMigration).not.toHaveBeenCalled();
      expect(req.session.migrationPublications?.newDataCheck).toEqual({ checkedAt: expect.any(String), options, counts: COUNTS });
      expect(req.auditMetadata).toEqual({
        shouldLog: true,
        action: "Migrate publications check for new data",
        entityInfo:
          "All publications; source systems: Manual upload; Selected: 14; Not in AI CaTH: 6; Newer in OG CaTH: 1; Already in AI CaTH: 2; Cannot be mapped: 5"
      });
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications");
    });

    it("should show OG CaTH could not be reached when Check for new data cannot fetch", async () => {
      // Arrange
      req.body = { scope: "ALL", action: "checkNewData" };
      vi.mocked(checkForNewPublications).mockResolvedValue({ kind: "unavailable", reason: "unreachable" });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().errors).toEqual([{ text: "OG CaTH could not be reached. Try again later." }]);
      expect(req.auditMetadata).toEqual({ shouldLog: false });
    });

    it("should re-render without an error when the source stops being configured during Check for new data", async () => {
      // Arrange
      req.body = { scope: "ALL", action: "checkNewData" };
      vi.mocked(checkForNewPublications).mockResolvedValue({ kind: "not-configured" });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().errors).toBeUndefined();
    });
  });
});
