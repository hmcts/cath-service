import { raiseTestDataCleanupRequest } from "@hmcts/system-admin-pages";
import { countCleanupMatches } from "@hmcts/test-data-cleanup";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET, POST } from "./index.js";

const gate = vi.hoisted(() => vi.fn());
const roleGuard = vi.hoisted(() => vi.fn());

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn((roles: string[]) => (roles.join() === "SYSTEM_ADMIN" ? roleGuard : vi.fn())),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/system-admin-pages", async () => ({
  ...(await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/presentation.js")),
  raiseTestDataCleanupRequest: vi.fn(),
  requireTestDataCleanupEnabled: () => gate,
  testDataCleanupEn: (await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/en.js")).en,
  testDataCleanupCy: (await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/cy.js")).cy
}));

vi.mock("@hmcts/test-data-cleanup", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/test-data-cleanup")>()),
  countCleanupMatches: vi.fn()
}));

const CRITERIA = { prefix: "E2E_123_", dataTypes: ["users" as const], sourceSystems: [] };
const USER = { id: "admin-1", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };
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
const NO_COUNTS = { ...COUNTS, users: 0 };

describe("test-data-cleanup-confirm page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];
  const postHandler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {}, query: {}, user: USER, session: { testDataCleanup: { criteria: CRITERIA } } as any };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(countCleanupMatches).mockResolvedValue(COUNTS);
    vi.mocked(raiseTestDataCleanupRequest).mockResolvedValue({ id: "req-1" } as any);
  });

  it("should put the non-prod gate before the system admin role check", () => {
    // Assert
    expect(GET.slice(0, 2)).toEqual([gate, roleGuard]);
    expect(POST.slice(0, 2)).toEqual([gate, roleGuard]);
  });

  describe("GET", () => {
    it("should render the warning page with the criteria and current counts", async () => {
      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      const [template, options] = vi.mocked(res.render!).mock.calls[0] as [string, any];
      expect(template).toBe("test-data-cleanup-confirm/index");
      expect(options.pageTitle).toBe(en.pageTitle);
      expect(options.countRows.at(-1).value.text).toBe("2");
      expect(options.errors).toBeUndefined();
    });

    it("should redirect to the search without criteria in the session", async () => {
      // Arrange
      req.session = {} as any;

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/test-data-cleanup");
    });

    it("should redirect to the search when nothing matches any more", async () => {
      // Arrange
      vi.mocked(countCleanupMatches).mockResolvedValue(NO_COUNTS);
      res.locals = { locale: "cy" };

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/test-data-cleanup?lng=cy");
    });
  });

  describe("POST", () => {
    it.each([
      ["", en.errorMessages.required],
      ["   ", en.errorMessages.required],
      ["E2E_999_", en.errorMessages.mismatch],
      ["e2e_123_", en.errorMessages.mismatch]
    ])("should not raise a request when the retyped prefix is %j", async (confirmPrefix, message) => {
      // Arrange
      req.body = { confirmPrefix };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(raiseTestDataCleanupRequest).not.toHaveBeenCalled();
      expect(res.render).toHaveBeenCalledWith(
        "test-data-cleanup-confirm/index",
        expect.objectContaining({ errors: [{ text: message, href: "#confirmPrefix" }], confirmPrefixError: { text: message } })
      );
      expect((req.session as any).testDataCleanup).toBeDefined();
    });

    it("should raise a request with the recomputed counts when the prefix matches, then clear the session", async () => {
      // Arrange
      req.body = { confirmPrefix: " E2E_123_ " };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(raiseTestDataCleanupRequest).toHaveBeenCalledWith(CRITERIA, COUNTS, USER);
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect((req.session as any).testDataCleanup).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledWith("/test-data-cleanup-requested?id=req-1");
    });

    it("should keep the Welsh language on the redirect", async () => {
      // Arrange
      req.body = { confirmPrefix: "E2E_123_" };
      res.locals = { locale: "cy" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/test-data-cleanup-requested?id=req-1&lng=cy");
    });

    it("should redirect to the search without raising when nothing matches any more", async () => {
      // Arrange
      req.body = { confirmPrefix: "E2E_123_" };
      vi.mocked(countCleanupMatches).mockResolvedValue(NO_COUNTS);

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(raiseTestDataCleanupRequest).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/test-data-cleanup");
    });

    it("should redirect to the search without criteria in the session", async () => {
      // Arrange
      req.session = {} as any;
      req.body = { confirmPrefix: "E2E_123_" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(raiseTestDataCleanupRequest).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/test-data-cleanup");
    });

    it("should show Welsh error messages", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      req.body = { confirmPrefix: "" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "test-data-cleanup-confirm/index",
        expect.objectContaining({ pageTitle: cy.pageTitle, confirmPrefixError: { text: cy.errorMessages.required } })
      );
    });
  });

  it("should have the same content keys in English and Welsh", () => {
    // Assert
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(cy.errorMessages).sort()).toEqual(Object.keys(en.errorMessages).sort());
  });
});
