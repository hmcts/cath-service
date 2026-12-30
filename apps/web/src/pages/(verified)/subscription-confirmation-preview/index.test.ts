import * as subscriptionsService from "@hmcts/subscriptions";
import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  buildVerifiedUserNavigation: vi.fn(() => []),
  requireAuth: vi.fn(() => (_req: any, _res: any, next: any) => next()),
  blockUserAccess: vi.fn(() => (_req: any, _res: any, next: any) => next())
}));

vi.mock("@hmcts/location", () => ({
  getLocationById: vi.fn((id: number) => ({
    locationId: id,
    name: `Location ${id}`,
    welshName: `Lleoliad ${id}`,
    subJurisdictions: [],
    regions: []
  }))
}));

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    listType: {
      findMany: vi.fn()
    }
  },
  Prisma: {
    PrismaClientKnownRequestError: class PrismaClientKnownRequestError extends Error {
      code: string;
      constructor(message: string, { code }: { code: string }) {
        super(message);
        this.code = code;
      }
    }
  }
}));

vi.mock("@hmcts/subscriptions", () => ({
  createCaseSubscription: vi.fn(),
  createSubscriptionListTypes: vi.fn(),
  getAllSubscriptionsByUserId: vi.fn(),
  getAllowedListTypeIdsForLocations: vi.fn(),
  replaceUserSubscriptions: vi.fn()
}));

describe("subscription-confirmation-preview", () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;

  beforeEach(() => {
    mockReq = {
      user: { id: "user123" } as any,
      body: {},
      path: "/subscription-confirmation-preview",
      session: {
        emailSubscriptions: {
          confirmedLocations: ["100"],
          pendingListTypeIds: [1, 2],
          pendingLanguage: "ENGLISH"
        }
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
    it("should resolve names only for visible list types", async () => {
      // Arrange
      const { prisma } = await import("@hmcts/postgres-prisma");
      vi.mocked(prisma.listType.findMany).mockResolvedValue([]);

      // Act
      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(prisma.listType.findMany).toHaveBeenCalledWith({
        where: { id: { in: expect.any(Array) }, isHidden: false }
      });
    });

    it("should render page with resolved location and list type names", async () => {
      const { prisma } = await import("@hmcts/postgres-prisma");
      vi.mocked(prisma.listType.findMany).mockResolvedValue([
        {
          id: 1,
          name: "Civil List",
          friendlyName: "Civil List",
          welshFriendlyName: null,
          shortenedFriendlyName: null,
          url: null,
          defaultSensitivity: null,
          allowedProvenance: ["MANUAL"],
          isNonStrategic: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null
        },
        {
          id: 2,
          name: "Family List",
          friendlyName: "Family List",
          welshFriendlyName: null,
          shortenedFriendlyName: null,
          url: null,
          defaultSensitivity: null,
          allowedProvenance: ["MANUAL"],
          isNonStrategic: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null
        }
      ] as any);

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-confirmation-preview/index",
        expect.objectContaining({
          locationRows: [expect.objectContaining({ locationId: "100", name: "Location 100" })],
          listTypes: expect.arrayContaining([expect.objectContaining({ listTypeId: 1, name: "Civil List" })]),
          languageDisplay: "English"
        })
      );
    });

    it("should display Welsh language label for WELSH language", async () => {
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: ["100"],
          pendingListTypeIds: [],
          pendingLanguage: "WELSH"
        }
      } as any;
      const { prisma } = await import("@hmcts/postgres-prisma");
      vi.mocked(prisma.listType.findMany).mockResolvedValue([]);

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith("subscription-confirmation-preview/index", expect.objectContaining({ languageDisplay: "Welsh" }));
    });

    it("should render case-only view without error when no locations but case subscriptions exist", async () => {
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: [],
          confirmedCaseSubscriptions: [{ caseName: "Test Case", caseNumber: "T/001", searchType: "CASE_NUMBER", searchValue: "T/001" }]
        }
      } as any;

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-confirmation-preview/index",
        expect.objectContaining({
          confirmedCaseSubscriptions: [expect.objectContaining({ caseName: "Test Case" })],
          locationRows: [],
          listTypes: []
        })
      );
      const renderCall = vi.mocked(mockRes.render).mock.calls[0][1] as Record<string, unknown>;
      expect(renderCall.errors).toBeUndefined();
    });

    it("should render error when no locations are confirmed", async () => {
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: [],
          pendingListTypeIds: [],
          pendingLanguage: undefined
        }
      } as any;

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-confirmation-preview/index",
        expect.objectContaining({
          locationRows: [],
          listTypes: [],
          errors: expect.objectContaining({
            errorList: expect.arrayContaining([expect.objectContaining({ text: "At least one subscription is needed.", href: "#" })])
          })
        })
      );
    });

    it("should render error when no list types are pending", async () => {
      const { prisma } = await import("@hmcts/postgres-prisma");
      vi.mocked(prisma.listType.findMany).mockResolvedValue([]);
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: ["100"],
          pendingListTypeIds: [],
          pendingLanguage: "ENGLISH"
        }
      } as any;

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-confirmation-preview/index",
        expect.objectContaining({
          locationRows: [expect.objectContaining({ locationId: "100" })],
          listTypes: [],
          errors: expect.objectContaining({
            errorList: expect.arrayContaining([expect.objectContaining({ text: "Please select a list type to continue.", href: "#select-list-types-link" })])
          })
        })
      );
    });

    it("should pass confirmedCaseSubscriptions to the template when present in session", async () => {
      const { prisma } = await import("@hmcts/postgres-prisma");
      vi.mocked(prisma.listType.findMany).mockResolvedValue([]);
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: ["100"],
          pendingListTypeIds: [1],
          pendingLanguage: "ENGLISH",
          confirmedCaseSubscriptions: [{ caseName: "Test Case", caseNumber: "T/001", searchType: "CASE_NUMBER", searchValue: "T/001" }]
        }
      } as any;
      vi.mocked(prisma.listType.findMany).mockResolvedValue([
        {
          id: 1,
          name: "Civil List",
          friendlyName: "Civil List",
          welshFriendlyName: null,
          shortenedFriendlyName: null,
          url: null,
          defaultSensitivity: null,
          allowedProvenance: ["MANUAL"],
          isNonStrategic: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null
        }
      ] as any);

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-confirmation-preview/index",
        expect.objectContaining({
          confirmedCaseSubscriptions: [expect.objectContaining({ caseName: "Test Case", caseNumber: "T/001" })]
        })
      );
    });
  });

  describe("POST", () => {
    it("should confirm subscriptions, clear session data and redirect", async () => {
      mockReq.body = { action: "confirm" };
      vi.mocked(subscriptionsService.getAllSubscriptionsByUserId).mockResolvedValue([]);
      vi.mocked(subscriptionsService.getAllowedListTypeIdsForLocations).mockResolvedValue([1, 2]);
      vi.mocked(subscriptionsService.replaceUserSubscriptions).mockResolvedValue({ added: 1, removed: 0 });
      vi.mocked(subscriptionsService.createSubscriptionListTypes).mockResolvedValue(undefined);

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(subscriptionsService.replaceUserSubscriptions).toHaveBeenCalledWith("user123", ["100"]);
      expect(subscriptionsService.createSubscriptionListTypes).toHaveBeenCalledWith("user123", [1, 2], "ENGLISH");
      expect(mockReq.session?.emailSubscriptions?.confirmationComplete).toBe(true);
      expect(mockReq.session?.emailSubscriptions?.pendingListTypeIds).toBeUndefined();
      expect(mockReq.session?.emailSubscriptions?.pendingLanguage).toBeUndefined();
      expect(mockReq.session?.emailSubscriptions?.confirmedCaseSubscriptions).toBeUndefined();
      expect(mockReq.session?.emailSubscriptions?.confirmedLocations).toEqual(["100"]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-confirmed");
    });

    it("should create case subscriptions and redirect to confirmed when no locations remain", async () => {
      mockReq.body = { action: "confirm" };
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: [],
          confirmedCaseSubscriptions: [{ caseName: "Test Case", caseNumber: "T/001", searchType: "CASE_NUMBER", searchValue: "T/001" }]
        }
      } as any;
      vi.mocked(subscriptionsService.createCaseSubscription).mockResolvedValue(undefined as any);

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(subscriptionsService.createCaseSubscription).toHaveBeenCalledWith("user123", "CASE_NUMBER", "T/001", "Test Case", "T/001");
      expect(subscriptionsService.replaceUserSubscriptions).not.toHaveBeenCalled();
      expect(mockReq.session?.emailSubscriptions?.confirmedCaseSubscriptions).toBeUndefined();
      expect(mockReq.session?.emailSubscriptions?.confirmationComplete).toBe(true);
      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-confirmed");
    });

    it("should create case subscriptions before location subscriptions when confirmedCaseSubscriptions present", async () => {
      mockReq.body = { action: "confirm" };
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: ["100"],
          pendingListTypeIds: [1],
          pendingLanguage: "ENGLISH",
          confirmedCaseSubscriptions: [{ caseName: "Test Case", caseNumber: "T/001", searchType: "CASE_NUMBER", searchValue: "T/001" }]
        }
      } as any;
      vi.mocked(subscriptionsService.createCaseSubscription).mockResolvedValue(undefined as any);
      vi.mocked(subscriptionsService.getAllSubscriptionsByUserId).mockResolvedValue([]);
      vi.mocked(subscriptionsService.getAllowedListTypeIdsForLocations).mockResolvedValue([1]);
      vi.mocked(subscriptionsService.replaceUserSubscriptions).mockResolvedValue({ added: 1, removed: 0 });
      vi.mocked(subscriptionsService.createSubscriptionListTypes).mockResolvedValue(undefined);

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(subscriptionsService.createCaseSubscription).toHaveBeenCalledWith("user123", "CASE_NUMBER", "T/001", "Test Case", "T/001");
      expect(subscriptionsService.replaceUserSubscriptions).toHaveBeenCalled();
      expect(mockReq.session?.emailSubscriptions?.confirmedCaseSubscriptions).toBeUndefined();
      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-confirmed");
    });

    it("should clear list types and language but keep case subscriptions when last location is removed", async () => {
      mockReq.body = { action: "remove-location", locationId: "100" };
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: ["100"],
          pendingListTypeIds: [1, 2],
          pendingLanguage: "ENGLISH",
          confirmedCaseSubscriptions: [{ caseName: "Test Case", caseNumber: "T/001", searchType: "CASE_NUMBER", searchValue: "T/001" }]
        }
      } as any;

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockReq.session?.emailSubscriptions?.confirmedLocations).toEqual([]);
      expect(mockReq.session?.emailSubscriptions?.pendingListTypeIds).toBeUndefined();
      expect(mockReq.session?.emailSubscriptions?.pendingLanguage).toBeUndefined();
      expect(mockReq.session?.emailSubscriptions?.confirmedCaseSubscriptions).toEqual([
        { caseName: "Test Case", caseNumber: "T/001", searchType: "CASE_NUMBER", searchValue: "T/001" }
      ]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-confirmation-preview");
    });

    it("should remove a location and keep list types when locations remain", async () => {
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: ["100", "200"],
          pendingListTypeIds: [1, 2],
          pendingLanguage: "ENGLISH"
        }
      } as any;
      mockReq.body = { action: "remove-location", locationId: "100" };

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockReq.session?.emailSubscriptions?.confirmedLocations).toEqual(["200"]);
      expect(mockReq.session?.emailSubscriptions?.pendingListTypeIds).toEqual([1, 2]);
      expect(mockReq.session?.emailSubscriptions?.pendingLanguage).toBe("ENGLISH");
      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-confirmation-preview");
    });

    it("should remove a list type from session and redirect back", async () => {
      mockReq.body = { action: "remove-list-type", listTypeId: "1" };

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockReq.session?.emailSubscriptions?.pendingListTypeIds).toEqual([2]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-confirmation-preview");
    });

    it("should remove a case subscription by index and redirect back", async () => {
      mockReq.body = { action: "remove-case-subscription", caseIndex: "0" };
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: ["100"],
          pendingListTypeIds: [1, 2],
          pendingLanguage: "ENGLISH",
          confirmedCaseSubscriptions: [
            { caseName: "Test Case A", caseNumber: "T/001", searchType: "CASE_NUMBER", searchValue: "T/001" },
            { caseName: "Test Case B", caseNumber: "T/002", searchType: "CASE_NUMBER", searchValue: "T/002" }
          ]
        }
      } as any;

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockReq.session?.emailSubscriptions?.confirmedCaseSubscriptions).toEqual([
        { caseName: "Test Case B", caseNumber: "T/002", searchType: "CASE_NUMBER", searchValue: "T/002" }
      ]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-confirmation-preview");
    });

    it("should redirect to subscription-add-list-language when action is change-version", async () => {
      mockReq.body = { action: "change-version" };

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-add-list-language");
    });

    it("should redirect to sign-in when no user in request", async () => {
      mockReq.user = undefined;
      mockReq.body = { action: "confirm" };

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.redirect).toHaveBeenCalledWith("/sign-in");
    });

    it("should handle P2002 duplicate case subscription errors gracefully when no locations", async () => {
      const { Prisma } = await import("@hmcts/postgres-prisma");
      mockReq.body = { action: "confirm" };
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: [],
          confirmedCaseSubscriptions: [{ caseName: "Duplicate Case", caseNumber: "D/001", searchType: "CASE_NUMBER", searchValue: "D/001" }]
        }
      } as any;
      vi.mocked(subscriptionsService.createCaseSubscription).mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002" })
      );

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-confirmed");
      expect(mockReq.session?.emailSubscriptions?.confirmationComplete).toBe(true);
    });

    it("should handle P2002 duplicate case subscription errors gracefully with locations", async () => {
      const { Prisma } = await import("@hmcts/postgres-prisma");
      mockReq.body = { action: "confirm" };
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: ["100"],
          pendingListTypeIds: [1],
          pendingLanguage: "ENGLISH",
          confirmedCaseSubscriptions: [{ caseName: "Duplicate Case", caseNumber: "D/001", searchType: "CASE_NUMBER", searchValue: "D/001" }]
        }
      } as any;
      vi.mocked(subscriptionsService.createCaseSubscription).mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002" })
      );
      vi.mocked(subscriptionsService.getAllSubscriptionsByUserId).mockResolvedValue([]);
      vi.mocked(subscriptionsService.getAllowedListTypeIdsForLocations).mockResolvedValue([1]);
      vi.mocked(subscriptionsService.replaceUserSubscriptions).mockResolvedValue({ added: 1, removed: 0 });
      vi.mocked(subscriptionsService.createSubscriptionListTypes).mockResolvedValue(undefined);

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-confirmed");
    });

    it("should render error when confirming without list types or language", async () => {
      const { prisma } = await import("@hmcts/postgres-prisma");
      mockReq.body = { action: "confirm" };
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: ["100"],
          pendingListTypeIds: [],
          pendingLanguage: undefined
        }
      } as any;
      vi.mocked(prisma.listType.findMany).mockResolvedValue([]);

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-confirmation-preview/index",
        expect.objectContaining({
          errors: expect.objectContaining({
            errorList: expect.arrayContaining([expect.objectContaining({ href: "#" })])
          })
        })
      );
      expect(mockRes.redirect).not.toHaveBeenCalled();
    });

    it("should render error when all confirmed locations are invalid", async () => {
      const { prisma } = await import("@hmcts/postgres-prisma");
      const { getLocationById } = await import("@hmcts/location");
      mockReq.body = { action: "confirm" };
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: ["999"],
          pendingListTypeIds: [1],
          pendingLanguage: "ENGLISH"
        }
      } as any;
      vi.mocked(getLocationById).mockResolvedValue(null);
      vi.mocked(prisma.listType.findMany).mockResolvedValue([
        {
          id: 1,
          name: "Test List",
          friendlyName: "Test List",
          welshFriendlyName: null,
          shortenedFriendlyName: null,
          url: null,
          defaultSensitivity: null,
          allowedProvenance: ["MANUAL"],
          isNonStrategic: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null
        }
      ] as any);

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-confirmation-preview/index",
        expect.objectContaining({
          locationRows: [],
          errors: expect.objectContaining({
            errorList: expect.arrayContaining([expect.objectContaining({ href: "#" })])
          })
        })
      );
    });

    it("should render error when no valid list types after filtering by location", async () => {
      const { prisma } = await import("@hmcts/postgres-prisma");
      const { getLocationById } = await import("@hmcts/location");
      mockReq.body = { action: "confirm" };
      mockReq.session = {
        emailSubscriptions: {
          confirmedLocations: ["100"],
          pendingListTypeIds: [99, 98],
          pendingLanguage: "ENGLISH"
        }
      } as any;
      vi.mocked(getLocationById).mockResolvedValue({
        locationId: 100,
        name: "Test Court",
        welshName: "Llys Prawf",
        subJurisdictions: [1],
        regions: []
      } as any);
      vi.mocked(subscriptionsService.getAllowedListTypeIdsForLocations).mockResolvedValue([1, 2]);
      vi.mocked(prisma.listType.findMany).mockResolvedValue([]);

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "subscription-confirmation-preview/index",
        expect.objectContaining({
          listTypes: [],
          errors: expect.objectContaining({
            errorList: expect.arrayContaining([expect.objectContaining({ href: "#select-list-types-link" })])
          })
        })
      );
    });
  });
});

describe("subscription-confirmation-preview characterisation", () => {
  const CASE_A = { caseName: "Case A", caseNumber: "A/1", searchType: "CASE_NUMBER", searchValue: "A/1" };
  const CASE_B = { caseName: "Case B", caseNumber: "B/1", searchType: "CASE_NUMBER", searchValue: "B/1" };
  const listTypeRecord = (id: number, friendlyName: string | null, welshFriendlyName: string | null) => ({
    id,
    name: `LIST_${id}`,
    friendlyName,
    welshFriendlyName
  });
  let req: Request;
  let res: Response;

  function buildRequest(body: Record<string, unknown>, emailSubscriptions?: Record<string, unknown>) {
    return { user: { id: "user123" }, body, path: "/subscription-confirmation-preview", session: { emailSubscriptions } } as unknown as Request;
  }

  async function post() {
    await POST[POST.length - 1](req, res, vi.fn());
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    const { getLocationById } = await import("@hmcts/location");
    const { prisma } = await import("@hmcts/postgres-prisma");
    vi.mocked(getLocationById).mockImplementation((async (id: number) =>
      id === 404 ? null : { locationId: id, name: `Location ${id}`, welshName: `Lleoliad ${id}` }) as never);
    vi.mocked(prisma.listType.findMany).mockResolvedValue([] as never);
    vi.mocked(subscriptionsService.createCaseSubscription).mockResolvedValue(undefined as never);
    vi.mocked(subscriptionsService.getAllSubscriptionsByUserId).mockResolvedValue([] as never);
    vi.mocked(subscriptionsService.getAllowedListTypeIdsForLocations).mockResolvedValue([1, 2] as never);
    res = { render: vi.fn(), redirect: vi.fn(), locals: {} } as unknown as Response;
  });

  describe("session-only actions", () => {
    it("should create the session namespace when removing a location without one, then clear pending list types and language", async () => {
      // Arrange
      req = buildRequest({ action: "remove-location", locationId: "100" });

      // Act
      await post();

      // Assert
      expect(req.session.emailSubscriptions).toEqual({ confirmedLocations: [] });
      expect(res.redirect).toHaveBeenCalledWith("/subscription-confirmation-preview");
    });

    it("should create the session namespace when removing a list type without one", async () => {
      // Arrange
      req = buildRequest({ action: "remove-list-type", listTypeId: "2" });

      // Act
      await post();

      // Assert
      expect(req.session.emailSubscriptions).toEqual({ pendingListTypeIds: [] });
      expect(res.redirect).toHaveBeenCalledWith("/subscription-confirmation-preview");
    });

    it("should leave case subscriptions unchanged when the case index is not a number", async () => {
      // Arrange
      req = buildRequest({ action: "remove-case-subscription", caseIndex: "abc" }, { confirmedCaseSubscriptions: [CASE_A] });

      // Act
      await post();

      // Assert
      expect(req.session.emailSubscriptions).toEqual({ confirmedCaseSubscriptions: [CASE_A] });
      expect(res.redirect).toHaveBeenCalledWith("/subscription-confirmation-preview");
    });

    it("should create an empty session namespace when removing a case subscription without one", async () => {
      // Arrange
      req = buildRequest({ action: "remove-case-subscription", caseIndex: "abc" });

      // Act
      await post();

      // Assert
      expect(req.session.emailSubscriptions).toEqual({});
    });

    it.each([
      { name: "remove-location without a location id", body: { action: "remove-location" } },
      { name: "remove-list-type without a list type id", body: { action: "remove-list-type" } },
      { name: "an unknown action", body: { action: "something-else" } }
    ])("should redirect back to the preview without changing the session for $name", async ({ body }) => {
      // Arrange
      const emailSubscriptions = { confirmedLocations: ["100"], pendingListTypeIds: [1] };
      req = buildRequest(body, { ...emailSubscriptions });

      // Act
      await post();

      // Assert
      expect(req.session.emailSubscriptions).toEqual(emailSubscriptions);
      expect(res.redirect).toHaveBeenCalledWith("/subscription-confirmation-preview");
    });

    it("should redirect to sign-in before handling any action when there is no user id", async () => {
      // Arrange
      req = buildRequest({ action: "remove-location", locationId: "100" }, { confirmedLocations: ["100"] });
      (req as { user?: unknown }).user = {};

      // Act
      await post();

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/sign-in");
      expect(req.session.emailSubscriptions).toEqual({ confirmedLocations: ["100"] });
    });
  });

  describe("confirm", () => {
    it("should stop at the first non-P2002 error for case-only confirmation and leave the session untouched", async () => {
      // Arrange
      const { Prisma } = await import("@hmcts/postgres-prisma");
      req = buildRequest({ action: "confirm" }, { confirmedLocations: [], confirmedCaseSubscriptions: [CASE_A, CASE_B, CASE_A] });
      vi.mocked(subscriptionsService.createCaseSubscription)
        .mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002" } as never))
        .mockRejectedValueOnce(new Error("database down"));

      // Act / Assert
      await expect(post()).rejects.toThrow("database down");
      expect(subscriptionsService.createCaseSubscription).toHaveBeenCalledTimes(2);
      expect(req.session.emailSubscriptions?.confirmedCaseSubscriptions).toEqual([CASE_A, CASE_B, CASE_A]);
      expect(req.session.emailSubscriptions?.confirmationComplete).toBeUndefined();
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it("should stop before replacing location subscriptions when a case subscription fails with a non-P2002 error", async () => {
      // Arrange
      req = buildRequest(
        { action: "confirm" },
        { confirmedLocations: ["100"], pendingListTypeIds: [1], pendingLanguage: "ENGLISH", confirmedCaseSubscriptions: [CASE_A] }
      );
      vi.mocked(subscriptionsService.createCaseSubscription).mockRejectedValueOnce(new Error("boom"));

      // Act / Assert
      await expect(post()).rejects.toThrow("boom");
      expect(subscriptionsService.replaceUserSubscriptions).not.toHaveBeenCalled();
      expect(subscriptionsService.createSubscriptionListTypes).not.toHaveBeenCalled();
    });

    it("should create case subscriptions one at a time, in order", async () => {
      // Arrange
      const order: string[] = [];
      vi.mocked(subscriptionsService.createCaseSubscription).mockImplementation((async (_userId: string, _type: string, value: string) => {
        order.push(`start ${value}`);
        await Promise.resolve();
        order.push(`end ${value}`);
      }) as never);
      req = buildRequest({ action: "confirm" }, { confirmedLocations: [], confirmedCaseSubscriptions: [CASE_A, CASE_B] });

      // Act
      await post();

      // Assert
      expect(order).toEqual(["start A/1", "end A/1", "start B/1", "end B/1"]);
    });

    it("should merge existing location subscriptions with resolved ones, filter list types and clear the pending session state", async () => {
      // Arrange
      req = buildRequest(
        { action: "confirm" },
        {
          confirmedLocations: ["100", "404", "200"],
          pendingListTypeIds: [1, 3, 2],
          pendingLanguage: "WELSH",
          confirmedCaseSubscriptions: [CASE_A],
          other: "kept"
        }
      );
      vi.mocked(subscriptionsService.getAllSubscriptionsByUserId).mockResolvedValue([
        { locationId: 200 },
        { caseNumber: "X" },
        { locationId: 300 },
        { locationId: "not-a-number" }
      ] as never);
      res.locals.navigation = { existing: true };

      // Act
      await post();

      // Assert
      expect(subscriptionsService.getAllowedListTypeIdsForLocations).toHaveBeenCalledWith([100, 200]);
      expect(subscriptionsService.replaceUserSubscriptions).toHaveBeenCalledWith("user123", ["200", "300", "100"]);
      expect(subscriptionsService.createSubscriptionListTypes).toHaveBeenCalledWith("user123", [1, 2], "WELSH");
      expect(req.session.emailSubscriptions).toEqual({ confirmedLocations: ["100", "404", "200"], other: "kept", confirmationComplete: true });
      expect(res.locals.navigation).toEqual({ existing: true, verifiedItems: [] });
      expect(res.redirect).toHaveBeenCalledWith("/subscription-confirmed");
    });

    it("should render the no-subscription error in Welsh when no confirmed location resolves and the language is unknown", async () => {
      // Arrange
      const { prisma } = await import("@hmcts/postgres-prisma");
      req = buildRequest({ action: "confirm" }, { confirmedLocations: ["404"], pendingListTypeIds: [1], pendingLanguage: "KLINGON" });
      res.locals.locale = "cy";
      vi.mocked(prisma.listType.findMany).mockResolvedValue([listTypeRecord(1, "Friendly", null)] as never);

      // Act
      await post();

      // Assert
      expect(res.render).toHaveBeenCalledWith("subscription-confirmation-preview/index", {
        ...cy,
        confirmedCaseSubscriptions: [],
        locationRows: [],
        listTypes: [{ listTypeId: 1, name: "Friendly" }],
        languageDisplay: cy.noLanguageSelected,
        errors: { titleText: cy.errorSummaryTitle, errorList: [{ text: cy.errorNoSubscription, href: "#" }] }
      });
    });

    it("should render the no-subscription error when there are no locations and no case subscriptions", async () => {
      // Arrange
      req = buildRequest({ action: "confirm" }, { confirmedLocations: [], pendingListTypeIds: [1], pendingLanguage: "ENGLISH" });

      // Act
      await post();

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "subscription-confirmation-preview/index",
        expect.objectContaining({
          locationRows: [],
          languageDisplay: "English",
          errors: expect.objectContaining({ errorList: [{ text: en.errorNoSubscription, href: "#" }] })
        })
      );
      expect(subscriptionsService.createCaseSubscription).not.toHaveBeenCalled();
    });

    it("should render the no-list-type error with Welsh location names and language when no pending list type is allowed", async () => {
      // Arrange
      req = buildRequest({ action: "confirm" }, { confirmedLocations: ["100", "404"], pendingListTypeIds: [9], pendingLanguage: "WELSH" });
      res.locals.locale = "cy";

      // Act
      await post();

      // Assert
      expect(res.render).toHaveBeenCalledWith("subscription-confirmation-preview/index", {
        ...cy,
        confirmedCaseSubscriptions: [],
        locationRows: [{ locationId: "100", name: "Lleoliad 100" }],
        listTypes: [],
        languageDisplay: "Cymraeg",
        errors: { titleText: cy.errorSummaryTitle, errorList: [{ text: cy.errorNoListType, href: "#select-list-types-link" }] }
      });
    });

    it("should render the no-data error with resolved rows when the language is missing", async () => {
      // Arrange
      req = buildRequest({ action: "confirm" }, { confirmedLocations: ["100"], pendingListTypeIds: [1], confirmedCaseSubscriptions: [CASE_A] });

      // Act
      await post();

      // Assert
      expect(res.render).toHaveBeenCalledWith("subscription-confirmation-preview/index", {
        ...en,
        confirmedCaseSubscriptions: [CASE_A],
        locationRows: [{ locationId: "100", name: "Location 100" }],
        listTypes: [],
        languageDisplay: en.noLanguageSelected,
        errors: { titleText: en.errorSummaryTitle, errorList: [{ text: en.errorNoData, href: "#" }] }
      });
      expect(subscriptionsService.createCaseSubscription).not.toHaveBeenCalled();
    });
  });

  describe("GET", () => {
    it("should render Welsh names, fall back through list type names and drop unresolved locations", async () => {
      // Arrange
      const { prisma } = await import("@hmcts/postgres-prisma");
      req = buildRequest({}, { confirmedLocations: ["100", "404"], pendingListTypeIds: [1, 2, 3], pendingLanguage: "ENGLISH_AND_WELSH" });
      res.locals.locale = "cy";
      res.locals.navigation = { existing: true };
      vi.mocked(prisma.listType.findMany).mockResolvedValue([
        listTypeRecord(1, "Friendly 1", "Cyfeillgar 1"),
        listTypeRecord(2, "Friendly 2", null),
        listTypeRecord(3, null, null)
      ] as never);

      // Act
      await GET[GET.length - 1](req, res, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith("subscription-confirmation-preview/index", {
        ...cy,
        confirmedCaseSubscriptions: [],
        locationRows: [{ locationId: "100", name: "Lleoliad 100" }],
        listTypes: [
          { listTypeId: 1, name: "Cyfeillgar 1" },
          { listTypeId: 2, name: "Friendly 2" },
          { listTypeId: 3, name: "LIST_3" }
        ],
        languageDisplay: "Saesneg a Chymraeg",
        pendingLanguage: "ENGLISH_AND_WELSH",
        errors: undefined
      });
      expect(res.locals.navigation).toEqual({ existing: true, verifiedItems: [] });
    });

    it("should show the no-language label when the pending language is unknown", async () => {
      // Arrange
      req = buildRequest({}, { confirmedLocations: ["100"], pendingListTypeIds: [1], pendingLanguage: "KLINGON" });

      // Act
      await GET[GET.length - 1](req, res, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith("subscription-confirmation-preview/index", expect.objectContaining({ languageDisplay: en.noLanguageSelected }));
    });
  });
});
