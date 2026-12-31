import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: () => (_req: Request, _res: Response, next: () => void) => next(),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

describe("reference-data landing page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    req = { query: {}, body: {} };
    res = {
      render: vi.fn(),
      redirect: vi.fn(),
      locals: { locale: "en" }
    };
  });

  describe("GET", () => {
    it("should render tiles template in English", async () => {
      const handler = GET[GET.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.render).toHaveBeenCalledWith(
        "reference-data/index-tiles",
        expect.objectContaining({
          title: "What do you want to do?",
          radioItems: expect.arrayContaining([expect.objectContaining({ value: "upload-reference-data" })])
        })
      );
    });

    it("should offer six options including adding and updating a court", async () => {
      const { en } = await import("./en.js");

      expect(en.options).toHaveLength(6);
      expect(en.options.map((option) => option.href)).toEqual([
        "/reference-data-upload",
        "/region-data",
        "/location-jurisdiction-search",
        "/location-metadata-search",
        "/add-court-details?new=true",
        "/update-court-search"
      ]);
      expect(en.options.slice(4).map((option) => option.label)).toEqual(["Add a court or tribunal", "Update a court or tribunal"]);
    });
  });

  describe("POST", () => {
    it.each([
      { action: "upload-reference-data", expected: "/reference-data-upload" },
      { action: "manage-region-data", expected: "/region-data" },
      { action: "manage-location-jurisdiction-data", expected: "/location-jurisdiction-search" },
      { action: "manage-location-metadata", expected: "/location-metadata-search" },
      { action: "add-court", expected: "/add-court-details?new=true" },
      { action: "update-court", expected: "/update-court-search" }
    ])("should redirect to $expected when $action selected", async ({ action, expected }) => {
      req.body = { action };

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith(expected);
    });

    it("should re-render with error when no selection made", async () => {
      req.body = {};

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.render).toHaveBeenCalledWith(
        "reference-data/index-radios",
        expect.objectContaining({
          errors: [{ text: "Please select one option", href: "#action" }],
          radioError: { text: "Please select one option" }
        })
      );
    });
  });
});
