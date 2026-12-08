import { findMigratableDryRunOptions, getUserMigrationRun, migrationCy, migrationEn } from "@hmcts/migration";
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
  findMigratableDryRunOptions: vi.fn(),
  getUserMigrationRun: vi.fn()
}));

const TEMPLATE = "migration-users-run/[runId]/index";
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const RUN_HREF = `/migration-users-run/${RUN_ID}`;
const ROLE_ROW = {
  ogUserId: "pip-5",
  recordType: "User",
  searchType: "",
  searchValue: "",
  reason: "Role has no equivalent in AI CaTH",
  detail: "role INTERNAL_SUPER_ADMIN_CTSC"
};

function buildSection(overrides = {}) {
  return {
    reason: "UNMAPPED_ROLE",
    label: "Role has no equivalent in AI CaTH",
    total: 1,
    page: 1,
    totalPages: 1,
    hasDetail: true,
    isExpanded: false,
    rows: [ROLE_ROW],
    ...overrides
  };
}

function buildReport(overrides = {}, failureSections = [buildSection()], userCount = 3) {
  return {
    userCount,
    existingUserChanges: { usersChanged: 2, detailsUpdated: 1, subscriptionsAdded: 3, subscriptionsRemoved: 4, listPreferencesChanged: 1 },
    run: {
      runId: RUN_ID,
      area: "USERS",
      mode: "DRY_RUN",
      options: { scope: "ALL" },
      status: "COMPLETED_WITH_ERRORS",
      failureReason: null,
      startedAt: new Date("2026-11-30T10:00:00Z"),
      finishedAt: null,
      triggerType: "MANUAL",
      startedByEmail: "admin@example.com",
      tallies: [{ recordType: "USER", sourceTotal: 8, migrated: 6, skipped: 1, failed: 1 }],
      skips: [{ recordType: "USER", reason: "THIRD_PARTY", count: 1 }],
      ...overrides
    },
    failureSections,
    totalFailures: failureSections.reduce((sum, section) => sum + section.total, 0)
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

  it("should render the run, its tallies and a collapsed section per failure reason", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport() as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getUserMigrationRun).toHaveBeenCalledWith(RUN_ID, { reason: undefined, page: 1 }, 50, migrationEn);
    expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ pageTitle: en.pageTitle, totalFailures: 1 }));
    expect(rendered().run).toEqual(expect.objectContaining({ isDryRun: true, statusTag: { text: "Completed with errors", classes: "govuk-tag--orange" } }));
    expect(rendered().detailRows.map((row: any) => row.value.text)).toEqual([
      "Dry run",
      "All users",
      "30 November 2026 at 10:00",
      "admin@example.com",
      en.details.notFinished
    ]);
    expect(rendered().failureSections).toEqual([
      {
        id: "failures-unmapped-role",
        reason: "UNMAPPED_ROLE",
        label: "Role has no equivalent in AI CaTH",
        summary: "1 record",
        caption: "Failed records: Role has no equivalent in AI CaTH",
        isExpanded: false,
        hasDetail: true,
        rows: [ROLE_ROW],
        csvHref: `${RUN_HREF}/failures?reason=UNMAPPED_ROLE`,
        csvHiddenText: ": Role has no equivalent in AI CaTH",
        pagination: undefined
      }
    ]);
    expect(rendered().failureHeadings).toBe(migrationEn.csvHeadings);
    expect(rendered().csvHref).toBe(`${RUN_HREF}/failures`);
    expect(rendered().refreshHref).toBe(RUN_HREF);
  });

  it("should say a scheduled run was started by the schedule, in English and Welsh", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport({ mode: "MIGRATE", triggerType: "SCHEDULED", startedByEmail: null }) as never);
    req.params = { runId: RUN_ID };

    // Act
    await getHandler(req as Request, res as Response, vi.fn());
    res.locals = { locale: "cy" };
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    const startedByValues = vi.mocked(res.render!).mock.calls.map(([, options]) => {
      const { detailRows } = options as { detailRows: DetailRow[] };
      return detailRows.find((row) => [en.details.startedBy, cy.details.startedBy].includes(row.key.text))?.value.text;
    });
    expect(startedByValues).toEqual([migrationEn.triggers.SCHEDULED, migrationCy.triggers.SCHEDULED]);
  });

  it("should link to the users Excel for a finished run with users recorded, keeping the language", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport() as never);
    res.locals = { locale: "cy" };

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rendered().hasUsersExcel).toBe(true);
    expect(rendered().usersExcelHref).toBe(`${RUN_HREF}/users?lng=cy`);
  });

  it("should list the changes to existing users under the dry run heading", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport() as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rendered().hasUserChanges).toBe(true);
    expect(rendered().userChangesHeading).toBe(en.userChanges.dryRunHeading);
    expect(rendered().userChangeRows).toEqual([
      [{ text: en.userChanges.usersChanged }, { text: "2", format: "numeric" }],
      [{ text: en.userChanges.detailsUpdated }, { text: "1", format: "numeric" }],
      [{ text: en.userChanges.subscriptionsAdded }, { text: "3", format: "numeric" }],
      [{ text: en.userChanges.subscriptionsRemoved }, { text: "4", format: "numeric" }],
      [{ text: en.userChanges.listPreferencesChanged }, { text: "1", format: "numeric" }]
    ]);
  });

  it("should head a migration's changes as made, and leave them out for a run with no users recorded", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun)
      .mockResolvedValueOnce(buildReport({ mode: "MIGRATE", status: "COMPLETED" }) as never)
      .mockResolvedValueOnce(buildReport({}, [buildSection()], 0) as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    const [migration, noUsers] = vi.mocked(res.render!).mock.calls.map(([, options]) => options as Record<string, unknown>);
    expect(migration.userChangesHeading).toBe(en.userChanges.heading);
    expect(noUsers.hasUserChanges).toBe(false);
  });

  it("should not link to the users Excel while the run is in progress or when it recorded no users", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun)
      .mockResolvedValueOnce(buildReport({ status: "IN_PROGRESS" }) as never)
      .mockResolvedValueOnce(buildReport({}, [buildSection()], 0) as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    const calls = vi.mocked(res.render!).mock.calls.map(([, options]) => (options as Record<string, unknown>).hasUsersExcel);
    expect(calls).toEqual([false, false]);
  });

  it("should offer to start a migration from a finished dry run, posting back to the run in the page's language", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport() as never);
    res.locals = { locale: "cy" };

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rendered().run.canStartMigration).toBe(true);
    expect(rendered().startMigrationAction).toBe(`${RUN_HREF}?lng=cy`);
  });

  it("should not offer to start a migration from a migration run", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport({ mode: "MIGRATE" }) as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rendered().run.canStartMigration).toBe(false);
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

  it("should expand the requested reason at its page, with page links to that reason's section", async () => {
    // Arrange
    req.query = { reason: "LOCATION_NOT_FOUND", page: "2" };
    vi.mocked(getUserMigrationRun).mockResolvedValue(
      buildReport({}, [
        buildSection(),
        buildSection({ reason: "LOCATION_NOT_FOUND", label: "Location does not exist in AI CaTH", total: 120, page: 2, totalPages: 3, isExpanded: true })
      ]) as never
    );

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getUserMigrationRun).toHaveBeenCalledWith(RUN_ID, { reason: "LOCATION_NOT_FOUND", page: 2 }, 50, migrationEn);
    const [roleSection, locationSection] = rendered().failureSections;
    expect(roleSection).toEqual(expect.objectContaining({ isExpanded: false, pagination: undefined }));
    const pageHref = (page: number) => `${RUN_HREF}?reason=LOCATION_NOT_FOUND&page=${page}#failures-location-not-found`;
    expect(locationSection).toEqual(
      expect.objectContaining({
        id: "failures-location-not-found",
        summary: "120 records",
        isExpanded: true,
        csvHref: `${RUN_HREF}/failures?reason=LOCATION_NOT_FOUND`
      })
    );
    expect(locationSection.pagination).toEqual({
      landmarkLabel: "Pages of failed records: Location does not exist in AI CaTH",
      previous: { href: pageHref(1), labelText: en.paginationLabels.previous },
      next: { href: pageHref(3), labelText: en.paginationLabels.next },
      items: [
        { number: 1, href: pageHref(1), current: false },
        { number: 2, href: pageHref(2), current: true },
        { number: 3, href: pageHref(3), current: false }
      ]
    });
  });

  it("should leave out previous on the first page and next on the last", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(
      buildReport({}, [
        buildSection({ total: 60, totalPages: 2, page: 1 }),
        buildSection({ reason: "WRITE_FAILED", total: 60, totalPages: 2, page: 2 })
      ]) as never
    );

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    const [first, last] = rendered().failureSections;
    expect(first.pagination.previous).toBeUndefined();
    expect(first.pagination.next.href).toBe(`${RUN_HREF}?reason=UNMAPPED_ROLE&page=2#failures-unmapped-role`);
    expect(last.pagination.next).toBeUndefined();
    expect(last.pagination.previous.href).toBe(`${RUN_HREF}?reason=WRITE_FAILED&page=1#failures-write-failed`);
  });

  it.each(["0", "-1", "abc"])("should ask for page 1 when the page is %s", async (page) => {
    // Arrange
    req.query = { reason: "UNMAPPED_ROLE", page };
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport() as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getUserMigrationRun).toHaveBeenCalledWith(RUN_ID, { reason: "UNMAPPED_ROLE", page: 1 }, 50, migrationEn);
  });

  it("should ignore a repeated reason parameter", async () => {
    // Arrange
    req.query = { reason: ["UNMAPPED_ROLE", "WRITE_FAILED"], page: "2" };
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport() as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getUserMigrationRun).toHaveBeenCalledWith(RUN_ID, { reason: undefined, page: 2 }, 50, migrationEn);
  });

  it("should give a reason it has no label for a safe section ID and encode it in links", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(
      buildReport({}, [buildSection({ reason: "NEW REASON&X", label: "NEW REASON&X", total: 60, totalPages: 2 })]) as never
    );

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    const [section] = rendered().failureSections;
    expect(section.id).toBe("failures-new-reason-x");
    expect(section.csvHref).toBe(`${RUN_HREF}/failures?reason=NEW%20REASON%26X`);
    expect(section.pagination.next.href).toBe(`${RUN_HREF}?reason=NEW%20REASON%26X&page=2#failures-new-reason-x`);
  });

  it("should summarise a section's count in the plural", async () => {
    // Arrange
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport({}, [buildSection({ total: 3 })]) as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rendered().failureSections[0].summary).toBe("3 records");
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
    req.query = { reason: "UNMAPPED_ROLE", page: "2" };
    vi.mocked(getUserMigrationRun).mockResolvedValue(buildReport({}, [buildSection({ total: 51, totalPages: 2, page: 2, isExpanded: true })]) as never);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rendered()).toEqual(expect.objectContaining({ pageTitle: cy.pageTitle, lngParam: "?lng=cy", skipReasonsCaption: cy.skipReasonsCaption }));
    expect(rendered().run.skipReasons).toEqual([{ reason: migrationCy.skipReasons.THIRD_PARTY, users: 1, subscriptions: 0 }]);
    expect(getUserMigrationRun).toHaveBeenCalledWith(RUN_ID, { reason: "UNMAPPED_ROLE", page: 2 }, 50, migrationCy);
    expect(rendered().csvHref).toBe(`${RUN_HREF}/failures?lng=cy`);
    const [section] = rendered().failureSections;
    expect(section.summary).toBe(cy.sectionSummary(51));
    expect(section.caption).toBe(cy.sectionCaption("Role has no equivalent in AI CaTH"));
    expect(section.csvHref).toBe(`${RUN_HREF}/failures?reason=UNMAPPED_ROLE&lng=cy`);
    expect(section.pagination.previous.href).toBe(`${RUN_HREF}?reason=UNMAPPED_ROLE&page=1&lng=cy#failures-unmapped-role`);
    expect(section.pagination.previous.labelText).toBe(cy.paginationLabels.previous);
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    for (const key of ["details", "tallies", "skipReasonHeadings", "accordion", "paginationLabels"] as const) {
      expect(Object.keys(en[key]).sort()).toEqual(Object.keys(cy[key]).sort());
    }
  });

  describe("POST", () => {
    const postHandler = POST[POST.length - 1];
    const OPTIONS = { scope: "DATE_RANGE", lastSignedInFrom: "2026-01-01", lastSignedInTo: "2026-06-30" };

    beforeEach(() => {
      req = { params: { runId: RUN_ID }, query: {}, session: {} as Request["session"] };
      res = { redirect: vi.fn(), locals: { locale: "en" } };
    });

    it("should require the system admin role", () => {
      expect(POST).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
    });

    it("should send the dry run's users to the confirmation page, without auditing the redirect", async () => {
      // Arrange
      vi.mocked(findMigratableDryRunOptions).mockResolvedValue(OPTIONS as never);

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(findMigratableDryRunOptions).toHaveBeenCalledWith(RUN_ID);
      expect(req.session?.migrationUsers).toEqual({ pendingOptions: OPTIONS });
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith("/migration-users-confirm");
    });

    it("should keep the Welsh language on the redirect", async () => {
      // Arrange
      vi.mocked(findMigratableDryRunOptions).mockResolvedValue(OPTIONS as never);
      res.locals = { locale: "cy" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-users-confirm?lng=cy");
    });

    it("should go back to the run, leaving the session alone, when the run cannot be migrated", async () => {
      // Arrange
      vi.mocked(findMigratableDryRunOptions).mockResolvedValue(undefined);

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(req.session?.migrationUsers).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledWith(RUN_HREF);
    });
  });
});

interface DetailRow {
  key: { text: string };
  value: { text: string };
}
