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

vi.mock("@hmcts/system-admin-pages", async () => ({
  ...(await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/presentation.js")),
  getTestDataCleanupRequest: vi.fn(),
  renderTestDataCleanupNotFound: vi.fn(),
  requireTestDataCleanupEnabled: () => gate,
  testDataCleanupEn: (await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/en.js")).en,
  testDataCleanupCy: (await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/cy.js")).cy
}));

const COUNTS = {
  artefacts: 1,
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

describe("test-data-cleanup-requested page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const handler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { query: { id: "req-1" } };
    res = { render: vi.fn(), locals: { locale: "en" } };
  });

  it("should put the non-prod gate before the system admin role check", () => {
    // Assert
    expect(GET.slice(0, 2)).toEqual([gate, roleGuard]);
  });

  it("should render the panel with the stored criteria and preview counts", async () => {
    // Arrange
    vi.mocked(getTestDataCleanupRequest).mockResolvedValue({
      id: "req-1",
      criteria: { prefix: "E2E_123_", dataTypes: ["users"], sourceSystems: [] },
      previewCounts: COUNTS
    } as any);

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getTestDataCleanupRequest).toHaveBeenCalledWith("req-1");
    const [template, options] = vi.mocked(res.render!).mock.calls[0] as [string, any];
    expect(template).toBe("test-data-cleanup-requested/index");
    expect(options.pageTitle).toBe(en.pageTitle);
    expect(options.criteriaRows[0].value.text).toBe("E2E_123_");
    expect(options.countRows.at(-1).value.text).toBe("3");
  });

  it.each([{ id: "unknown" }, {}])("should render not found for query %j", async (query) => {
    // Arrange
    req.query = query;
    vi.mocked(getTestDataCleanupRequest).mockResolvedValue(null);

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(renderTestDataCleanupNotFound).toHaveBeenCalledWith(res);
    expect(res.render).not.toHaveBeenCalled();
  });

  it("should render Welsh content", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    vi.mocked(getTestDataCleanupRequest).mockResolvedValue({
      id: "req-1",
      criteria: { prefix: "E2E_123_", dataTypes: ["users"], sourceSystems: [] },
      previewCounts: COUNTS
    } as any);

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith("test-data-cleanup-requested/index", expect.objectContaining({ pageTitle: cy.pageTitle, lngParam: "?lng=cy" }));
  });

  it("should have the same content keys in English and Welsh", () => {
    // Assert
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
  });
});
