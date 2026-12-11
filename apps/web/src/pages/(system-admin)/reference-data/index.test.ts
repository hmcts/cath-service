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
          t: expect.objectContaining({ title: "What do you want to do?" }),
          radioItems: expect.arrayContaining([expect.objectContaining({ value: "upload-reference-data" })])
        })
      );
    });

    it("should offer six options including adding and updating a court", async () => {
      const { en } = await import("./en.js");
      const { cy } = await import("./cy.js");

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
      expect(cy.options.map((option) => option.href)).toEqual(en.options.map((option) => option.href));
    });

    it("should render in Welsh when locale is cy", async () => {
      res.locals = { locale: "cy" };

      const handler = GET[GET.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.render).toHaveBeenCalledWith(
        "reference-data/index-tiles",
        expect.objectContaining({
          t: expect.objectContaining({ title: "Beth yr ydych eisiau ei wneud?" })
        })
      );
    });
  });

  describe("POST", () => {
    it("should redirect to upload page when upload-reference-data selected", async () => {
      req.body = { action: "upload-reference-data" };

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/reference-data-upload");
    });

    it("should redirect to region data when manage-region-data selected", async () => {
      req.body = { action: "manage-region-data" };

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/region-data");
    });

    it("should redirect to location jurisdiction search when manage-location-jurisdiction-data selected", async () => {
      req.body = { action: "manage-location-jurisdiction-data" };

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/location-jurisdiction-search");
    });

    it("should redirect to location metadata search when manage-location-metadata selected", async () => {
      req.body = { action: "manage-location-metadata" };

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/location-metadata-search");
    });

    it("should redirect to the add court journey when add-court selected", async () => {
      req.body = { action: "add-court" };

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/add-court-details?new=true");
    });

    it("should redirect to the court search when update-court selected", async () => {
      req.body = { action: "update-court" };

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/update-court-search");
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
