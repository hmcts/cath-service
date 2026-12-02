import { getSourceSystemOptions, validateCleanupRequestCriteria } from "@hmcts/system-admin-pages";
import { DATA_TYPES } from "@hmcts/test-data-cleanup";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET, POST } from "./index.js";

const gate = vi.hoisted(() => vi.fn());
const roleGuard = vi.hoisted(() => vi.fn());

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn((roles: string[]) => (roles.length === 1 && roles[0] === "SYSTEM_ADMIN" ? roleGuard : vi.fn())),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/system-admin-pages", async () => {
  const { en: sharedEn } = await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/en.js");
  const { cy: sharedCy } = await import("../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/cy.js");
  return {
    getSourceSystemOptions: vi.fn(),
    requireTestDataCleanupEnabled: vi.fn(() => gate),
    validateCleanupRequestCriteria: vi.fn(),
    testDataCleanupEn: sharedEn,
    testDataCleanupCy: sharedCy
  };
});

const CRITERIA = { prefix: "E2E_123_", dataTypes: ["users" as const], createdFrom: "2026-01-05", sourceSystems: ["SNL"] };

describe("test-data-cleanup search page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];
  const postHandler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getSourceSystemOptions).mockResolvedValue([
      { value: "MANUAL_UPLOAD", text: "Manual Upload" },
      { value: "SNL", text: "SNL" }
    ]);
    req = { body: {}, query: {}, session: {} as any };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
  });

  it("should put the non-prod gate before the system admin role check", () => {
    // Assert
    expect(GET.slice(0, 2)).toEqual([gate, roleGuard]);
    expect(POST.slice(0, 2)).toEqual([gate, roleGuard]);
  });

  describe("GET", () => {
    it("should render an empty form with every data type and the source system options", async () => {
      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      const [template, options] = vi.mocked(res.render!).mock.calls[0] as [string, any];
      expect(template).toBe("test-data-cleanup/index");
      expect(options).toEqual(expect.objectContaining({ pageTitle: en.pageTitle, lngParam: "", errors: undefined }));
      expect(options.data).toEqual({
        prefix: "",
        dataTypes: [],
        createdFrom: { day: "", month: "", year: "" },
        createdTo: { day: "", month: "", year: "" },
        sourceSystems: []
      });
      expect(options.dataTypeItems).toHaveLength(DATA_TYPES.length);
      expect(options.dataTypeItems[0]).toEqual({ value: "artefacts", text: "Publications", checked: false });
      expect(options.sourceSystemItems).toEqual([
        { value: "MANUAL_UPLOAD", text: "Manual Upload", checked: false },
        { value: "SNL", text: "SNL", checked: false }
      ]);
    });

    it("should prefill the form from the criteria in the session", async () => {
      // Arrange
      req.session = { testDataCleanup: { criteria: CRITERIA } } as any;

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      const options = vi.mocked(res.render!).mock.calls[0][1] as any;
      expect(options.data).toEqual(
        expect.objectContaining({ prefix: "E2E_123_", dataTypes: ["users"], createdFrom: { day: "5", month: "1", year: "2026" }, sourceSystems: ["SNL"] })
      );
      expect(options.dataTypeItems.find((item: any) => item.value === "users").checked).toBe(true);
      expect(options.sourceSystemItems[1].checked).toBe(true);
    });

    it("should render Welsh content", async () => {
      // Arrange
      res.locals = { locale: "cy" };

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith("test-data-cleanup/index", expect.objectContaining({ pageTitle: cy.pageTitle, lngParam: "?lng=cy" }));
    });
  });

  describe("POST", () => {
    it("should store the validated criteria and redirect to the preview", async () => {
      // Arrange
      req.body = { prefix: "E2E_123_", dataTypes: "users", "createdFrom-day": "5", "createdFrom-month": "1", "createdFrom-year": "2026" };
      vi.mocked(validateCleanupRequestCriteria).mockResolvedValue({ isValid: true, criteria: CRITERIA });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(validateCleanupRequestCriteria).toHaveBeenCalledWith({
        prefix: "E2E_123_",
        dataTypes: ["users"],
        createdFrom: { day: "5", month: "1", year: "2026" },
        createdTo: { day: "", month: "", year: "" },
        sourceSystems: []
      });
      expect((req.session as any).testDataCleanup).toEqual({ criteria: CRITERIA });
      expect(res.redirect).toHaveBeenCalledWith("/test-data-cleanup-preview");
    });

    it("should keep the Welsh language on the redirect", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(validateCleanupRequestCriteria).mockResolvedValue({ isValid: true, criteria: CRITERIA });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/test-data-cleanup-preview?lng=cy");
    });

    it("should re-render with linked errors and the submitted data when validation fails", async () => {
      // Arrange
      req.body = { prefix: "E2E", sourceSystems: ["SNL"] };
      vi.mocked(validateCleanupRequestCriteria).mockResolvedValue({
        isValid: false,
        errors: [
          { field: "prefix", code: "prefix-too-short" },
          { field: "createdFrom", code: "created-from-invalid" },
          { field: "sourceSystems", code: "source-system-with-parents" }
        ]
      });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      const options = vi.mocked(res.render!).mock.calls[0][1] as any;
      expect(options.errors).toEqual([
        { text: en.errorMessages["prefix-too-short"], href: "#prefix" },
        { text: en.errorMessages["created-from-invalid"], href: "#createdFrom-day" },
        { text: en.errorMessages["source-system-with-parents"], href: "#sourceSystems" }
      ]);
      expect(options.fieldErrors.prefix).toEqual({ text: en.errorMessages["prefix-too-short"] });
      expect(options.data.prefix).toBe("E2E");
      expect(options.sourceSystemItems[1].checked).toBe(true);
      expect(res.redirect).not.toHaveBeenCalled();
      expect((req.session as any).testDataCleanup).toBeUndefined();
    });
  });

  it("should have the same content keys in English and Welsh", () => {
    // Assert
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(cy.errorMessages).sort()).toEqual(Object.keys(en.errorMessages).sort());
    expect(Object.keys(cy.dateParts).sort()).toEqual(Object.keys(en.dateParts).sort());
  });
});
