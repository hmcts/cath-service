import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as _GET, POST as _POST } from "./index.js";

const getHandler = _GET[_GET.length - 1];
const postHandler = _POST[_POST.length - 1];

// Mock dependencies
vi.mock("@hmcts/system-admin-pages", () => ({
  findListTypeByName: vi.fn(async (name: string) => (name === "CIVIL_DAILY_CAUSE_LIST" ? { id: 5, name } : null))
}));

vi.mock("@hmcts/list-search-config", () => ({
  getConfigForListType: vi.fn(),
  saveConfig: vi.fn()
}));

import * as service from "@hmcts/list-search-config";

describe("edit-list-type-search-config page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();

    req = {
      query: { listType: "CIVIL_DAILY_CAUSE_LIST" },
      body: {}
    };

    res = {
      render: vi.fn(),
      redirect: vi.fn(),
      status: vi.fn().mockReturnThis(),
      send: vi.fn()
    };
  });

  describe("GET", () => {
    it("should render edit-list-type-search-config page in English", async () => {
      (service.getConfigForListType as any).mockResolvedValue(null);

      await getHandler(req as Request, res as Response);

      expect(res.render).toHaveBeenCalledWith(
        "edit-list-type-search-config/index",
        expect.objectContaining({
          pageTitle: "Configure list type search fields",
          heading: "Configure list type search fields",
          data: {
            caseNumberFieldName: "",
            caseNameFieldName: ""
          }
        })
      );
    });

    it("should render edit-list-type-search-config page in Welsh", async () => {
      req.query = { lng: "cy", listType: "CIVIL_DAILY_CAUSE_LIST" };
      (service.getConfigForListType as any).mockResolvedValue(null);

      await getHandler(req as Request, res as Response);

      expect(res.render).toHaveBeenCalledWith(
        "edit-list-type-search-config/index",
        expect.objectContaining({
          pageTitle: "Ffurfweddu meysydd chwilio math rhestr",
          heading: "Ffurfweddu meysydd chwilio math rhestr"
        })
      );
    });

    it("should load existing configuration", async () => {
      (service.getConfigForListType as any).mockResolvedValue({
        caseNumberFieldName: "caseRef",
        caseNameFieldName: "caseName"
      });

      await getHandler(req as Request, res as Response);

      expect(service.getConfigForListType).toHaveBeenCalledWith(5);
      expect(res.render).toHaveBeenCalledWith(
        "edit-list-type-search-config/index",
        expect.objectContaining({
          data: {
            caseNumberFieldName: "caseRef",
            caseNameFieldName: "caseName"
          }
        })
      );
    });

    it("should return 400 for a list type that does not exist", async () => {
      req.query = { listType: "NO_SUCH_LIST" };

      await getHandler(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.send).toHaveBeenCalledWith("Invalid list type");
    });
  });

  describe("POST", () => {
    it("should save configuration and redirect to success page", async () => {
      req.body = {
        caseNumberFieldName: "caseRef",
        caseNameFieldName: "caseName"
      };
      (service.saveConfig as any).mockResolvedValue({ success: true });

      await postHandler(req as Request, res as Response);

      expect(service.saveConfig).toHaveBeenCalledWith(5, "caseRef", "caseName");
      expect(res.redirect).toHaveBeenCalledWith("/edit-list-type-search-config-success");
    });

    it("should redirect with Welsh locale", async () => {
      req.query = { lng: "cy", listType: "CIVIL_DAILY_CAUSE_LIST" };
      req.body = {
        caseNumberFieldName: "caseRef",
        caseNameFieldName: "caseName"
      };
      (service.saveConfig as any).mockResolvedValue({ success: true });

      await postHandler(req as Request, res as Response);

      expect(res.redirect).toHaveBeenCalledWith("/edit-list-type-search-config-success?lng=cy");
    });

    it("should allow saving with blank fields", async () => {
      req.body = {
        caseNumberFieldName: "",
        caseNameFieldName: ""
      };
      (service.saveConfig as any).mockResolvedValue({ success: true });

      await postHandler(req as Request, res as Response);

      expect(service.saveConfig).toHaveBeenCalledWith(5, "", "");
      expect(res.redirect).toHaveBeenCalledWith("/edit-list-type-search-config-success");
    });

    it("should show validation errors when fields have invalid characters", async () => {
      req.body = {
        caseNumberFieldName: "case-number",
        caseNameFieldName: "case@name"
      };
      (service.saveConfig as any).mockResolvedValue({
        success: false,
        errors: [
          { field: "Case number field name", message: "Case number field name must contain only letters, numbers and underscores" },
          { field: "Case name field name", message: "Case name field name must contain only letters, numbers and underscores" }
        ]
      });

      await postHandler(req as Request, res as Response);

      expect(res.render).toHaveBeenCalledWith(
        "edit-list-type-search-config/index",
        expect.objectContaining({
          errors: expect.arrayContaining([
            expect.objectContaining({ text: "Case number field name must contain only letters, numbers and underscores" }),
            expect.objectContaining({ text: "Case name field name must contain only letters, numbers and underscores" })
          ]),
          fieldErrors: expect.objectContaining({
            caseNumberFieldName: { text: "Case number field name must contain only letters, numbers and underscores" },
            caseNameFieldName: { text: "Case name field name must contain only letters, numbers and underscores" }
          })
        })
      );
    });

    it("should return 400 for a list type that does not exist", async () => {
      req.query = { listType: "NO_SUCH_LIST" };

      await postHandler(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.send).toHaveBeenCalledWith("Invalid list type");
    });
  });
});
