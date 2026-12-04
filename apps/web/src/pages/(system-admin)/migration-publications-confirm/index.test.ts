import { previewPublicationMigration, startPublicationMigration } from "@hmcts/migration";
import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/migration")>()),
  previewPublicationMigration: vi.fn(),
  startPublicationMigration: vi.fn()
}));

vi.mock("@hmcts/system-admin-pages", () => ({ AuditLogAction: { MIGRATE_PUBLICATIONS: "Migrate publications" } }));

const TEMPLATE = "migration-publications-confirm/index";
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const ARTEFACT_ID = "1b2c3d4e-0000-4000-8000-000000000001";
const ADMIN = { id: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };
const ALL = { scope: "ALL" as const, sourceSystems: ["SNL" as const], includeExpired: false };
const INDIVIDUAL = { scope: "INDIVIDUAL" as const, artefactId: ARTEFACT_ID };
const COUNTS = { artefacts: 14, jsonPayloads: 12, flatFiles: 2, payloadKb: 1.5 };
const COUNTED_AT = "2026-12-01T10:00:00.000Z";

const PUBLICATION = {
  artefactId: ARTEFACT_ID,
  listType: "CIVIL_DAILY_CAUSE_LIST",
  locationId: "240",
  provenance: "MANUAL_UPLOAD",
  type: "LIST",
  sensitivity: "INTERNAL",
  language: "BI_LINGUAL",
  contentDate: "2026-06-10T00:00:00Z",
  displayFrom: "2026-06-09T00:00:00Z",
  displayTo: undefined,
  lastReceivedDate: "2026-06-09T10:00:00Z",
  isExpired: true,
  isFlatFile: false,
  mappingErrors: [{ reason: "UNMAPPED_SENSITIVITY" as const, detail: "sensitivity INTERNAL" }],
  payload: { fileType: "JSON", fileName: "list.json", payloadKb: 2 }
};

describe("migration-publications-confirm page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];
  const postHandler = POST[POST.length - 1];

  function pending(options: unknown = ALL, extra: Record<string, unknown> = {}) {
    return { migrationPublications: { pendingConfirmation: { options, countedAt: COUNTED_AT, counts: COUNTS, ...extra } } } as unknown as Request["session"];
  }

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {}, query: {}, session: pending(), user: ADMIN as Request["user"] };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.spyOn(console, "error").mockImplementation(() => {});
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
    it("should go back to the publications page when nothing is waiting to be confirmed", async () => {
      // Arrange
      req.session = {} as Request["session"];

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications");
    });

    it("should show the selection, the counts, the payload size and when they were counted, without calling OG CaTH", async () => {
      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(previewPublicationMigration).not.toHaveBeenCalled();
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ pageTitle: en.pageTitle, ogPublication: undefined }));
      expect(rendered().selectionRows.map((row: { value: { text: string } }) => row.value.text)).toEqual([
        "All publications; source systems: SNL",
        "14",
        "12",
        "2",
        "1.5 KB",
        "1 December 2026 at 10:00"
      ]);
    });

    it("should render the same counts again on a reload, still without calling OG CaTH", async () => {
      // Act
      await getHandler(req as Request, res as Response, vi.fn());
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(previewPublicationMigration).not.toHaveBeenCalled();
      expect(vi.mocked(res.render!).mock.calls[1][1]).toEqual(vi.mocked(res.render!).mock.calls[0][1]);
    });

    it("should preview an individual publication with its details, mapping errors and expected file", async () => {
      // Arrange
      req.session = pending(INDIVIDUAL, { publication: PUBLICATION });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      const { ogPublication } = rendered();
      expect(ogPublication.isExpired).toBe(true);
      expect(ogPublication.rows.map((row: { value: { text: string } }) => row.value.text)).toEqual([
        ARTEFACT_ID,
        "CIVIL_DAILY_CAUSE_LIST",
        "240",
        "Manual upload",
        "LIST",
        "INTERNAL",
        "BI_LINGUAL",
        "10 June 2026",
        "9 June 2026 at 01:00",
        "Not set",
        "9 June 2026 at 11:00"
      ]);
      expect(ogPublication.mappingErrors).toEqual(["Sensitivity has no equivalent in AI CaTH: sensitivity INTERNAL"]);
      expect(ogPublication.fileRows).toEqual([[{ text: "JSON publication" }, { text: "list.json" }, { text: "2.0 KB", format: "numeric" }]]);
    });

    it("should render in Welsh", async () => {
      // Arrange
      res.locals = { locale: "cy" };

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered()).toMatchObject({ pageTitle: cy.pageTitle, lngParam: "?lng=cy" });
    });
  });

  describe("POST", () => {
    it("should start the migration, audit it, clear the waiting options and go to the run page", async () => {
      // Arrange
      req.body = { action: "confirm" };
      vi.mocked(startPublicationMigration).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startPublicationMigration).toHaveBeenCalledWith({
        mode: "MIGRATE",
        options: ALL,
        actor: { userId: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" }
      });
      expect(req.session.migrationPublications?.pendingConfirmation).toBeUndefined();
      expect(req.auditMetadata).toEqual({
        shouldLog: true,
        action: "Migrate publications",
        entityInfo: `Run ID: ${RUN_ID}; Mode: MIGRATE; Scope: ALL; Source systems: SNL; Include expired: false`
      });
      expect(res.redirect).toHaveBeenCalledWith(`/migration-publications-run/${RUN_ID}`);
    });

    it("should go back without starting anything when cancelled", async () => {
      // Arrange
      req.body = { action: "cancel" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startPublicationMigration).not.toHaveBeenCalled();
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications");
    });

    it("should go back without starting anything when the options have gone", async () => {
      // Arrange
      req.session = {} as Request["session"];
      req.body = { action: "confirm" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startPublicationMigration).not.toHaveBeenCalled();
    });

    it("should go back without starting anything when the user has gone from the request", async () => {
      // Arrange
      req.body = { action: "confirm" };
      req.user = undefined;

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startPublicationMigration).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications");
    });

    it("should go back without an audit entry when another migration holds the lock", async () => {
      // Arrange
      req.body = { action: "confirm" };
      res.locals = { locale: "cy" };
      vi.mocked(startPublicationMigration).mockResolvedValue({ kind: "already-running", activeRun: null });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications?lng=cy");
    });
  });
});
