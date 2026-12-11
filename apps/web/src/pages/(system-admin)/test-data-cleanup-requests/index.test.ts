import { listPendingTestDataCleanupRequests, listTestDataCleanupHistory } from "@hmcts/system-admin-pages";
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
  ...(await import("../../../../../../libs/system-admin-pages/src/services/formatting.js")),
  formatDateTime: (iso: string) => `at ${iso}`,
  listPendingTestDataCleanupRequests: vi.fn(),
  listTestDataCleanupHistory: vi.fn(),
  requireTestDataCleanupEnabled: () => gate,
  testDataCleanupEn: (await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/en.js")).en,
  testDataCleanupCy: (await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/cy.js")).cy
}));

const AT = new Date("2026-12-01T10:00:00.000Z");

function request(overrides: Record<string, unknown> = {}) {
  return {
    id: "6f1c2c3e-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
    criteria: { prefix: "E2E_<b>_", dataTypes: ["users"], sourceSystems: [] },
    previewTotal: 3,
    deletedTotal: null,
    status: "PENDING_APPROVAL",
    requestedByEmail: "requester@example.com",
    requestedAt: AT,
    decidedByEmail: null,
    decidedAt: null,
    ...overrides
  } as any;
}

describe("test-data-cleanup-requests page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const handler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { query: {}, session: {} as any };
    res = { render: vi.fn(), locals: { locale: "en" } };
    vi.mocked(listPendingTestDataCleanupRequests).mockResolvedValue([request()]);
    vi.mocked(listTestDataCleanupHistory).mockResolvedValue([
      request({ status: "COMPLETED", deletedTotal: 2, decidedByEmail: "approver@example.com", decidedAt: AT }),
      request({ status: "REJECTED", decidedByEmail: "approver@example.com", decidedAt: AT })
    ]);
  });

  it("should put the non-prod gate before the system admin role check", () => {
    // Assert
    expect(GET.slice(0, 2)).toEqual([gate, roleGuard]);
  });

  it("should render the pending requests with an escaped view link", async () => {
    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    const [template, options] = vi.mocked(res.render!).mock.calls[0] as [string, any];
    expect(template).toBe("test-data-cleanup-requests/index");
    const [row] = options.pendingRows;
    expect(row.slice(0, 4)).toEqual([
      { text: "requester@example.com", classes: "app-wrap-anywhere" },
      { text: `at ${AT.toISOString()}` },
      { text: "E2E_<b>_", classes: "app-wrap-anywhere" },
      { text: "3", format: "numeric" }
    ]);
    expect(row[4].html).toContain('href="/test-data-cleanup-request/6f1c2c3e-1a2b-4c3d-8e9f-0a1b2c3d4e5f"');
    expect(row[4].html).toContain("E2E_&lt;b&gt;_");
    expect(row[4].html).not.toContain("<b>");
  });

  it("should render the history with status tags, deciders and deleted counts", async () => {
    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    const [completed, rejected] = (vi.mocked(res.render!).mock.calls[0][1] as any).historyRows;
    expect(completed[0].html).toBe('<strong class="govuk-tag govuk-tag--green">Completed</strong>');
    expect(completed[3]).toEqual({ text: "approver@example.com", classes: "app-wrap-anywhere" });
    expect(completed[5]).toEqual({ text: "2", format: "numeric" });
    expect(rejected[0].html).toContain("Rejected");
    expect(rejected[5]).toEqual({ text: "None", format: "numeric" });
  });

  it("should show the rejection notice once", async () => {
    // Arrange
    req.session = { testDataCleanupNotice: "withdrawn" } as any;

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith("test-data-cleanup-requests/index", expect.objectContaining({ noticeText: en.notices.withdrawn }));
    expect((req.session as any).testDataCleanupNotice).toBeUndefined();
  });

  it("should render Welsh content with Welsh links", async () => {
    // Arrange
    res.locals = { locale: "cy" };

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    const options = vi.mocked(res.render!).mock.calls[0][1] as any;
    expect(options.pageTitle).toBe(cy.pageTitle);
    expect(options.noticeText).toBeUndefined();
    expect(options.pendingRows[0][4].html).toContain("?lng=cy");
  });

  it("should have the same content keys in English and Welsh", () => {
    // Assert
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
    for (const key of ["pendingColumns", "historyColumns", "notices"] as const) {
      expect(Object.keys(cy[key]).sort()).toEqual(Object.keys(en[key]).sort());
    }
  });
});
