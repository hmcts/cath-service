import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  buildVerifiedUserNavigation: vi.fn(() => []),
  requireAuth: vi.fn(() => (_req: any, _res: any, next: any) => next()),
  blockUserAccess: vi.fn(() => (_req: any, _res: any, next: any) => next())
}));

describe("subscription-add", () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;

  beforeEach(() => {
    mockReq = {
      body: {},
      path: "/subscription-add"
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
        "subscription-add/index",
        expect.objectContaining({
          heading: "How do you want to add an email subscription?"
        })
      );
    });

    it("should render Welsh content when locale is cy", async () => {
      mockRes.locals = { locale: "cy" };

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-add/index",
        expect.objectContaining({
          heading: "Sut ydych chi eisiau ychwanegu tanysgrifiad e-bost?"
        })
      );
    });
  });

  describe("POST", () => {
    it("should show validation error when no option selected", async () => {
      mockReq.body = {};

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-add/index",
        expect.objectContaining({
          errors: expect.objectContaining({
            errorList: expect.arrayContaining([expect.objectContaining({ text: "Select how you want to add an email subscription" })])
          })
        })
      );
    });

    it.each([
      { subscriptionMethod: "courtOrTribunal", expected: "/location-name-search" },
      { subscriptionMethod: "caseName", expected: "/case-name-search" },
      { subscriptionMethod: "caseReference", expected: "/case-reference-number-search" }
    ])("should redirect to $expected for the $subscriptionMethod option", async ({ subscriptionMethod, expected }) => {
      mockReq.body = { subscriptionMethod };

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.redirect).toHaveBeenCalledWith(expected);
    });
  });
});
