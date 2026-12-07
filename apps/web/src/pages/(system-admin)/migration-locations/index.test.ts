import { getLocationMigrationOverview, type RunSummary, runDryRun } from "@hmcts/location-migration";
import { logAction } from "@hmcts/system-admin-pages";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/location-migration", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/location-migration")>();
  return {
    RUN_STATUS: actual.RUN_STATUS,
    describeRunForAudit: actual.describeRunForAudit,
    getLocationMigrationOverview: vi.fn(),
    runDryRun: vi.fn()
  };
});

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: { LOCATION_MIGRATION_DRY_RUN: "Location migration dry run" },
  logAction: vi.fn()
}));

const TEMPLATE = "migration-locations/index";
const RUN_ID = "0b0f3a7e-6a3c-4d43-9b1e-2f6f1a1c2d3e";
const COUNTS = { ogLocations: 300, aiLocations: 27, added: 280, changed: 5, idChanged: 10, removed: 3, unchanged: 2, notRemoved: 1 };
const USER = { id: "user-1", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };

function run(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    id: RUN_ID,
    isDryRun: true,
    status: "COMPLETED",
    startedAt: new Date("2026-12-03T10:05:00Z"),
    completedAt: new Date("2026-12-03T10:05:09Z"),
    startedByEmail: "admin@example.com",
    dryRunId: null,
    failureReason: null,
    counts: COUNTS,
    blockingIssueCount: 0,
    movedRecords: null,
    notRemoved: [],
    planHash: "a".repeat(64),
    hasExcel: true,
    ...overrides
  };
}

function rendered(res: Partial<Response>) {
  return vi.mocked(res.render as (view: string, options: Record<string, any>) => void).mock.calls[0][1];
}

describe("migration-locations page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];
  const postHandler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {}, query: {}, user: USER as Request["user"] };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(getLocationMigrationOverview).mockResolvedValue({ aiLocationCount: 27, runs: [run()], latestRun: run() });
    vi.mocked(runDryRun).mockResolvedValue({ kind: "completed", runId: RUN_ID, isDryRun: true, counts: COUNTS, blockingIssueCount: 0 });
  });

  it("should require the system admin role on GET and POST", () => {
    // Assert
    expect(GET).toHaveLength(2);
    expect(POST).toHaveLength(2);
  });

  describe("GET", () => {
    it("should render the summary with the live AI count, the OG count from the latest run and who ran it", async () => {
      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ pageTitle: en.pageTitle, lngParam: "" }));
      expect(rendered(res).summaryRows).toEqual([
        { key: { text: en.summary.aiLocations }, value: { text: "27" } },
        { key: { text: en.summary.ogLocations }, value: { text: "300" } },
        { key: { text: en.summary.lastRun }, value: { text: "3 December 2026 at 10:05 by admin@example.com" } }
      ]);
    });

    it("should take the OG count from the latest run that has one when the latest run failed before comparing", async () => {
      // Arrange
      const failedEarly = run({ id: "failed-run", status: "FAILED", failureReason: "timeout", counts: null });
      vi.mocked(getLocationMigrationOverview).mockResolvedValue({ aiLocationCount: 27, runs: [failedEarly, run()], latestRun: failedEarly });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered(res).summaryRows[1]).toEqual({ key: { text: en.summary.ogLocations }, value: { text: "300" } });
    });

    it("should say there are no runs yet and offer no Start migration link", async () => {
      // Arrange
      vi.mocked(getLocationMigrationOverview).mockResolvedValue({ aiLocationCount: 0, runs: [], latestRun: null });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      const view = rendered(res);
      expect(view.summaryRows[1].value.text).toBe(en.summary.notKnown);
      expect(view.summaryRows[2].value.text).toBe(en.summary.noRuns);
      expect(view.outcome).toBeNull();
      expect(view.startMigrationHref).toBeNull();
      expect(view.runs).toEqual([]);
    });

    it("should show a completed dry run's counts and download link, and link Start migration to the confirm page", async () => {
      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      const view = rendered(res);
      expect(view.outcome).toEqual({
        kind: "dryRun",
        title: en.outcome.dryRunCompleteTitle,
        counts: [
          { label: "Added", value: "280" },
          { label: "Changed", value: "5" },
          { label: "ID changed", value: "10" },
          { label: "Removed", value: "3" },
          { label: "Unchanged", value: "2" },
          { label: "Not removed", value: "1" }
        ],
        isBlocked: false,
        blockingIssueCount: 0,
        downloadHref: `/migration-locations-download?runId=${RUN_ID}`
      });
      expect(view.startMigrationHref).toBe(`/migration-locations-confirm?dryRunId=${RUN_ID}`);
    });

    it.each([
      ["has blocking issues", run({ blockingIssueCount: 2 })],
      ["failed", run({ status: "FAILED", failureReason: "timeout" })],
      ["is a migration", run({ isDryRun: false })],
      ["is in progress", run({ status: "IN_PROGRESS", counts: null, hasExcel: false })]
    ])("should not offer Start migration when the latest run %s", async (_label, latest) => {
      // Arrange
      vi.mocked(getLocationMigrationOverview).mockResolvedValue({ aiLocationCount: 27, runs: [latest], latestRun: latest });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered(res).startMigrationHref).toBeNull();
    });

    it("should show a failed run's reason and an in-progress run's title", async () => {
      // Arrange
      const failed = run({ status: "FAILED", failureReason: "not-configured", counts: null, hasExcel: false });
      vi.mocked(getLocationMigrationOverview)
        .mockResolvedValueOnce({ aiLocationCount: 27, runs: [failed], latestRun: failed })
        .mockResolvedValueOnce({ aiLocationCount: 27, runs: [run({ status: "IN_PROGRESS" })], latestRun: run({ status: "IN_PROGRESS" }) });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      const calls = vi.mocked(res.render as (view: string, options: Record<string, any>) => void).mock.calls;
      expect(calls[0][1].outcome).toEqual({ kind: "failed", title: en.outcome.failedTitle, reason: en.failureReasons.notConfigured, downloadHref: null });
      expect(calls[1][1].outcome).toEqual({ kind: "inProgress", title: en.outcome.inProgressTitle });
    });

    it("should build history rows with status tags, counts and download links", async () => {
      // Arrange
      const runs = [
        run({ isDryRun: false, status: "FAILED", failureReason: "plan-changed" }),
        run({ id: "1b0f3a7e-6a3c-4d43-9b1e-2f6f1a1c2d3e", status: "IN_PROGRESS", counts: null, hasExcel: false })
      ];
      vi.mocked(getLocationMigrationOverview).mockResolvedValue({ aiLocationCount: 27, runs, latestRun: runs[0] });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered(res).runs).toEqual([
        {
          started: "3 December 2026 at 10:05",
          runBy: "admin@example.com",
          isDryRun: false,
          statusText: "Failed",
          statusClass: "govuk-tag--red",
          reason: en.failureReasons.planChanged,
          counts: ["280", "5", "10", "3", "2", "1"],
          downloadHref: `/migration-locations-download?runId=${RUN_ID}`
        },
        expect.objectContaining({
          statusText: "In progress",
          statusClass: "govuk-tag--blue",
          reason: null,
          counts: ["—", "—", "—", "—", "—", "—"],
          downloadHref: null
        })
      ]);
    });

    it("should list locations not removed from the latest completed run with a readable reason", async () => {
      // Arrange
      const completed = run({
        notRemoved: [
          { locationId: 7, name: "In Use Court", artefacts: 3, archivedArtefacts: 1, subscriptions: 2 },
          { locationId: 8, name: "Subscribed Court", artefacts: 0, archivedArtefacts: 0, subscriptions: 1 },
          { locationId: 9, name: "Archived Court", artefacts: 1, archivedArtefacts: 2, subscriptions: 0 }
        ]
      });
      const failed = run({ status: "FAILED", failureReason: "timeout", notRemoved: [] });
      vi.mocked(getLocationMigrationOverview).mockResolvedValue({ aiLocationCount: 27, runs: [failed, completed], latestRun: failed });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered(res).notRemoved).toEqual([
        { locationId: "7", name: "In Use Court", reason: "Used by 3 publications, 1 archived publication and 2 subscriptions" },
        { locationId: "8", name: "Subscribed Court", reason: "Used by 1 subscription" },
        { locationId: "9", name: "Archived Court", reason: "Used by 1 publication and 2 archived publications" }
      ]);
    });

    it("should render Welsh content and keep the language on links", async () => {
      // Arrange
      res.locals = { locale: "cy" };

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      const view = rendered(res);
      expect(view.pageTitle).toBe(cy.pageTitle);
      expect(view.lngParam).toBe("?lng=cy");
      expect(view.startMigrationHref).toBe(`/migration-locations-confirm?dryRunId=${RUN_ID}&lng=cy`);
      expect(view.outcome.downloadHref).toBe(`/migration-locations-download?runId=${RUN_ID}&lng=cy`);
      expect(view.runs[0].statusText).toBe(cy.statuses.COMPLETED);
    });
  });

  describe("POST", () => {
    it("should run a dry run as the signed-in user, audit it, opt out of the generic audit entry and redirect", async () => {
      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(runDryRun).toHaveBeenCalledWith({ userId: "user-1", email: "admin@example.com" });
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(logAction).toHaveBeenCalledWith({
        userId: "user-1",
        userEmail: "admin@example.com",
        userRole: "SYSTEM_ADMIN",
        userProvenance: "SSO",
        action: "Location migration dry run",
        details: `Run: ${RUN_ID}; Status: Completed; OG: 300; AI: 27; Added: 280; Changed: 5; ID changed: 10; Removed: 3; Unchanged: 2; Not removed: 1`
      });
      expect(res.redirect).toHaveBeenCalledWith("/migration-locations");
    });

    it("should redirect after a failed dry run, keeping Welsh, and audit the failure", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(runDryRun).mockResolvedValue({ kind: "failed", runId: RUN_ID, isDryRun: true, reason: "timeout", counts: null });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(logAction).toHaveBeenCalledWith(expect.objectContaining({ details: `Run: ${RUN_ID}; Status: Failed; Reason: timeout` }));
      expect(res.redirect).toHaveBeenCalledWith("/migration-locations?lng=cy");
    });

    it("should re-render with an error summary when a run is already in progress, and audit the rejection", async () => {
      // Arrange
      vi.mocked(runDryRun).mockResolvedValue({ kind: "rejected", reason: "already-running" });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).not.toHaveBeenCalled();
      expect(rendered(res).errors).toEqual([{ text: en.failureReasons.alreadyRunning, href: "#dry-run" }]);
      expect(logAction).toHaveBeenCalledWith(expect.objectContaining({ details: "Status: Rejected; Reason: already-running" }));
    });

    it("should still redirect when the audit entry cannot be written", async () => {
      // Arrange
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
