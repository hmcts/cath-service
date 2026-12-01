import * as publication from "@hmcts/publication";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@hmcts/publication", () => ({
  getJsonContent: vi.fn()
}));

const { GET } = await import("./index.js");
const handler = GET[GET.length - 1];

describe("blob-view-publication-download page", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRequest = { query: { artefactId: "abc-123" } };
    mockResponse = {
      redirect: vi.fn(),
      render: vi.fn(),
      send: vi.fn(),
      setHeader: vi.fn(),
      status: vi.fn().mockReturnThis()
    };
  });

  it("should redirect to blob-view-locations when artefactId is missing", async () => {
    mockRequest.query = {};

    await handler(mockRequest as Request, mockResponse as Response, vi.fn());

    expect(mockResponse.redirect).toHaveBeenCalledWith("/blob-view-locations");
    expect(publication.getJsonContent).not.toHaveBeenCalled();
  });

  it("should send the raw JSON payload as an attachment", async () => {
    vi.mocked(publication.getJsonContent).mockResolvedValue({ cases: [{ id: "1" }] });

    await handler(mockRequest as Request, mockResponse as Response, vi.fn());

    expect(publication.getJsonContent).toHaveBeenCalledWith("abc-123");
    expect(mockResponse.setHeader).toHaveBeenCalledWith("Content-Type", "application/json");
    expect(mockResponse.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="abc-123.json"');
    expect(mockResponse.send).toHaveBeenCalledWith('{"cases":[{"id":"1"}]}');
  });

  it("should render 404 when there is no JSON payload", async () => {
    vi.mocked(publication.getJsonContent).mockResolvedValue(null);

    await handler(mockRequest as Request, mockResponse as Response, vi.fn());

    expect(mockResponse.status).toHaveBeenCalledWith(404);
    expect(mockResponse.render).toHaveBeenCalledWith("errors/404");
    expect(mockResponse.send).not.toHaveBeenCalled();
  });
});
