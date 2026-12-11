import { getTestDataCleanupRequest, renderTestDataCleanupNotFound } from "@hmcts/system-admin-pages";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET } from "./index.js";

const gate = vi.hoisted(() => vi.fn());
const roleGuard = vi.hoisted(() => vi.fn());

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn((roles: string[]) => (roles.join() === "SYSTEM_ADMIN" ? roleGuard : vi.fn())),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/web-core", () => ({
  getParam: (params: Record<string, string>, key: string) => params[key]
}));

vi.mock("@hmcts/system-admin-pages", async () => ({
  ...(await import("../../../../../../../libs/system-admin-pages/src/test-data-cleanup/presentation.js")),
  CLEANUP_STATUS: (await import("../../../../../../../libs/system-admin-pages/src/test-data-cleanup/service.js")).CLEANUP_STATUS,
  getTestDataCleanupRequest: vi.fn(),
  renderTestDataCleanupNotFound: vi.fn(),
  requireTestDataCleanupEnabled: () => gate,
  testDataCleanupEn: (await import("../../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/en.js")).en,
  testDataCleanupCy: (await import("../../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/cy.js")).cy
}));

vi.mock("@hmcts/test-data-cleanup", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/test-data-cleanup")>()),
  countCleanupMatches: vi.fn(),
  runCleanup: vi.fn(),
  listSourceSystems: vi.fn()
}));

const ID = "6f1c2c3e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const DELETED = {
  artefacts: 1,
  subscriptions: 1,
  users: 1,
  locations: 1,
  listTypes: 0,
  subJurisdictions: 0,
  jurisdictions: 0,
  regions: 0,
  mediaApplications: 0,
  thirdPartyUsers: 0
};

function view(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    status: "COMPLETED",
    deletedCounts: DELETED,
    deletedTotal: 4,
    blobFiles: { artefact: 1, publications: 1 },
    failures: [],
    blobFailures: [],
    skippedSteps: [],
    ...overrides
  } as any;
}

describe("test-data-cleanup-complete page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const handler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { params: { id: ID } };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(getTestDataCleanupRequest).mockResolvedValue(view());
  });

  it("should put the non-prod gate before the system admin role check", () => {
    // Assert
    expect(GET.slice(0, 2)).toEqual([gate, roleGuard]);
  });

  it("should render what was deleted, including the blob files", async () => {
    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    const [template, options] = vi.mocked(res.render!).mock.calls[0] as [string, any];
    expect(template).toBe("test-data-cleanup-complete/[id]/index");
    expect(options.hasErrors).toBe(false);
    expect(options.panelText).toBe("4 records deleted");
    expect(options.deletedRows.map((row: any) => [row.key.text, row.value.text])).toEqual([
      ["Publications", "1"],
      ["Subscriptions", "1"],
      ["Users", "1"],
      ["Locations", "1"],
      ["Total", "4"]
    ]);
    expect(options.fileRows.map((row: any) => row.value.text)).toEqual(["1", "1"]);
    expect(options.problems).toEqual([]);
  });

  it("should list the problems when the run completed with errors", async () => {
    // Arrange
    vi.mocked(getTestDataCleanupRequest).mockResolvedValue(
      view({
        status: "COMPLETED_WITH_ERRORS",
        failures: [{ step: "regions", error: "DB error" }],
        blobFailures: [{ artefactId: "a-1", error: "Storage unavailable" }],
        skippedSteps: ["locations"]
      })
    );

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    const options = vi.mocked(res.render!).mock.calls[0][1] as any;
    expect(options.hasErrors).toBe(true);
    expect(options.pageTitle).toBe(en.pageTitleWithErrors);
    expect(options.problems).toEqual(["Regions: DB error", `${en.filesFailed} a-1: Storage unavailable`, `Locations: ${en.skippedStep}`]);
  });

  it("should use singular wording for one record", () => {
    // Assert
    expect(en.panelBody(1)).toBe("1 record deleted");
  });

  it.each(["PENDING_APPROVAL", "RUNNING", "REJECTED"])("should redirect a %s request to its request page", async (status) => {
    // Arrange
    vi.mocked(getTestDataCleanupRequest).mockResolvedValue(view({ status }));
    res.locals = { locale: "cy" };

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.redirect).toHaveBeenCalledWith(`/test-data-cleanup-request/${ID}?lng=cy`);
  });

  it("should render not found for an unknown request", async () => {
    // Arrange
    vi.mocked(getTestDataCleanupRequest).mockResolvedValue(null);

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(renderTestDataCleanupNotFound).toHaveBeenCalledWith(res);
  });

  it("should render Welsh content", async () => {
    // Arrange
    res.locals = { locale: "cy" };

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ pageTitle: cy.pageTitle, lngParam: "?lng=cy" }));
  });

  it("should have the same content keys in English and Welsh", () => {
    // Assert
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(cy.files).sort()).toEqual(Object.keys(en.files).sort());
  });
});
