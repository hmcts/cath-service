import { getUserMigrationRun, migrationCy, migrationEn } from "@hmcts/migration";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/migration")>()),
  getUserMigrationRun: vi.fn()
}));

const TEMPLATE = "migration-users-run/[runId]/index";
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";

function buildReport(overrides = {}, totalFailures = 1) {
  return {
    run: {
      runId: RUN_ID,
      area: "USERS",
      mode: "DRY_RUN",
      options: { scope: "ALL" },
      status: "COMPLETED_WITH_ERRORS",
      failureReason: null,
      startedAt: new Date("2026-11-30T10:00:00Z"),
      finishedAt: null,
      startedByEmail: "admin@example.com",
      tallies: [{ recordType: "USER", sourceTotal: 8, migrated: 6, skipped: 1, failed: 1 }],
      skips: [{ recordType: "USER", reason: "THIRD_PARTY", count: 1 }],
      ...overrides
    },
    failures: [{ recordType: "USER", sourceId: "pip-5", parentSourceId: null, reason: "UNMAPPED_ROLE", detail: "role INTERNAL_SUPER_ADMIN_CTSC" }],
    totalFailures
  };
}

describe("migration-users-run page", () => {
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

  it("should render the run, its tallies and the first page of failures", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport() as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getUserMigrationRun).toHaveBeenCalledWith(RUN_ID, 1, 50);
    expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ pageTitle: en.pageTitle, totalFailures: 1, pagination: undefined }));
    expect(rendered().run).toEqual(expect.objectContaining({ isDryRun: true, statusTag: { text: "Completed with errors", classes: "govuk-tag--orange" } }));
    expect(rendered().detailRows.map((row: any) => row.value.text)).toEqual([
      "Dry run",
      "All users",
      "30 November 2026 at 10:00",
      "admin@example.com",
      en.details.notFinished
    ]);
    expect(rendered().failures).toEqual([expect.objectContaining({ ogUserId: "pip-5", reason: "Role has no equivalent in AI CaTH" })]);
    expect(rendered().csvHref).toBe(`/migration-users-run/${RUN_ID}/failures`);
    expect(rendered().refreshHref).toBe(`/migration-users-run/${RUN_ID}`);
  });

  it("should render why records were skipped, labelled in the page's language", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(
      buildReport({
        skips: [
          { recordType: "SUBSCRIPTION", reason: "NON_EMAIL_CHANNEL", count: 4 },
          { recordType: "USER", reason: "THIRD_PARTY", count: 643 },
          { recordType: "SUBSCRIPTION", reason: "THIRD_PARTY", count: 5 }
        ]
      }) as never
    );

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rendered()).toEqual(expect.objectContaining({ skipReasonsCaption: en.skipReasonsCaption, skipReasonHeadings: en.skipReasonHeadings }));
    expect(rendered().run.skipReasons).toEqual([
      { reason: migrationEn.skipReasons.THIRD_PARTY, users: 643, subscriptions: 5 },
      { reason: migrationEn.skipReasons.NON_EMAIL_CHANNEL, users: 0, subscriptions: 4 }
    ]);
  });

  it("should render no skip reasons for a run that skipped nothing", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport({ skips: [] }) as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rendered().run.skipReasons).toEqual([]);
  });

  it("should page the failures 50 at a time", async () => {
    // Arrange
    req.query = { page: "2" };
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport({}, 120) as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getUserMigrationRun).toHaveBeenCalledWith(RUN_ID, 2, 50);
    expect(rendered().pagination).toEqual({
      previous: { href: `/migration-users-run/${RUN_ID}?page=1`, labelText: en.paginationLabels.previous },
      next: { href: `/migration-users-run/${RUN_ID}?page=3`, labelText: en.paginationLabels.next },
      items: [
        { number: 1, href: `/migration-users-run/${RUN_ID}?page=1`, current: false },
        { number: 2, href: `/migration-users-run/${RUN_ID}?page=2`, current: true },
        { number: 3, href: `/migration-users-run/${RUN_ID}?page=3`, current: false }
      ]
    });
  });

  it.each(["0", "-1", "abc"])("should treat page %s as the first page", async (page) => {
    // Arrange
    req.query = { page };
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport() as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getUserMigrationRun).toHaveBeenCalledWith(RUN_ID, 1, 50);
  });

  it("should return a 404 page for an unknown or invalid run ID", async () => {
    // Arrange
    req.params = { runId: "not-a-uuid" };
    vi.mocked(getUserMigrationRun).mockResolvedValue(undefined);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404");
  });

  it("should render Welsh content and keep the language on links", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport({}, 51) as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rendered()).toEqual(expect.objectContaining({ pageTitle: cy.pageTitle, lngParam: "?lng=cy", skipReasonsCaption: cy.skipReasonsCaption }));
    expect(rendered().run.skipReasons).toEqual([{ reason: migrationCy.skipReasons.THIRD_PARTY, users: 1, subscriptions: 0 }]);
    expect(rendered().csvHref).toBe(`/migration-users-run/${RUN_ID}/failures?lng=cy`);
    expect(rendered().pagination.next.href).toBe(`/migration-users-run/${RUN_ID}?page=2&lng=cy`);
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    for (const key of ["details", "tallies", "skipReasonHeadings", "paginationLabels"] as const) {
      expect(Object.keys(en[key]).sort()).toEqual(Object.keys(cy[key]).sort());
    }
  });
});
