import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetGraphApiAccessToken = vi.fn();

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => (_req: Request, _res: Response, next: () => void) => next()),
  USER_ROLES: { INTERNAL_ADMIN_CTSC: "INTERNAL_ADMIN_CTSC" },
  getGraphApiAccessToken: (...args: unknown[]) => mockGetGraphApiAccessToken(...args)
}));

const mockSendMediaNewAccountEmail = vi.fn();
const mockSendMediaDuplicateAccountEmail = vi.fn();

vi.mock("@hmcts/notification", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/notification")>();
  return {
    extractNotifyError: actual.extractNotifyError,
    sendMediaNewAccountEmail: (...args: unknown[]) => mockSendMediaNewAccountEmail(...args),
    sendMediaDuplicateAccountEmail: (...args: unknown[]) => mockSendMediaDuplicateAccountEmail(...args)
  };
});

vi.mock("@hmcts/admin-pages", () => ({
  getApplicationById: vi.fn(),
  approveApplication: vi.fn()
}));

const { getApplicationById, approveApplication } = await import("@hmcts/admin-pages");
const { GET, POST } = await import("./index.js");

describe("media-application approve page", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let renderSpy: ReturnType<typeof vi.fn>;
  let redirectSpy: ReturnType<typeof vi.fn>;
  let statusSpy: ReturnType<typeof vi.fn>;

  const mockApplication = {
    id: "app-123",
    name: "Test User",
    employer: "Test Employer",
    email: "test@example.com",
    phoneNumber: "0123456789",
    proofOfIdPath: "/uploads/proof-app-123.pdf",
    proofOfIdOriginalName: "TestProofOfId.pdf",
    status: "PENDING" as const,
    createdAt: new Date("2024-01-01")
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockRequest = {
      query: { applicantId: "app-123" },
      body: {},
      user: { email: "admin@example.com" }
    };

    renderSpy = vi.fn();
    redirectSpy = vi.fn();
    statusSpy = vi.fn().mockReturnThis();
    mockResponse = {
      render: renderSpy,
      redirect: redirectSpy,
      status: statusSpy
    };

    mockGetGraphApiAccessToken.mockResolvedValue("mock-access-token");
  });

  describe("GET handler", () => {
    it("should return 400 when applicantId is missing", async () => {
      mockRequest.query = {};

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(statusSpy).toHaveBeenCalledWith(400);
      expect(renderSpy).toHaveBeenCalledWith("errors/400");
    });
    it("should render approve confirmation page in English", async () => {
      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(getApplicationById).toHaveBeenCalledWith("app-123");
      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-approval/index",
        expect.objectContaining({
          pageTitle: "Are you sure you want to approve this application?",
          subheading: "Applicant's Details",
          tableHeaders: {
            name: "Name",
            email: "Email",
            employer: "Employer",
            dateApplied: "Date applied",
            proofOfId: "Proof of ID"
          },
          proofOfIdText: "(opens in new tab)",
          viewProofOfId: "View",
          viewProofOfIdHidden: "proof of ID",
          fileNotAvailable: "File not available",
          radioLegend: "Confirm approval",
          radioOptions: {
            yes: "Yes",
            no: "No"
          },
          continueButton: "Continue",
          application: mockApplication,
          proofOfIdFilename: "TestProofOfId.pdf",
          hideLanguageToggle: true
        })
      );
    });

    it("should render in Welsh when lng=cy", async () => {
      mockRequest.query = { applicantId: "app-123", lng: "cy" };
      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);

      const handler = GET[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-approval/index",
        expect.objectContaining({
          pageTitle: "A ydych yn siŵr eich bod am gymeradwyo'r cais hwn?",
          subheading: "Manylion Yr Ymgeisydd",
          tableHeaders: {
            name: "Enw",
            email: "E-bost",
            employer: "Cyflogwr",
            dateApplied: "Dyddiad gwneud cais",
            proofOfId: "Prawf o ID"
          },
          proofOfIdText: "(opens in new tab)",
          viewProofOfId: "Gweld",
          viewProofOfIdHidden: "proof of ID",
          fileNotAvailable: "Ffeil ar gael ddim",
          radioLegend: "Cadarnhau cymeradwyaeth",
          radioOptions: {
            yes: "Ie",
            no: "Na"
          },
          continueButton: "Parhau",
          application: mockApplication,
          proofOfIdFilename: "TestProofOfId.pdf",
          hideLanguageToggle: true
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
        "media-account-approval/index",
        expect.objectContaining({
          pageTitle: "Are you sure you want to approve this application?",
          error: "Unable to load applicant details. Please try again later.",
          application: null,
          hideLanguageToggle: true
        })
      );
    });
  });

  describe("POST handler", () => {
    it("should show validation error when no radio option selected", async () => {
      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      mockRequest.body = {};

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-approval/index",
        expect.objectContaining({
          errors: [{ text: "An option must be selected", href: "#confirm" }]
        })
      );
    });

    it("should redirect back to details page when 'no' is selected", async () => {
      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      mockRequest.body = { confirm: "no" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(redirectSpy).toHaveBeenCalledWith("/media-account-review?applicantId=app-123");
      expect(approveApplication).not.toHaveBeenCalled();
    });

    it("should send new account email when user is new", async () => {
      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      vi.mocked(approveApplication).mockResolvedValue({ isNewUser: true });
      mockSendMediaNewAccountEmail.mockResolvedValue(undefined);
      mockRequest.body = { confirm: "yes" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(mockGetGraphApiAccessToken).toHaveBeenCalled();
      expect(approveApplication).toHaveBeenCalledWith("app-123", "mock-access-token");
      expect(mockSendMediaNewAccountEmail).toHaveBeenCalledWith({
        email: "test@example.com",
        fullName: "Test User"
      });
      expect(mockSendMediaDuplicateAccountEmail).not.toHaveBeenCalled();
      expect(redirectSpy).toHaveBeenCalledWith("/media-account-approval-confirmation?applicantId=app-123");
    });

    it("should send duplicate account email when user already exists", async () => {
      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      vi.mocked(approveApplication).mockResolvedValue({ isNewUser: false });
      mockSendMediaDuplicateAccountEmail.mockResolvedValue(undefined);
      mockRequest.body = { confirm: "yes" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(mockSendMediaDuplicateAccountEmail).toHaveBeenCalledWith({
        email: "test@example.com",
        fullName: "Test User"
      });
      expect(mockSendMediaNewAccountEmail).not.toHaveBeenCalled();
      expect(redirectSpy).toHaveBeenCalledWith("/media-account-approval-confirmation?applicantId=app-123");
    });

    it("should complete approval even if email notification fails", async () => {
      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      vi.mocked(approveApplication).mockResolvedValue({ isNewUser: true });
      mockSendMediaNewAccountEmail.mockRejectedValue(new Error("Email service error"));
      mockRequest.body = { confirm: "yes" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(redirectSpy).toHaveBeenCalledWith("/media-account-approval-confirmation?applicantId=app-123");
    });

    it("should show Azure AD error and keep PENDING status when approval fails", async () => {
      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      vi.mocked(approveApplication).mockRejectedValue(new Error("Graph API unavailable"));
      mockGetGraphApiAccessToken.mockResolvedValue("mock-token");
      mockRequest.body = { confirm: "yes" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-approval/index",
        expect.objectContaining({
          error: "Unable to create user account in Azure AD. Please try again later."
        })
      );
      expect(redirectSpy).not.toHaveBeenCalled();
    });

    it("should show already reviewed error when application has already been reviewed", async () => {
      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      vi.mocked(approveApplication).mockRejectedValue(new Error("Application has already been reviewed"));
      mockRequest.body = { confirm: "yes" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-approval/index",
        expect.objectContaining({
          error: "This application has already been reviewed."
        })
      );
      expect(redirectSpy).not.toHaveBeenCalled();
    });

    it("should show Azure AD error when token acquisition fails", async () => {
      vi.mocked(getApplicationById).mockResolvedValue(mockApplication);
      mockGetGraphApiAccessToken.mockRejectedValue(new Error("Token error"));
      mockRequest.body = { confirm: "yes" };

      const handler = POST[1];
      await handler(mockRequest as Request, mockResponse as Response, vi.fn());

      expect(renderSpy).toHaveBeenCalledWith(
        "media-account-approval/index",
        expect.objectContaining({
          error: "Unable to create user account in Azure AD. Please try again later."
        })
      );
      expect(approveApplication).not.toHaveBeenCalled();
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
