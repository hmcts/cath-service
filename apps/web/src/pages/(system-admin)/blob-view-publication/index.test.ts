import * as publication from "@hmcts/publication";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@hmcts/publication", () => ({
  getArtefactMetadata: vi.fn(),
  getArtefactType: vi.fn(),
  getFlatFileUrl: vi.fn(),
  getJsonContent: vi.fn(),
  getRenderedTemplateUrl: vi.fn()
}));

const { GET, POST } = await import("./index.js");

describe("blob-view-publication page", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(publication.getArtefactType).mockResolvedValue("json");

    mockRequest = {
      query: { artefactId: "abc-123" },
      session: {} as any
    };

    mockResponse = {
      render: vi.fn(),
      redirect: vi.fn()
    };
  });

  describe("GET", () => {
    it("should redirect to blob-view-locations when artefactId is missing", async () => {
      mockRequest.query = {};

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(mockResponse.redirect).toHaveBeenCalledWith("/blob-view-locations");
    });

    it("should render the blob-view-publication page with English content", async () => {
      const mockMetadata = {
        locationName: "Test Court",
        listType: "Civil Daily Cause List",
        displayFrom: "2024-01-01T00:00:00Z",
        displayTo: "2024-01-02T00:00:00Z"
      };
      const mockJsonContent = { cases: [{ id: "1", name: "Test Case" }] };
      const mockRenderedUrl = "https://example.com/rendered.html";

      vi.mocked(publication.getArtefactMetadata).mockResolvedValue(mockMetadata);
      vi.mocked(publication.getJsonContent).mockResolvedValue(mockJsonContent);
      vi.mocked(publication.getRenderedTemplateUrl).mockResolvedValue(mockRenderedUrl);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(publication.getArtefactMetadata).toHaveBeenCalledWith("abc-123");
      expect(publication.getJsonContent).toHaveBeenCalledWith("abc-123");
      expect(publication.getRenderedTemplateUrl).toHaveBeenCalledWith("abc-123");
      const renderCall = vi.mocked(mockResponse.render).mock.calls[0];
      expect(renderCall[0]).toBe("blob-view-publication/index");
      expect(renderCall[1]).toMatchObject({
        metadata: mockMetadata,
        renderedTemplateUrl: mockRenderedUrl,
        locale: "en"
      });
      // jsonContent should be present and escaped
      expect(renderCall[1].jsonContent).toBeTruthy();
    });

    it("should render the JSON view with a download link and payload size", async () => {
      vi.mocked(publication.getArtefactMetadata).mockResolvedValue({ locationName: "Test Court" } as any);
      vi.mocked(publication.getJsonContent).mockResolvedValue({ a: 1 });
      vi.mocked(publication.getRenderedTemplateUrl).mockResolvedValue(null);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      const renderCall = vi.mocked(mockResponse.render).mock.calls[0];
      expect(renderCall[1]).toMatchObject({
        header: "Blob Explorer – JSON file",
        isFlatFile: false,
        downloadUrl: "/blob-view-publication-download?artefactId=abc-123",
        downloadJsonText: "Download raw JSON payload (0.01KB)"
      });
      expect(publication.getFlatFileUrl).not.toHaveBeenCalled();
    });

    it("should render the flat file view when the artefact is a flat file", async () => {
      const mockMetadata = { locationName: "Test Court", listType: "Civil Daily Cause List" };
      vi.mocked(publication.getArtefactMetadata).mockResolvedValue(mockMetadata as any);
      vi.mocked(publication.getArtefactType).mockResolvedValue("flat-file");
      vi.mocked(publication.getFlatFileUrl).mockResolvedValue("/files/abc-123.pdf");

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(publication.getFlatFileUrl).toHaveBeenCalledWith("abc-123");
      expect(publication.getJsonContent).not.toHaveBeenCalled();
      expect(mockResponse.render).toHaveBeenCalledWith(
        "blob-view-publication/index",
        expect.objectContaining({
          header: "Blob Explorer – Flat file",
          isFlatFile: true,
          metadata: mockMetadata,
          flatFileUrl: "/files/abc-123.pdf",
          locale: "en"
        })
      );
    });

    it("should render the blob-view-publication page with Welsh content when lng=cy", async () => {
      mockRequest.query = { artefactId: "abc-123", lng: "cy" };

      const mockMetadata = {
        locationName: "Test Court",
        listType: "Civil Daily Cause List",
        displayFrom: "2024-01-01T00:00:00Z",
        displayTo: "2024-01-02T00:00:00Z"
      };

      vi.mocked(publication.getArtefactMetadata).mockResolvedValue(mockMetadata);
      vi.mocked(publication.getJsonContent).mockResolvedValue({ test: "data" });
      vi.mocked(publication.getRenderedTemplateUrl).mockResolvedValue("https://example.com/rendered.html");

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(mockResponse.render).toHaveBeenCalledWith(
        "blob-view-publication/index",
        expect.objectContaining({
          locale: "cy"
        })
      );
    });

    it("should handle null jsonContent", async () => {
      const mockMetadata = {
        locationName: "Test Court",
        listType: "Civil Daily Cause List",
        displayFrom: "2024-01-01T00:00:00Z",
        displayTo: "2024-01-02T00:00:00Z"
      };

      vi.mocked(publication.getArtefactMetadata).mockResolvedValue(mockMetadata);
      vi.mocked(publication.getJsonContent).mockResolvedValue(null);
      vi.mocked(publication.getRenderedTemplateUrl).mockResolvedValue("https://example.com/rendered.html");

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(mockResponse.render).toHaveBeenCalledWith(
        "blob-view-publication/index",
        expect.objectContaining({
          jsonContent: null
        })
      );
    });

    it("should render error when metadata is null", async () => {
      vi.mocked(publication.getArtefactMetadata).mockResolvedValue(null);
      vi.mocked(publication.getJsonContent).mockResolvedValue(null);
      vi.mocked(publication.getRenderedTemplateUrl).mockResolvedValue(null);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(mockResponse.render).toHaveBeenCalledWith(
        "blob-view-publication/index",
        expect.objectContaining({
          error: expect.any(String)
        })
      );
    });

    it("should render error when service fails", async () => {
      vi.mocked(publication.getArtefactMetadata).mockRejectedValue(new Error("Database error"));

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(mockResponse.render).toHaveBeenCalledWith(
        "blob-view-publication/index",
        expect.objectContaining({
          error: expect.any(String)
        })
      );
    });

    it("should escape HTML in jsonContent to prevent XSS", async () => {
      const mockMetadata = {
        locationName: "Test Court",
        listType: "Civil Daily Cause List",
        displayFrom: "2024-01-01T00:00:00Z",
        displayTo: "2024-01-02T00:00:00Z"
      };
      const mockJsonContent = {
        malicious: "<script>alert('XSS')</script>",
        normal: "safe content"
      };

      vi.mocked(publication.getArtefactMetadata).mockResolvedValue(mockMetadata);
      vi.mocked(publication.getJsonContent).mockResolvedValue(mockJsonContent);
      vi.mocked(publication.getRenderedTemplateUrl).mockResolvedValue(null);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      const renderCall = vi.mocked(mockResponse.render).mock.calls[0];
      const jsonContent = renderCall[1].jsonContent;

      // Verify HTML entities are escaped
      expect(jsonContent).toContain("&lt;script&gt;");
      expect(jsonContent).toContain("&lt;/script&gt;");
      expect(jsonContent).not.toContain("<script>");
      expect(jsonContent).not.toContain("</script>");
    });

    it("should escape ampersands in jsonContent", async () => {
      const mockMetadata = {
        locationName: "Test Court",
        listType: "Civil Daily Cause List",
        displayFrom: "2024-01-01T00:00:00Z",
        displayTo: "2024-01-02T00:00:00Z"
      };
      const mockJsonContent = {
        text: "Text 1",
        url: "http://example.com?foo=bar&baz=qux"
      };

      vi.mocked(publication.getArtefactMetadata).mockResolvedValue(mockMetadata);
      vi.mocked(publication.getJsonContent).mockResolvedValue(mockJsonContent);
      vi.mocked(publication.getRenderedTemplateUrl).mockResolvedValue(null);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      const renderCall = vi.mocked(mockResponse.render).mock.calls[0];
      const jsonContent = renderCall[1].jsonContent;

      // Verify ampersands are escaped
      expect(jsonContent).toContain("&amp;");
    });

    it("should escape quotes in jsonContent", async () => {
      const mockMetadata = {
        locationName: "Test Court",
        listType: "Civil Daily Cause List",
        displayFrom: "2024-01-01T00:00:00Z",
        displayTo: "2024-01-02T00:00:00Z"
      };
      const mockJsonContent = {
        text: "Text 2",
        attribute: "onclick='malicious()'"
      };

      vi.mocked(publication.getArtefactMetadata).mockResolvedValue(mockMetadata);
      vi.mocked(publication.getJsonContent).mockResolvedValue(mockJsonContent);
      vi.mocked(publication.getRenderedTemplateUrl).mockResolvedValue(null);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      const renderCall = vi.mocked(mockResponse.render).mock.calls[0];
      const jsonContent = renderCall[1].jsonContent;

      // Verify quotes are escaped
      expect(jsonContent).toContain("&quot;");
      expect(jsonContent).toContain("&#39;");
    });
  });

  describe("POST", () => {
    it("should redirect to blob-view-locations when artefactId is missing", async () => {
      mockRequest.query = {};

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(mockResponse.redirect).toHaveBeenCalledWith("/blob-view-locations");
    });

    it("should store artefactId in session and redirect to confirmation page", async () => {
      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(mockRequest.session.resubmissionArtefactId).toBe("abc-123");
      expect(mockResponse.redirect).toHaveBeenCalledWith("/blob-view-subscription-resubmit-confirmation?artefactId=abc-123");
    });
  });
});
