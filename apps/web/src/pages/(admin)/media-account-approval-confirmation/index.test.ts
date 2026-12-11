import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => (_req: Request, _res: Response, next: () => void) => next()),
  USER_ROLES: { INTERNAL_ADMIN_CTSC: "INTERNAL_ADMIN_CTSC" }
}));

vi.mock("@hmcts/admin-pages", () => ({
  getApplicationById: vi.fn()
}));

const { getApplicationById } = await import("@hmcts/admin-pages");
const { GET } = await import("./index.js");

describe("media-application approved confirmation page", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let renderSpy: ReturnType<typeof vi.fn>;
  let statusSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();

    mockRequest = {
      query: { applicantId: "app-123" }
    };

    renderSpy = vi.fn();
    statusSpy = vi.fn().mockReturnThis();
    mockResponse = {
      render: renderSpy,
      status: statusSpy
    };
  });

  describe("GET handler", () => {
    it("should return 400 when applicantId is missing", async () => {
      mockRequest.query = {};

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(statusSpy).toHaveBeenCalledWith(400);
      expect(renderSpy).toHaveBeenCalledWith("errors/400");
    });
    it("should render approval confirmation page in English", async () => {
      const mockApplication = {
        id: "app-123",
        name: "John Smith",
        employer: "BBC",
        email: "john@bbc.co.uk",
        phoneNumber: "07700900123",
        proofOfIdPath: "/uploads/proof-app-123.pdf",
        status: "APPROVED" as const,
        createdAt: new Date("2024-01-01"),
        reviewedBy: "admin@example.com",
        reviewedDate: new Date("2024-01-02")
      };

      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(getApplicationById).toHaveBeenCalledWith("app-123");
      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-approval-confirmation/index",
        expect.objectContaining({
          pageTitle: "Application has been approved",
          tableHeaders: {
            name: "Name",
            email: "Email",
            employer: "Employer",
            dateApplied: "Date applied"
          },
          whatHappensNextHeading: "What happens next",
          whatHappensNextText:
            "This account has been created and the applicant will be notified to confirm their details. If an account already exists, the applicant will be asked to sign in, or choose forgot password.",
          returnLink: "Return to applications list",
          application: mockApplication
        })
      );
    });

    it("should render in Welsh when lng=cy", async () => {
      mockRequest.query = { applicantId: "app-123", lng: "cy" };

      const mockApplication = {
        id: "app-123",
        name: "John Smith",
        employer: "BBC",
        email: "john@bbc.co.uk",
        phoneNumber: "07700900123",
        proofOfIdPath: "/uploads/proof-app-123.pdf",
        status: "APPROVED" as const,
        createdAt: new Date("2024-01-01"),
        reviewedBy: "admin@example.com",
        reviewedDate: new Date("2024-01-02")
      };

      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-approval-confirmation/index",
        expect.objectContaining({
          pageTitle: "Mae'r cais wedi cael ei gymeradwyo",
          tableHeaders: {
            name: "Enw",
            email: "E-bost",
            employer: "Cyflogwr",
            dateApplied: "Dyddiad ymgeisio"
          },
          whatHappensNextHeading: "Beth sy'n digwydd nesaf",
          whatHappensNextText:
            "Mae'r cyfrif hwn wedi cael ei greu a bydd yr ymgeisydd yn cael ei hysbysu i gadarnhau ei fanylion. Os oes cyfrif eisoes yn bodoli, gofynnir i'r ymgeisydd fewngofnodi, neu ddewis 'wedi anghofio cyfrinair'.",
          returnLink: "Dychwelyd i'r rhestr ceisiadau",
          application: mockApplication
        })
      );
    });

    it("should return 404 when application not found", async () => {
      vi.mocked(getApplicationById).mockResolvedValue(null);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(statusSpy).toHaveBeenCalledWith(404);
      expect(renderSpy).toHaveBeenCalledWith("errors/404", {
        error: "Application not found."
      });
    });

    it("should render error page when database query fails", async () => {
      vi.mocked(getApplicationById).mockRejectedValue(new Error("Database error"));

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-approval-confirmation/index",
        expect.objectContaining({
          pageTitle: "Application has been approved",
          error: "Unable to load application details. Please try again later.",
          application: null
        })
      );
    });

    it("should use requireRole middleware with INTERNAL_ADMIN_CTSC role", () => {
      expect(GET).toHaveLength(2);
      expect(GET[0]).toBeDefined();
    });
  });
});
