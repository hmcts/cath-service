import type { NextFunction, Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./download.js";

vi.mock("@hmcts/azure-blob", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/azure-blob")>();
  return {
    ...actual,
    downloadBlob: vi.fn()
  };
});
vi.mock("@hmcts/publication", () => ({
  getContentType: vi.fn((ext) => {
    if (ext === ".pdf") return "application/pdf";
    if (ext === ".xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    return "application/octet-stream";
  }),
  getArtefactById: vi.fn(),
  resolveListType: vi.fn(),
  canAccessPublicationData: vi.fn()
}));

import { CONTAINER, downloadBlob } from "@hmcts/azure-blob";
import { canAccessPublicationData, getArtefactById } from "@hmcts/publication";

const middleware = GET[0] as RequestHandler;
const handler = GET[GET.length - 1] as RequestHandler;

describe("Download Route", () => {
  const mockRequest = (overrides?: Partial<Request>) =>
    ({
      query: {},
      ...overrides
    }) as unknown as Request;

  const mockResponse = () => {
    const res = {} as Response;
    res.status = vi.fn().mockReturnValue(res);
    res.json = vi.fn().mockReturnValue(res);
    res.setHeader = vi.fn().mockReturnValue(res);
    res.send = vi.fn().mockReturnValue(res);
    return res;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getArtefactById).mockResolvedValue({
      artefactId: "12345678-1234-1234-1234-123456789abc",
      listTypeId: 999,
      sensitivity: "CLASSIFIED"
    } as never);
    vi.mocked(canAccessPublicationData).mockReturnValue(true);
  });

  it("should return 400 when artefactId is missing", async () => {
    const req = mockRequest({ query: {} });
    const res = mockResponse();

    await handler(req, res, () => {});

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: "Invalid request" });
  });

  it("should return 403 without streaming the blob when the user cannot access the artefact", async () => {
    // Arrange
    const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc", type: "pdf" } });
    const res = mockResponse();
    vi.mocked(canAccessPublicationData).mockReturnValue(false);

    // Act
    await handler(req, res, () => {});

    // Assert
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: "Access denied" });
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("should return 400 when artefactId is not a valid UUID", async () => {
    const req = mockRequest({ query: { artefactId: "not-valid", type: "pdf" } });
    const res = mockResponse();

    await handler(req, res, () => {});

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: "Invalid request" });
  });

  it("should return 400 when type is not allowed", async () => {
    const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc", type: "exe" } });
    const res = mockResponse();

    await handler(req, res, () => {});

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: "Invalid request" });
  });

  it("should return file with correct headers when file exists", async () => {
    const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc", type: "pdf" } });
    const res = mockResponse();
    const mockBuffer = Buffer.from("pdf content");

    vi.mocked(downloadBlob).mockResolvedValue(mockBuffer);

    await handler(req, res, () => {});

    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/pdf");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="12345678-1234-1234-1234-123456789abc.pdf"');
    expect(res.send).toHaveBeenCalledWith(mockBuffer);
    expect(downloadBlob).toHaveBeenCalledWith("12345678-1234-1234-1234-123456789abc.pdf", CONTAINER.PUBLICATIONS);
  });

  it("should return 404 when file does not exist", async () => {
    const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc", type: "pdf" } });
    const res = mockResponse();

    vi.mocked(downloadBlob).mockResolvedValue(null);

    await handler(req, res, () => {});

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: "File not found" });
  });

  it("should return 404 without streaming the blob when the artefact does not exist", async () => {
    // Arrange
    const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc", type: "pdf" } });
    const res = mockResponse();
    vi.mocked(getArtefactById).mockResolvedValue(null);

    // Act
    await handler(req, res, () => {});

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: "File not found" });
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("should set correct content type for xlsx files", async () => {
    const req = mockRequest({ query: { artefactId: "12345678-1234-1234-1234-123456789abc", type: "xlsx" } });
    const res = mockResponse();
    const mockBuffer = Buffer.from("xlsx content");

    vi.mocked(downloadBlob).mockResolvedValue(mockBuffer);

    await handler(req, res, () => {});

    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="12345678-1234-1234-1234-123456789abc.xlsx"');
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, max-age=0, no-cache, no-store, must-revalidate");
    expect(res.send).toHaveBeenCalledWith(mockBuffer);
  });
});

describe("Download role gate middleware", () => {
  const mockRequest = (overrides?: Partial<Request>) =>
    ({
      query: { artefactId: "12345678-1234-1234-1234-123456789abc", type: "pdf" },
      originalUrl: "/sjp-press-list/download?artefactId=12345678-1234-1234-1234-123456789abc&type=pdf",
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

  it("should redirect an unauthenticated user to sign-in and remember the return URL", () => {
    // Arrange
    const req = mockRequest();
    const res = mockResponse();
    const next = vi.fn() as unknown as NextFunction;

    // Act
    middleware(req, res, next);

    // Assert
    expect(res.redirect).toHaveBeenCalledWith("/sign-in");
    expect(req.session.returnTo).toBe("/sjp-press-list/download?artefactId=12345678-1234-1234-1234-123456789abc&type=pdf");
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ["CFT_IDAM verified user", { role: "VERIFIED", provenance: "CFT_IDAM" }],
    ["PI_AAD verified user", { role: "VERIFIED", provenance: "PI_AAD" }],
    ["system admin", { role: "SYSTEM_ADMIN", provenance: "SSO" }]
  ])("should call next for a %s", (_label, user) => {
    // Arrange
    const req = mockRequest({ user } as Partial<Request>);
    const res = mockResponse();
    const next = vi.fn() as unknown as NextFunction;

    // Act
    middleware(req, res, next);

    // Assert
    expect(next).toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });
});
