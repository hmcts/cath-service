import type { Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./index.js";

vi.mock("@hmcts/publication", () => ({
  requirePublicationAccess: () => vi.fn((_req, _res, next) => next()),
  getArtefactById: vi.fn()
}));

import { getArtefactById } from "@hmcts/publication";

describe("file-publication page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let handler: RequestHandler;

  beforeEach(() => {
    vi.clearAllMocks();
    req = {
      query: {}
    };
    res = {
      redirect: vi.fn(),
      status: vi.fn().mockReturnThis(),
      render: vi.fn()
    };
    // GET is an array [middleware, handler], extract the handler
    handler = Array.isArray(GET) ? GET[GET.length - 1] : GET;
  });

  describe("GET", () => {
    it("should redirect to /400 when artefactId is missing", async () => {
      req.query = {};

      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/400");
      expect(res.redirect).toHaveBeenCalledTimes(1);
    });

    it("should redirect to /400 when artefactId is undefined", async () => {
      req.query = { artefactId: undefined };

      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/400");
    });

    it("should redirect to /404 when artefact is not found", async () => {
      req.query = { artefactId: "non-existent-id" };
      vi.mocked(getArtefactById).mockResolvedValue(null);

      await handler(req as Request, res as Response, vi.fn());

      expect(getArtefactById).toHaveBeenCalledWith("non-existent-id");
      expect(res.redirect).toHaveBeenCalledWith("/404");
      expect(res.redirect).toHaveBeenCalledTimes(1);
    });

    it("should return 501 for listTypeId 8 (civil-and-family list accessed via direct URL now)", async () => {
      req.query = { artefactId: "test-artefact-id" };
      const mockArtefact = {
        artefactId: "test-artefact-id",
        listTypeId: 8,
        locationId: "1",
        contentDate: new Date("2025-01-13"),
        language: "ENGLISH",
        provenance: "MANUAL_UPLOAD",
        displayFrom: new Date("2025-01-13"),
        displayTo: new Date("2025-01-20"),
        sensitivity: "PUBLIC",
        isFlatFile: false
      };
      vi.mocked(getArtefactById).mockResolvedValue(mockArtefact);

      await handler(req as Request, res as Response, vi.fn());

      expect(getArtefactById).toHaveBeenCalledWith("test-artefact-id");
      expect(res.status).toHaveBeenCalledWith(501);
      expect(res.render).toHaveBeenCalledWith("publication-not-implemented", {
        message: "This publication type is not yet available for viewing."
      });
    });

    it("should return 501 and render not-implemented for unsupported list types", async () => {
      req.query = { artefactId: "unsupported-artefact-id" };
      const mockArtefact = {
        artefactId: "unsupported-artefact-id",
        listTypeId: 999,
        locationId: "1",
        contentDate: new Date("2025-01-13"),
        language: "ENGLISH",
        provenance: "MANUAL_UPLOAD",
        displayFrom: new Date("2025-01-13"),
        displayTo: new Date("2025-01-20"),
        sensitivity: "PUBLIC",
        isFlatFile: false
      };
      vi.mocked(getArtefactById).mockResolvedValue(mockArtefact);

      await handler(req as Request, res as Response, vi.fn());

      expect(res.status).toHaveBeenCalledWith(501);
      expect(res.render).toHaveBeenCalledWith("publication-not-implemented", {
        message: "This publication type is not yet available for viewing."
      });
    });

    it("should render 501 for a flat file, as for any other publication", async () => {
      req.query = { artefactId: "flat-file-id", lng: "cy" };
      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: "flat-file-id",
        listTypeId: 999,
        locationId: "9",
        contentDate: new Date("2025-01-13"),
        language: "ENGLISH",
        provenance: "MANUAL_UPLOAD",
        displayFrom: new Date("2025-01-13"),
        displayTo: new Date("2025-01-20"),
        sensitivity: "PUBLIC",
        isFlatFile: true
      } as any);

      await handler(req as Request, res as Response, vi.fn());

      expect(res.status).toHaveBeenCalledWith(501);
      expect(res.render).toHaveBeenCalledWith("publication-not-implemented", {
        message: "This publication type is not yet available for viewing."
      });
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it("should redirect to /500 on database error", async () => {
      req.query = { artefactId: "error-id" };
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(getArtefactById).mockRejectedValue(new Error("Database connection failed"));

      await handler(req as Request, res as Response, vi.fn());

      expect(consoleErrorSpy).toHaveBeenCalledWith("Error loading publication:", expect.any(Error));
      expect(res.redirect).toHaveBeenCalledWith("/500");
      expect(res.redirect).toHaveBeenCalledTimes(1);

      consoleErrorSpy.mockRestore();
    });

    it("should call getArtefactById with correct artefactId", async () => {
      req.query = { artefactId: "specific-id-123" };
      vi.mocked(getArtefactById).mockResolvedValue(null);

      await handler(req as Request, res as Response, vi.fn());

      expect(getArtefactById).toHaveBeenCalledWith("specific-id-123");
    });

    it("should handle artefact with different listTypeId correctly", async () => {
      req.query = { artefactId: "another-type-id" };
      const mockArtefact = {
        artefactId: "another-type-id",
        listTypeId: 5,
        locationId: "2",
        contentDate: new Date("2025-01-13"),
        language: "ENGLISH",
        provenance: "MANUAL_UPLOAD",
        displayFrom: new Date("2025-01-13"),
        displayTo: new Date("2025-01-20"),
        sensitivity: "PUBLIC",
        isFlatFile: false
      };
      vi.mocked(getArtefactById).mockResolvedValue(mockArtefact);

      await handler(req as Request, res as Response, vi.fn());

      expect(res.status).toHaveBeenCalledWith(501);
      expect(res.render).toHaveBeenCalledTimes(1);
    });

    it("should not call render when redirecting on missing id", async () => {
      req.query = {};

      await handler(req as Request, res as Response, vi.fn());

      expect(res.render).not.toHaveBeenCalled();
    });

    it("should not call render when redirecting on not found", async () => {
      req.query = { artefactId: "not-found" };
      vi.mocked(getArtefactById).mockResolvedValue(null);

      await handler(req as Request, res as Response, vi.fn());

      expect(res.render).not.toHaveBeenCalled();
    });
  });
});
