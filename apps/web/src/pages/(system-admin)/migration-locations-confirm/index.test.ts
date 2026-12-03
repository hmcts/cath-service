import { getUsableDryRun, type RunSummary, runMigration } from "@hmcts/location-migration";
import { logAction } from "@hmcts/system-admin-pages";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/location-migration", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/location-migration")>();
  return {
    describeRunForAudit: actual.describeRunForAudit,
    isRunId: actual.isRunId,
    getUsableDryRun: vi.fn(),
    runMigration: vi.fn()
  };
});

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: { LOCATION_MIGRATION: "Location migration" },
  logAction: vi.fn()
}));

const TEMPLATE = "migration-locations-confirm/index";
const DRY_RUN_ID = "0b0f3a7e-6a3c-4d43-9b1e-2f6f1a1c2d3e";
const RUN_ID = "1b0f3a7e-6a3c-4d43-9b1e-2f6f1a1c2d3e";
const COUNTS = { ogLocations: 300, aiLocations: 27, added: 280, changed: 5, idChanged: 10, removed: 3, unchanged: 2, notRemoved: 1 };
const USER = { id: "user-1", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };

function dryRun(): RunSummary {
  return {
    id: DRY_RUN_ID,
    isDryRun: true,
    status: "COMPLETED",
    startedAt: new Date("2026-12-03T10:05:00Z"),
    completedAt: new Date("2026-12-03T10:05:09Z"),
    startedByEmail: "admin@example.com",
    dryRunId: null,
    failureReason: null,
    counts: COUNTS,
    blockingIssueCount: 0,
    movedRecords: { artefacts: 40, archivedArtefacts: 3, subscriptions: 12, locationMetadata: 2 },
    notRemoved: [],
    planHash: "a".repeat(64),
    hasExcel: true
  };
}

function rendered(res: Partial<Response>) {
  return vi.mocked(res.render as (view: string, options: Record<string, any>) => void).mock.calls[0][1];
}

describe("migration-locations-confirm page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];
  const postHandler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {}, query: {}, user: USER as Request["user"] };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(getUsableDryRun).mockResolvedValue(dryRun());
    vi.mocked(runMigration).mockResolvedValue({ kind: "completed", runId: RUN_ID, isDryRun: false, counts: COUNTS, blockingIssueCount: 0 });
  });

  it("should require the system admin role on GET and POST", () => {
    // Assert
    expect(GET).toHaveLength(2);
    expect(POST).toHaveLength(2);
  });

  describe("GET", () => {
    it("should render the location counts and records that will move for a usable dry run", async () => {
      // Arrange
      req.query = { dryRunId: DRY_RUN_ID };

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(getUsableDryRun).toHaveBeenCalledWith(DRY_RUN_ID);
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({ pageTitle: en.pageTitle, dryRunId: DRY_RUN_ID, cancelHref: "/migration-locations" })
      );
      const view = rendered(res);
      expect(view.countRows.map((row: { value: { text: string } }) => row.value.text)).toEqual(["280", "5", "10", "3", "2", "1"]);
      expect(view.movedRows).toEqual([
        { key: { text: en.moved.artefacts }, value: { text: "40" } },
        { key: { text: en.moved.archivedArtefacts }, value: { text: "3" } },
        { key: { text: en.moved.subscriptions }, value: { text: "12" } },
        { key: { text: en.moved.locationMetadata }, value: { text: "2" } }
      ]);
    });

    it.each([
      ["missing", {}],
      ["not a UUID", { dryRunId: "not-a-uuid" }],
      ["repeated", { dryRunId: [DRY_RUN_ID, DRY_RUN_ID] }]
    ])("should redirect back without a lookup when the dryRunId is %s", async (_label, query) => {
      // Arrange
      req.query = query as Request["query"];

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(getUsableDryRun).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/migration-locations");
    });

    it("should redirect back, keeping Welsh, when the dry run cannot be used", async () => {
      // Arrange
      req.query = { dryRunId: DRY_RUN_ID };
      res.locals = { locale: "cy" };
      vi.mocked(getUsableDryRun).mockResolvedValue(null);

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-locations?lng=cy");
      expect(res.render).not.toHaveBeenCalled();
    });

    it("should render Welsh content", async () => {
      // Arrange
      req.query = { dryRunId: DRY_RUN_ID };
      res.locals = { locale: "cy" };

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered(res)).toMatchObject({ pageTitle: cy.pageTitle, cancelHref: "/migration-locations?lng=cy" });
    });
  });

  describe("POST", () => {
    it("should run the migration for the confirmed dry run, audit it, opt out of the generic audit entry and redirect", async () => {
      // Arrange
      req.body = { dryRunId: DRY_RUN_ID };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(runMigration).toHaveBeenCalledWith({ userId: "user-1", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" }, DRY_RUN_ID);
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(logAction).toHaveBeenCalledWith({
        userId: "user-1",
        userEmail: "admin@example.com",
        userRole: "SYSTEM_ADMIN",
        userProvenance: "SSO",
        action: "Location migration",
        details: `Run: ${RUN_ID}; Status: Completed; OG: 300; AI: 27; Added: 280; Changed: 5; ID changed: 10; Removed: 3; Unchanged: 2; Not removed: 1`
      });
      expect(res.redirect).toHaveBeenCalledWith("/migration-locations");
    });

    it("should redirect after a failed migration, keeping Welsh, and audit the failure", async () => {
      // Arrange
      req.body = { dryRunId: DRY_RUN_ID };
      res.locals = { locale: "cy" };
      vi.mocked(runMigration).mockResolvedValue({ kind: "failed", runId: RUN_ID, isDryRun: false, reason: "plan-changed", counts: null });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(logAction).toHaveBeenCalledWith(expect.objectContaining({ details: `Run: ${RUN_ID}; Status: Failed; Reason: plan-changed` }));
      expect(res.redirect).toHaveBeenCalledWith("/migration-locations?lng=cy");
    });

    it("should reject an invalid dryRunId without running anything, audit it and show an error with a link back", async () => {
      // Arrange
      req.body = { dryRunId: "'; DROP TABLE location; --" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(runMigration).not.toHaveBeenCalled();
      expect(logAction).toHaveBeenCalledWith(expect.objectContaining({ details: "Status: Rejected; Reason: stale-dry-run" }));
      expect(rendered(res)).toMatchObject({ dryRunId: null, errors: [{ text: en.rejections.staleDryRun, href: "#return-link" }] });
    });

    it("should re-render with the counts and an error when another run is in progress", async () => {
      // Arrange
      req.body = { dryRunId: DRY_RUN_ID };
      vi.mocked(runMigration).mockResolvedValue({ kind: "rejected", reason: "already-running" });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).not.toHaveBeenCalled();
      expect(rendered(res)).toMatchObject({ dryRunId: DRY_RUN_ID, errors: [{ text: en.rejections.alreadyRunning, href: "#start-migration" }] });
    });

    it("should still redirect when the audit entry cannot be written", async () => {
      // Arrange
      req.body = { dryRunId: DRY_RUN_ID };
      vi.mocked(logAction).mockRejectedValue(new Error("db down"));
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-locations");
      consoleErrorSpy.mockRestore();
    });
  });
});
