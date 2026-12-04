import { getTestDataCleanupRequestWithLiveCounts, renderTestDataCleanupNotFound } from "@hmcts/system-admin-pages";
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
  formatDateTime: (iso: string) => `at ${iso}`,
  getTestDataCleanupRequestWithLiveCounts: vi.fn(),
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
const AT = new Date("2026-12-01T10:00:00.000Z");
const COUNTS = {
  artefacts: 0,
  subscriptions: 0,
  users: 2,
  locations: 0,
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
    criteria: { prefix: "E2E_123_", dataTypes: ["users"], sourceSystems: [] },
    previewCounts: COUNTS,
    deletedCounts: null,
    status: "PENDING_APPROVAL",
    requestedById: "requester-id",
    requestedByEmail: "requester@example.com",
    requestedAt: AT,
    decidedByEmail: null,
    decidedAt: null,
    ...overrides
  } as any;
}

describe("test-data-cleanup-request view page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const handler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { params: { id: ID }, query: {}, user: { id: "approver-id" } as any, session: {} as any };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(getTestDataCleanupRequestWithLiveCounts).mockResolvedValue({ request: view(), liveCounts: { ...COUNTS, users: 1 } });
  });

  it("should put the non-prod gate before the system admin role check", () => {
    // Assert
    expect(GET.slice(0, 2)).toEqual([gate, roleGuard]);
  });

  it("should render a pending request with preview and live counts for another admin", async () => {
    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getTestDataCleanupRequestWithLiveCounts).toHaveBeenCalledWith(ID);
    const [template, options] = vi.mocked(res.render!).mock.calls[0] as [string, any];
    expect(template).toBe("test-data-cleanup-request/[id]/index");
    expect(options).toEqual(expect.objectContaining({ isPending: true, isOwnRequest: false, isCompleted: false, requestId: ID, errors: undefined }));
    expect(options.statusTag).toEqual({ text: "Pending approval", classes: "govuk-tag--yellow" });
    expect(options.countHead).toEqual([
      { text: en.countColumns.dataType },
      { text: en.countColumns.preview, format: "numeric" },
      { text: en.countColumns.live, format: "numeric" }
    ]);
    expect(options.countRows[0]).toEqual([{ text: "Users" }, { text: "2", format: "numeric" }, { text: "1", format: "numeric" }]);
    expect(options.detailRows).toHaveLength(2);
  });

  it("should flag the requester's own request", async () => {
    // Arrange
    req.user = { id: "requester-id" } as any;

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ isOwnRequest: true }));
  });

  it("should show deleted counts and the decider for a completed request", async () => {
    // Arrange
    vi.mocked(getTestDataCleanupRequestWithLiveCounts).mockResolvedValue({
      request: view({ status: "COMPLETED", deletedCounts: COUNTS, decidedByEmail: "approver@example.com", decidedAt: AT }),
      liveCounts: null
    });

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    const options = vi.mocked(res.render!).mock.calls[0][1] as any;
    expect(options.isPending).toBe(false);
    expect(options.isCompleted).toBe(true);
    expect(options.countHead.map((cell: any) => cell.text)).toEqual([en.countColumns.dataType, en.countColumns.preview, en.countColumns.deleted]);
    expect(options.detailRows.map((row: any) => row.value.text)).toContain("approver@example.com");
  });

  it.each([
    ["self-approval", "#actions"],
    ["not-pending", "#status"],
    ["counts-increased", "#counts"],
    ["completion-not-recorded", "#status"]
  ] as const)("should show and clear the %s refusal from the session, linked to %s", async (refusal, href) => {
    // Arrange
    req.session = { testDataCleanupErrors: [refusal] } as any;

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ errors: [{ text: en.errorMessages[refusal], href }] }));
    expect((req.session as any).testDataCleanupErrors).toBeUndefined();
  });

  it("should render not found for an unknown or invalid id", async () => {
    // Arrange
    vi.mocked(getTestDataCleanupRequestWithLiveCounts).mockResolvedValue(null);

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(renderTestDataCleanupNotFound).toHaveBeenCalledWith(res);
    expect(res.render).not.toHaveBeenCalled();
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
    for (const key of ["details", "countColumns", "errorMessages"] as const) {
      expect(Object.keys(cy[key]).sort()).toEqual(Object.keys(en[key]).sort());
    }
  });
});
