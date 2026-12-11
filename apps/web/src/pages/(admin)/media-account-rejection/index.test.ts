import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => (_req: Request, _res: Response, next: () => void) => next()),
  USER_ROLES: { INTERNAL_ADMIN_CTSC: "INTERNAL_ADMIN_CTSC" }
}));

vi.mock("@hmcts/notification", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/notification")>();
  return {
    extractNotifyError: actual.extractNotifyError,
    sendMediaRejectionEmail: vi.fn()
  };
});

vi.mock("@hmcts/admin-pages", () => ({
  getApplicationById: vi.fn(),
  rejectApplication: vi.fn()
}));

const { getApplicationById, rejectApplication } = await import("@hmcts/admin-pages");
const { sendMediaRejectionEmail } = await import("@hmcts/notification");
const { GET, POST } = await import("./index.js");

describe("media-application reject page", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let renderSpy: ReturnType<typeof vi.fn>;
  let redirectSpy: ReturnType<typeof vi.fn>;
  let statusSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();

    mockRequest = {
      query: { applicantId: "app-123" },
      body: {},
      user: { email: "admin@example.com" },
      session: {
        rejectionReasons: {
          selectedReasons: ["notAccredited", "invalidId"]
        }
      } as any
    };

    renderSpy = vi.fn();
    redirectSpy = vi.fn();
    statusSpy = vi.fn().mockReturnThis();
    mockResponse = {
      render: renderSpy,
      redirect: redirectSpy,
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
    it("should render reject confirmation page in English", async () => {
      const mockApplication = {
        id: "app-123",
        name: "John Smith",
        employer: "BBC",
        email: "john@bbc.co.uk",
        phoneNumber: "07700900123",
        proofOfIdPath: "/uploads/proof-app-123.pdf",
        status: "PENDING" as const,
        createdAt: new Date("2024-01-01")
      };

      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(getApplicationById).toHaveBeenCalledWith("app-123");
      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-rejection/index",
        expect.objectContaining({
          pageTitle: "Are you sure you want to reject this application?",
          subheading: "Applicant's Details",
          reasonsHeading: "Rejection Reasons",
          tableHeaders: {
            name: "Name",
            email: "Email",
            employer: "Employer",
            dateApplied: "Date applied",
            proofOfId: "Proof of ID"
          },
          viewLinkText: "View",
          radioLegend: "Confirm rejection",
          radioOptions: {
            yes: "Yes",
            no: "No"
          },
          continueButton: "Continue",
          emailPreview: expect.objectContaining({
            summaryText: expect.any(String),
            introText: expect.any(String)
          }),
          application: mockApplication,
          reasonsList: [
            ["<strong>The applicant is not an accredited member of the media.</strong>", expect.any(String)],
            ["<strong>ID provided has expired or is not a Press ID.</strong>", "Please provide a valid Press ID."]
          ]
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
        status: "PENDING" as const,
        createdAt: new Date("2024-01-01")
      };

      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-rejection/index",
        expect.objectContaining({
          pageTitle: "Ydych chi'n siŵr eich bod chi eisiau gwrthod y cais hwn?",
          subheading: "Manylion Yr Ymgeisydd",
          reasonsHeading: "Rhesymau dros Wrthod",
          tableHeaders: {
            name: "Enw",
            email: "E-bost",
            employer: "Cyflogwr",
            dateApplied: "Dyddiad ymgeisio",
            proofOfId: "Prawf o Hunaniaeth"
          },
          viewLinkText: "Gweld",
          radioLegend: "Cadarnhau gwrthod",
          radioOptions: {
            yes: "Ydw",
            no: "Nac ydw"
          },
          continueButton: "Parhau",
          emailPreview: expect.objectContaining({
            summaryText: expect.any(String),
            introText: expect.any(String)
          }),
          application: mockApplication,
          reasonsList: [
            ["<strong>Nid yw'r ymgeisydd yn aelod achrededig o'r cyfryngau.</strong>", expect.any(String)],
            ["<strong>Mae'r ID a ddarparwyd wedi dod i ben neu nid yw'n ID Wasg.</strong>", "Darparwch ID Wasg dilys."]
          ]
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
        "media-account-rejection/index",
        expect.objectContaining({
          pageTitle: "Are you sure you want to reject this application?",
          error: "Unable to load applicant details. Please try again later.",
          application: null
        })
      );
    });
  });

  describe("POST handler", () => {
    it("should show validation error when no radio option selected", async () => {
      const mockApplication = {
        id: "app-123",
        name: "John Smith",
        employer: "BBC",
        email: "john@bbc.co.uk",
        phoneNumber: "07700900123",
        proofOfIdPath: "/uploads/proof-app-123.pdf",
        status: "PENDING" as const,
        createdAt: new Date("2024-01-01")
      };

      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      mockRequest.body = {};

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-rejection/index",
        expect.objectContaining({
          pageTitle: "Are you sure you want to reject this application?",
          subheading: "Applicant's Details",
          reasonsHeading: "Rejection Reasons",
          tableHeaders: {
            name: "Name",
            email: "Email",
            employer: "Employer",
            dateApplied: "Date applied",
            proofOfId: "Proof of ID"
          },
          viewLinkText: "View",
          radioLegend: "Confirm rejection",
          radioOptions: {
            yes: "Yes",
            no: "No"
          },
          continueButton: "Continue",
          emailPreview: expect.objectContaining({
            summaryText: expect.any(String),
            introText: expect.any(String)
          }),
          application: mockApplication,
          reasonsList: [
            ["<strong>The applicant is not an accredited member of the media.</strong>", expect.any(String)],
            ["<strong>ID provided has expired or is not a Press ID.</strong>", "Please provide a valid Press ID."]
          ],
          errors: [{ text: "An option must be selected", href: "#confirm" }]
        })
      );
    });

    it("should show validation error in Welsh when lng=cy and no radio option selected", async () => {
      mockRequest.query = { applicantId: "app-123", lng: "cy" };
      const mockApplication = {
        id: "app-123",
        name: "John Smith",
        employer: "BBC",
        email: "john@bbc.co.uk",
        phoneNumber: "07700900123",
        proofOfIdPath: "/uploads/proof-app-123.pdf",
        status: "PENDING" as const,
        createdAt: new Date("2024-01-01")
      };

      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      mockRequest.body = {};

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(renderSpy).toHaveBeenCalledWith("media-account-rejection/index", {
        pageTitle: "Ydych chi'n siŵr eich bod chi eisiau gwrthod y cais hwn?",
        subheading: "Manylion Yr Ymgeisydd",
        reasonsHeading: "Rhesymau dros Wrthod",
        tableHeaders: {
          name: "Enw",
          email: "E-bost",
          employer: "Cyflogwr",
          dateApplied: "Dyddiad ymgeisio",
          proofOfId: "Prawf o Hunaniaeth"
        },
        viewLinkText: "Gweld",
        radioLegend: "Cadarnhau gwrthod",
        radioOptions: {
          yes: "Ydw",
          no: "Nac ydw"
        },
        continueButton: "Parhau",
        emailPreview: expect.objectContaining({
          summaryText: expect.any(String),
          introText: expect.any(String)
        }),
        application: mockApplication,
        reasonsList: [
          ["<strong>Nid yw'r ymgeisydd yn aelod achrededig o'r cyfryngau.</strong>", expect.any(String)],
          ["<strong>Mae'r ID a ddarparwyd wedi dod i ben neu nid yw'n ID Wasg.</strong>", "Darparwch ID Wasg dilys."]
        ],
        errors: [{ text: "Rhaid dewis opsiwn", href: "#confirm" }]
      });
    });

    it("should redirect back to details page when 'no' is selected", async () => {
      const mockApplication = {
        id: "app-123",
        name: "John Smith",
        employer: "BBC",
        email: "john@bbc.co.uk",
        phoneNumber: "07700900123",
        proofOfIdPath: "/uploads/proof-app-123.pdf",
        status: "PENDING" as const,
        createdAt: new Date("2024-01-01")
      };

      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      mockRequest.body = { confirm: "no" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(redirectSpy).toHaveBeenCalledWith("/media-account-review?applicantId=app-123");
      expect(rejectApplication).not.toHaveBeenCalled();
    });

    it("should reject application and redirect when 'yes' is selected", async () => {
      const mockApplication = {
        id: "app-123",
        name: "John Smith",
        employer: "BBC",
        email: "john@bbc.co.uk",
        phoneNumber: "07700900123",
        proofOfIdPath: "/uploads/proof-app-123.pdf",
        status: "PENDING" as const,
        createdAt: new Date("2024-01-01")
      };

      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      vi.mocked(rejectApplication).mockResolvedValue();
      vi.mocked(sendMediaRejectionEmail).mockResolvedValue();
      mockRequest.body = { confirm: "yes" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(rejectApplication).toHaveBeenCalledWith("app-123");
      expect(sendMediaRejectionEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: "John Smith",
          email: "john@bbc.co.uk",
          linkToService: expect.any(String)
        })
      );
      expect(redirectSpy).toHaveBeenCalledWith("/media-account-rejection-confirmation?applicantId=app-123");
    });

    it("should still reject even if email notification fails", async () => {
      const mockApplication = {
        id: "app-123",
        name: "John Smith",
        employer: "BBC",
        email: "john@bbc.co.uk",
        phoneNumber: "07700900123",
        proofOfIdPath: "/uploads/proof-app-123.pdf",
        status: "PENDING" as const,
        createdAt: new Date("2024-01-01")
      };

      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      vi.mocked(rejectApplication).mockResolvedValue();
      vi.mocked(sendMediaRejectionEmail).mockRejectedValue(new Error("Email service error"));
      mockRequest.body = { confirm: "yes" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(rejectApplication).toHaveBeenCalledWith("app-123");
      expect(redirectSpy).toHaveBeenCalledWith("/media-account-rejection-confirmation?applicantId=app-123");
    });

    it("should return 404 when application not found", async () => {
      vi.mocked(getApplicationById).mockResolvedValue(null);
      mockRequest.body = { confirm: "yes" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(statusSpy).toHaveBeenCalledWith(404);
      expect(renderSpy).toHaveBeenCalledWith("errors/404", {
        error: "Application not found."
      });
    });

    it("should render error page when database operation fails", async () => {
      vi.mocked(getApplicationById).mockRejectedValue(new Error("Database error"));
      mockRequest.body = { confirm: "yes" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-rejection/index",
        expect.objectContaining({
          pageTitle: "Are you sure you want to reject this application?",
          error: "Unable to load applicant details. Please try again later.",
          application: null
        })
      );
    });
  });

  it("should use requireRole middleware with INTERNAL_ADMIN_CTSC role for GET", () => {
    expect(GET).toHaveLength(2);
    expect(GET[0]).toBeDefined();
  });

  it("should use requireRole middleware with INTERNAL_ADMIN_CTSC role for POST", () => {
    expect(POST).toHaveLength(2);
    expect(POST[0]).toBeDefined();
  });
});
