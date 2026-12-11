import { countReverseRunUsers, findStartableReverseDryRunOptions, getAreaRunReport, migrationCy, migrationEn } from "@hmcts/migration";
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
  getAreaRunReport: vi.fn(),
  countReverseRunUsers: vi.fn(),
  findStartableReverseDryRunOptions: vi.fn()
}));

const TEMPLATE = "migration-reverse-users-run/[runId]/index";
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const RUN_HREF = `/migration-reverse-users-run/${RUN_ID}`;
const AI_USER_ID = "a1000000-0000-4000-8000-000000000001";

function buildSection(overrides = {}) {
  return {
    reason: "REJECTED_BY_OG_CATH",
    label: "OG CaTH rejected the record",
    total: 120,
    page: 2,
    totalPages: 3,
    hasDetail: true,
    isExpanded: true,
    rows: [{ ogUserId: AI_USER_ID, recordType: "Subscription", searchType: "CASE_NUMBER", searchValue: "E2E-REJECT-1", reason: "x", detail: "HTTP 400" }],
    ...overrides
  };
}

function buildReport(overrides = {}) {
  return {
    run: {
      runId: RUN_ID,
      area: "REVERSE_USERS",
      mode: "DRY_RUN",
      options: { scope: "ALL" },
      status: "IN_PROGRESS",
      failureReason: null,
      startedAt: new Date("2026-12-01T10:00:00Z"),
      finishedAt: null,
      startedByEmail: "admin@example.com",
      tallies: [{ recordType: "USER", sourceTotal: 5, migrated: 2, skipped: 3, failed: 0 }],
      skips: [{ recordType: "USER", reason: "ADMIN_ACCOUNT", count: 1 }],
      ...overrides
    },
    failureSections: [buildSection()],
    totalFailures: 120
  };
}

describe("migration-reverse-users-run page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { params: { runId: RUN_ID }, query: {}, session: {} as Request["session"] };
    res = { render: vi.fn(), redirect: vi.fn(), status: vi.fn().mockReturnThis(), locals: { locale: "en" } };
    vi.mocked(countReverseRunUsers).mockResolvedValue(0);
    vi.mocked(findStartableReverseDryRunOptions).mockResolvedValue(undefined);
  });

  function rendered() {
    return vi.mocked(res.render!).mock.calls[0][1] as Record<string, any>;
  }

  it("should require the system admin role", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  it("should render the reverse run with its details, skip reasons and paged failure sections", async () => {
    // Arrange
    vi.mocked(getAreaRunReport).mockResolvedValue(buildReport() as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getAreaRunReport).toHaveBeenCalledWith(expect.objectContaining({ code: "REVERSE_USERS" }), RUN_ID, { reason: undefined, page: 1 }, 50, migrationEn);
    expect(res.render).toHaveBeenCalledWith(
      TEMPLATE,
      expect.objectContaining({ pageTitle: en.pageTitle, totalFailures: 120, csvHref: `${RUN_HREF}/failures` })
    );
    expect(rendered().run).toMatchObject({ isDryRun: true, isInProgress: true, optionsText: "All records" });
    expect(rendered().run.skipReasons).toEqual([{ reason: "Admin account (created by OG CaTH at sign-in)", users: 1, subscriptions: 0 }]);
    expect(rendered().detailRows.map((row: any) => row.key.text)).toEqual(["Type", "Records selected", "Started", "Started by", "Finished"]);
    expect(rendered().failureHeadings.ogUserId).toBe("AI CaTH user ID");
    expect(rendered().failureSections[0]).toMatchObject({
      id: "failures-rejected-by-og-cath",
      csvHref: `${RUN_HREF}/failures?reason=REJECTED_BY_OG_CATH`,
      pagination: { next: { href: `${RUN_HREF}?reason=REJECTED_BY_OG_CATH&page=3#failures-rejected-by-og-cath` } }
    });
    expect(rendered().refreshHref).toBe(RUN_HREF);
  });

  it("should pass the requested reason and page, and fall back to page 1 for a bad page", async () => {
    // Arrange
    req.query = { reason: "REJECTED_BY_OG_CATH", page: "x" };
    vi.mocked(getAreaRunReport).mockResolvedValue(buildReport() as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(vi.mocked(getAreaRunReport).mock.calls[0][2]).toEqual({ reason: "REJECTED_BY_OG_CATH", page: 1 });
  });

  it("should 404 a run of another area or an unknown run", async () => {
    // Arrange
    vi.mocked(getAreaRunReport).mockResolvedValue(undefined);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404");
  });

  it("should render Welsh, keeping the language on links", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    vi.mocked(getAreaRunReport).mockResolvedValue(buildReport() as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(vi.mocked(getAreaRunReport).mock.calls[0][4]).toBe(migrationCy);
    expect(rendered()).toMatchObject({ pageTitle: cy.pageTitle, csvHref: `${RUN_HREF}/failures?lng=cy`, refreshHref: `${RUN_HREF}?lng=cy` });
    expect(rendered().failureSections[0].csvHref).toBe(`${RUN_HREF}/failures?reason=REJECTED_BY_OG_CATH&lng=cy`);
  });

  it("should offer the users Excel for a finished run with users recorded, with the dry run's hint", async () => {
    // Arrange
    vi.mocked(getAreaRunReport).mockResolvedValue(buildReport({ status: "COMPLETED", finishedAt: new Date("2026-12-01T10:05:00Z") }) as never);
    vi.mocked(countReverseRunUsers).mockResolvedValue(7);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(countReverseRunUsers).toHaveBeenCalledWith(RUN_ID);
    expect(rendered()).toMatchObject({ hasUsersExcel: true, usersExcelHref: `${RUN_HREF}/users`, usersHint: en.dryRunUsersHint });
  });

  it("should not offer the users Excel while the run is in progress or when it recorded no users", async () => {
    // Arrange
    vi.mocked(getAreaRunReport).mockResolvedValueOnce(buildReport() as never);
    vi.mocked(countReverseRunUsers).mockResolvedValueOnce(7);
    vi.mocked(getAreaRunReport).mockResolvedValueOnce(buildReport({ status: "COMPLETED" }) as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(vi.mocked(res.render!).mock.calls[0][1]).toMatchObject({ hasUsersExcel: false });
    expect(vi.mocked(res.render!).mock.calls[1][1]).toMatchObject({ hasUsersExcel: false });
  });

  it("should use the migration's hint for the users Excel of a migration", async () => {
    // Arrange
    vi.mocked(getAreaRunReport).mockResolvedValue(buildReport({ mode: "MIGRATE", status: "COMPLETED" }) as never);
    vi.mocked(countReverseRunUsers).mockResolvedValue(1);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rendered().usersHint).toBe(en.usersHint);
  });

  it("should offer Start migration only when the gate would let this dry run start one", async () => {
    // Arrange
    vi.mocked(getAreaRunReport).mockResolvedValue(buildReport({ status: "COMPLETED" }) as never);
    vi.mocked(findStartableReverseDryRunOptions).mockResolvedValueOnce({ scope: "ALL" });

    // Act
    await getHandler(req as Request, res as Response, vi.fn());
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(findStartableReverseDryRunOptions).toHaveBeenCalledWith(RUN_ID, expect.any(Date));
    expect(vi.mocked(res.render!).mock.calls[0][1]).toMatchObject({ canStartMigration: true, startMigrationAction: RUN_HREF });
    expect(vi.mocked(res.render!).mock.calls[1][1]).toMatchObject({ canStartMigration: false });
  });

  describe("POST", () => {
    const postHandler = POST[POST.length - 1];

    it("should require the system admin role", () => {
      expect(POST).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
    });

    it("should hold the dry run's options and go to the confirm page, auditing nothing itself", async () => {
      // Arrange
      vi.mocked(findStartableReverseDryRunOptions).mockResolvedValue({ scope: "ALL" });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(req.session!.migrationReverseUsers).toEqual({ pendingOptions: { scope: "ALL" } });
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith("/migration-reverse-users-confirm");
    });

    it("should go back to the run page when the dry run can no longer start a migration", async () => {
      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(req.session!.migrationReverseUsers).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledWith(RUN_HREF);
    });

    it("should keep the Welsh language on the redirect", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(findStartableReverseDryRunOptions).mockResolvedValue({ scope: "ALL" });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-reverse-users-confirm?lng=cy");
    });
  });

  it("should label the source total Selected in AI CaTH, and have the same content keys in English and Welsh", () => {
    expect(en.tallies.sourceTotal).toBe("Selected in AI CaTH");
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    expect(Object.keys(en.details).sort()).toEqual(Object.keys(cy.details).sort());
    expect(Object.keys(en.tallies).sort()).toEqual(Object.keys(cy.tallies).sort());
  });
});
