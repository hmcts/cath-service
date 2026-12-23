import type { NextFunction, Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./index.js";

vi.mock("@hmcts/azure-blob", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/azure-blob")>();
  return {
    ...actual,
    getBlobProperties: vi.fn(),
    downloadBlob: vi.fn()
  };
});
vi.mock("@hmcts/publication", () => ({
  getContentType: vi.fn(() => "application/pdf"),
  getArtefactById: vi.fn(),
  resolveListType: vi.fn(),
  canAccessPublicationData: vi.fn()
}));

import { CONTAINER, downloadBlob, getBlobProperties } from "@hmcts/azure-blob";
import { canAccessPublicationData, getArtefactById } from "@hmcts/publication";

const ARTEFACT_ID = "12345678-1234-1234-1234-123456789abc";

const middleware = GET[0] as RequestHandler;
const handler = GET[GET.length - 1] as RequestHandler;

describe("List Download Files Controller", () => {
  const mockRequest = (overrides?: Partial<Request>) =>
    ({
      query: {},
      ...overrides
    }) as unknown as Request;

  const mockResponse = () => {
    const res = {} as Response;
    res.status = vi.fn().mockReturnValue(res);
    res.render = vi.fn().mockReturnValue(res);
    res.setHeader = vi.fn().mockReturnValue(res);
    res.locals = { locale: "en" };
    return res;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getBlobProperties).mockResolvedValue(null);
    vi.mocked(getArtefactById).mockResolvedValue({ artefactId: ARTEFACT_ID, listTypeId: 999, sensitivity: "CLASSIFIED" } as never);
    vi.mocked(canAccessPublicationData).mockReturnValue(true);
  });

  it("should render 403 when the user cannot access the artefact", async () => {
    // Arrange
    const req = mockRequest({ query: { artefactId: ARTEFACT_ID } });
    const res = mockResponse();
    vi.mocked(canAccessPublicationData).mockReturnValue(false);

    // Act
    await handler(req, res, () => {});

    // Assert
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.render).toHaveBeenCalledWith("errors/403", expect.any(Object));
    expect(getBlobProperties).not.toHaveBeenCalled();
  });

  it("should render 400 when artefactId is missing", async () => {
    const req = mockRequest({ query: {} });
    const res = mockResponse();

    await handler(req, res, () => {});

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.render).toHaveBeenCalledWith("errors/400", expect.any(Object));
  });

  it("should render 400 when artefactId is not a valid UUID", async () => {
    const req = mockRequest({ query: { artefactId: "invalid" } });
    const res = mockResponse();

    await handler(req, res, () => {});

    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("should render 404 when no files are available", async () => {
    const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc" } });
    const res = mockResponse();

    await handler(req, res, () => {});

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404", expect.any(Object));
  });

  it("should render files page with available PDF", async () => {
    const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc" } });
    const res = mockResponse();

    vi.mocked(getBlobProperties).mockImplementation((blobName) => {
      if (String(blobName).endsWith(".pdf")) {
        return Promise.resolve({ size: 52400 });
      }
      return Promise.resolve(null);
    });

    await handler(req, res, () => {});

    expect(res.render).toHaveBeenCalledWith(
      "list-download-files/index",
      expect.objectContaining({
        artefactId: "12345678-1234-1234-1234-123456789abc",
        files: [
          {
            type: "pdf",
            url: "/list-download-files?artefactId=12345678-1234-1234-1234-123456789abc&type=pdf",
            sizeLabel: "51.2KB"
          }
        ]
      })
    );
  });

  it("should render files page with both PDF and Excel", async () => {
    const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc" } });
    const res = mockResponse();

    vi.mocked(getBlobProperties).mockImplementation((blobName) => {
      if (String(blobName).endsWith(".pdf")) return Promise.resolve({ size: 102400 });
      if (String(blobName).endsWith(".xlsx")) return Promise.resolve({ size: 37683 });
      return Promise.resolve(null);
    });

    await handler(req, res, () => {});

    expect(res.render).toHaveBeenCalledWith(
      "list-download-files/index",
      expect.objectContaining({
        files: [
          {
            type: "pdf",
            url: "/list-download-files?artefactId=12345678-1234-1234-1234-123456789abc&type=pdf",
            sizeLabel: "100.0KB"
          },
          {
            type: "xlsx",
            url: "/list-download-files?artefactId=12345678-1234-1234-1234-123456789abc&type=excel",
            sizeLabel: "36.8KB"
          }
        ]
      })
    );
    expect(getBlobProperties).toHaveBeenCalledWith("12345678-1234-1234-1234-123456789abc.pdf", CONTAINER.PUBLICATIONS);
    expect(getBlobProperties).toHaveBeenCalledWith("12345678-1234-1234-1234-123456789abc.xlsx", CONTAINER.PUBLICATIONS);
  });

  it("should use Welsh translations when locale is cy", async () => {
    const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc" } });
    const res = mockResponse();
    res.locals.locale = "cy";

    vi.mocked(getBlobProperties).mockResolvedValue({ size: 1024 });

    await handler(req, res, () => {});

    expect(res.render).toHaveBeenCalledWith(
      "list-download-files/index",
      expect.objectContaining({
        t: expect.objectContaining({ pageTitle: "Lawrlwytho eich ffeil" }),
        locale: "cy"
      })
    );
  });

  it("should download the file when a type is requested", async () => {
    const req = mockRequest({ query: { artefactId: ARTEFACT_ID, type: "pdf" } });
    const res = mockResponse();
    res.send = vi.fn().mockReturnValue(res);
    const fileBuffer = Buffer.from("pdf content");
    vi.mocked(downloadBlob).mockResolvedValue(fileBuffer);

    await handler(req, res, () => {});

    expect(downloadBlob).toHaveBeenCalledWith(`${ARTEFACT_ID}.pdf`, CONTAINER.PUBLICATIONS);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", `attachment; filename="${ARTEFACT_ID}.pdf"`);
    expect(res.send).toHaveBeenCalledWith(fileBuffer);
    expect(res.render).not.toHaveBeenCalled();
  });
});

describe("List Download Files requireListDownloadAccess middleware", () => {
  const mockNext = vi.fn() as unknown as NextFunction;

  const mockRequest = (overrides?: Partial<Request>) =>
    ({
      query: {},
      originalUrl: `/list-download-files?artefactId=${ARTEFACT_ID}`,
      session: {},
      ...overrides
    }) as unknown as Request;

  const mockResponse = () => {
    const res = {} as Response;
    res.redirect = vi.fn().mockReturnValue(res);
    return res;
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should redirect to sign-in and remember the page when user is not verified", async () => {
    const req = mockRequest({ user: { role: "BASIC" } } as Partial<Request>);
    const res = mockResponse();

    await middleware(req, res, mockNext);

    expect(res.redirect).toHaveBeenCalledWith("/sign-in");
    expect(req.session.returnTo).toBe(`/list-download-files?artefactId=${ARTEFACT_ID}`);
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("should call next when user is verified", async () => {
    const req = mockRequest({ user: { role: "VERIFIED" } } as Partial<Request>);
    const res = mockResponse();

    await middleware(req, res, mockNext);

    expect(mockNext).toHaveBeenCalled();
  });
});
