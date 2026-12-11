import { previewCleanup } from "@hmcts/test-data-cleanup";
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
  formatDateTime: (iso: string) => `formatted ${iso}`,
  requireTestDataCleanupEnabled: () => gate,
  testDataCleanupEn: (await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/en.js")).en,
  testDataCleanupCy: (await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/cy.js")).cy
}));

vi.mock("@hmcts/test-data-cleanup", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/test-data-cleanup")>()),
  previewCleanup: vi.fn()
}));

const CRITERIA = { prefix: "E2E_123_", dataTypes: ["users" as const, "locations" as const], createdFrom: "2026-01-01", sourceSystems: [] };
const DATE = new Date("2026-01-02T10:00:00.000Z");

function previewWith(overrides: Record<string, unknown> = {}) {
  const counts = {
    artefacts: 0,
    subscriptions: 1,
    users: 2,
    userArchives: 0,
    locations: 0,
    listTypes: 0,
    subJurisdictions: 0,
    jurisdictions: 0,
    regions: 0,
    mediaApplications: 0,
    thirdPartyUsers: 0
  };
  const samples = Object.fromEntries(Object.keys(counts).map((type) => [type, []]));
  return {
    counts,
    samples: {
      ...samples,
      users: [{ id: "u-1", label: "E2E_123_a@example.com (B2C)", date: DATE }],
      subscriptions: [{ id: "s-1", label: "LOCATION_ID: 1", date: null }]
    },
    excludedByDateFilter: ["locations"],
    ...overrides
  } as any;
}

describe("test-data-cleanup-preview page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const handler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { query: {}, session: { testDataCleanup: { criteria: CRITERIA } } as any };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(previewCleanup).mockResolvedValue(previewWith());
  });

  it("should put the non-prod gate before the system admin role check", () => {
    // Assert
    expect(GET.slice(0, 2)).toEqual([gate, roleGuard]);
  });

  it("should redirect to the search when there are no criteria in the session", async () => {
    // Arrange
    req.session = {} as any;

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.redirect).toHaveBeenCalledWith("/test-data-cleanup");
    expect(previewCleanup).not.toHaveBeenCalled();
  });

  it("should render the counts, samples and data types the date range leaves out", async () => {
    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(previewCleanup).toHaveBeenCalledWith(CRITERIA);
    const [template, options] = vi.mocked(res.render!).mock.calls[0] as [string, any];
    expect(template).toBe("test-data-cleanup-preview/index");
    expect(options.total).toBe(3);
    expect(options.countRows.map((row: any) => [row.key.text, row.value.text])).toEqual([
      ["Subscriptions", "1"],
      ["Users", "2"],
      ["Total", "3"]
    ]);
    expect(options.criteriaRows[0].value.text).toBe("E2E_123_");
    expect(options.excludedByDateFilter).toBe("Locations");
    expect(options.sampleRows).toEqual([
      [{ text: "Subscriptions" }, { text: "s-1" }, { text: "LOCATION_ID: 1" }, { text: "None" }],
      [{ text: "Users" }, { text: "u-1" }, { text: "E2E_123_a@example.com (B2C)" }, { text: `formatted ${DATE.toISOString()}` }]
    ]);
  });

  it("should render Welsh content and keep the language", async () => {
    // Arrange
    res.locals = { locale: "cy" };

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    const options = vi.mocked(res.render!).mock.calls[0][1] as any;
    expect(options.pageTitle).toBe(cy.pageTitle);
    expect(options.lngParam).toBe("?lng=cy");
  });

  it("should keep the Welsh language when redirecting without criteria", async () => {
    // Arrange
    req.session = {} as any;
    res.locals = { locale: "cy" };

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.redirect).toHaveBeenCalledWith("/test-data-cleanup?lng=cy");
  });

  it("should have the same content keys in English and Welsh", () => {
    // Assert
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(cy.sampleColumns).sort()).toEqual(Object.keys(en.sampleColumns).sort());
  });
});
