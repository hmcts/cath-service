import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  buildVerifiedUserNavigation: vi.fn(() => []),
  requireAuth: vi.fn(() => (_req: any, _res: any, next: any) => next()),
  blockUserAccess: vi.fn(() => (_req: any, _res: any, next: any) => next())
}));

describe("subscription-add-list-language", () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;

  beforeEach(() => {
    mockReq = {
      body: {},
      path: "/subscription-add-list-language",
      session: {
        emailSubscriptions: {}
      } as any
    };
    mockRes = {
      render: vi.fn(),
      redirect: vi.fn(),
      locals: {}
    };
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("GET", () => {
    it("should render the page", async () => {
      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-add-list-language/index",
        expect.objectContaining({
          heading: "What version of the list do you want to receive?"
        })
      );
    });

    it("should render Welsh content when locale is cy", async () => {
      mockRes.locals = { locale: "cy" };

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-add-list-language/index",
        expect.objectContaining({
          heading: "Pa fersiwn o'r rhestr ydych chi am ei derbyn?"
        })
      );
    });
  });

  describe("POST", () => {
    it.each(["ENGLISH", "WELSH", "ENGLISH_AND_WELSH"])("should store %s in session and redirect", async (language) => {
      mockReq.body = { language };

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockReq.session?.emailSubscriptions?.pendingLanguage).toBe(language);
      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-confirmation-preview");
    });

    it("should show validation error when no language selected", async () => {
      mockReq.body = {};

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-add-list-language/index",
        expect.objectContaining({
          errors: expect.objectContaining({
            errorList: expect.arrayContaining([expect.objectContaining({ text: "Please select a version of the list type to continue." })])
          })
        })
      );
    });

    it("should show validation error when invalid language value submitted", async () => {
      mockReq.body = { language: "INVALID" };

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith("subscription-add-list-language/index", expect.objectContaining({ errors: expect.any(Object) }));
    });
  });
});
