import type { NextFunction, Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/publication", () => ({
  getArtefactById: vi.fn(),
  resolveListType: vi.fn(),
  canAccessPublicationData: vi.fn()
}));

import { canAccessPublicationData, getArtefactById } from "@hmcts/publication";

const ARTEFACT_ID = "12345678-1234-1234-1234-123456789abc";

const middleware = GET[0] as RequestHandler;
const getHandler = GET[GET.length - 1] as RequestHandler;
const postHandler = POST[POST.length - 1] as RequestHandler;

describe("List Download Disclaimer Controller", () => {
  const mockRequest = (overrides?: Partial<Request>) =>
    ({
      query: {},
      body: {},
      path: "/list-download-disclaimer",
      ...overrides
    }) as unknown as Request;

  const mockResponse = () => {
    const res = {} as Response;
    res.status = vi.fn().mockReturnValue(res);
    res.render = vi.fn().mockReturnValue(res);
    res.setHeader = vi.fn().mockReturnValue(res);
    res.redirect = vi.fn().mockReturnValue(res);
    res.locals = { locale: "en" };
    return res;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getArtefactById).mockResolvedValue({ artefactId: ARTEFACT_ID, listTypeId: 999, sensitivity: "CLASSIFIED" } as never);
    vi.mocked(canAccessPublicationData).mockReturnValue(true);
  });

  describe("access control", () => {
    it("should render 403 on GET when the user cannot access the artefact", async () => {
      // Arrange
      const req = mockRequest({ query: { artefactId: ARTEFACT_ID } });
      const res = mockResponse();
      vi.mocked(canAccessPublicationData).mockReturnValue(false);

      // Act
      await getHandler(req, res, () => {});

      // Assert
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.render).toHaveBeenCalledWith("errors/403", expect.any(Object));
    });

    it("should render 403 on POST without redirecting when the user cannot access the artefact", async () => {
      // Arrange
      const req = mockRequest({ body: { artefactId: ARTEFACT_ID, agreed: "true" } });
      const res = mockResponse();
      vi.mocked(canAccessPublicationData).mockReturnValue(false);

      // Act
      await postHandler(req, res, () => {});

      // Assert
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.redirect).not.toHaveBeenCalled();
    });
  });

  describe("GET", () => {
    it("should render 400 when artefactId is missing", async () => {
      const req = mockRequest({ query: {} });
      const res = mockResponse();

      await getHandler(req, res, () => {});

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.render).toHaveBeenCalledWith("errors/400", expect.any(Object));
    });

    it("should render 400 when artefactId is not a valid UUID", async () => {
      const req = mockRequest({ query: { artefactId: "not-a-uuid" } });
      const res = mockResponse();

      await getHandler(req, res, () => {});

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.render).toHaveBeenCalledWith("errors/400", expect.any(Object));
    });

    it("should render disclaimer page with valid artefactId", async () => {
      const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc" } });
      const res = mockResponse();

      await getHandler(req, res, () => {});

      expect(res.render).toHaveBeenCalledWith(
        "list-download-disclaimer/index",
        expect.objectContaining({
          artefactId: "12345678-1234-1234-1234-123456789abc",
          errors: null
        })
      );
    });

    it("should use Welsh translations when locale is cy", async () => {
      const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc" } });
      const res = mockResponse();
      res.locals.locale = "cy";

      await getHandler(req, res, () => {});

      expect(res.render).toHaveBeenCalledWith(
        "list-download-disclaimer/index",
        expect.objectContaining({
          t: expect.objectContaining({ pageTitle: "Telerau ac amodau" }),
          locale: "cy"
        })
      );
    });
  });

  describe("POST", () => {
    it("should render 400 when the request has no body", async () => {
      // Arrange
      const req = mockRequest({ body: undefined });
      const res = mockResponse();

      // Act
      await postHandler(req, res, () => {});

      // Assert
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it("should render 400 when artefactId is missing", async () => {
      const req = mockRequest({ body: {} });
      const res = mockResponse();

      await postHandler(req, res, () => {});

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it("should render error when checkbox is not ticked", async () => {
      const req = mockRequest({
        body: { artefactId: "12345678-1234-1234-1234-123456789abc" }
      });
      const res = mockResponse();

      await postHandler(req, res, () => {});

      expect(res.render).toHaveBeenCalledWith(
        "list-download-disclaimer/index",
        expect.objectContaining({
          artefactId: "12345678-1234-1234-1234-123456789abc",
          errors: [{ text: "You must agree to the terms and conditions", href: "#agreed" }]
        })
      );
    });

    it("should redirect to files page when checkbox is ticked", async () => {
      const req = mockRequest({
        body: { artefactId: "12345678-1234-1234-1234-123456789abc", agreed: "yes" }
      });
      const res = mockResponse();

      await postHandler(req, res, () => {});

      expect(res.redirect).toHaveBeenCalledWith("/list-download-files?artefactId=12345678-1234-1234-1234-123456789abc");
    });

    it("should read artefactId from the query string when the body has none", async () => {
      const req = mockRequest({ query: { artefactId: ARTEFACT_ID }, body: { agreed: "yes" } });
      const res = mockResponse();

      await postHandler(req, res, () => {});

      expect(res.redirect).toHaveBeenCalledWith(`/list-download-files?artefactId=${ARTEFACT_ID}`);
    });

    it("should render 400 when artefactId is not a valid UUID", async () => {
      const req = mockRequest({
        body: { artefactId: "invalid", agreed: "yes" }
      });
      const res = mockResponse();

      await postHandler(req, res, () => {});

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.render).toHaveBeenCalledWith("errors/400", expect.any(Object));
    });
  });

  describe("requireListDownloadAccess middleware", () => {
    const mockNext = vi.fn() as unknown as NextFunction;

    it("should redirect to sign-in and remember the page when user is not verified", async () => {
      const req = mockRequest({
        query: { artefactId: ARTEFACT_ID },
        user: { role: "BASIC" },
        originalUrl: `/list-download-disclaimer?artefactId=${ARTEFACT_ID}`,
        session: {}
      } as Partial<Request>);
      const res = mockResponse();

      await middleware(req, res, mockNext);

      expect(res.redirect).toHaveBeenCalledWith("/sign-in");
      expect(req.session.returnTo).toBe(`/list-download-disclaimer?artefactId=${ARTEFACT_ID}`);
      expect(mockNext).not.toHaveBeenCalled();
    });

    it("should call next when user is verified", async () => {
      const req = mockRequest({ user: { role: "VERIFIED", provenance: "PI_AAD" }, session: {} } as Partial<Request>);
      const res = mockResponse();

      await middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });
  });
});
