import * as subscriptionService from "@hmcts/subscriptions";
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
  getLocationById: vi.fn((id) => ({
    locationId: id,
    name: `Location ${id}`,
    welshName: `Lleoliad ${id}`
  })),
  getLocationsByIds: vi.fn((ids) =>
    ids.map((id: number) => ({
      locationId: id,
      name: `Location ${id}`,
      welshName: `Lleoliad ${id}`,
      regions: [],
      subJurisdictions: []
    }))
  )
}));

vi.mock("@hmcts/subscriptions", () => ({
  getAllSubscriptionsByUserId: vi.fn(),
  getCourtSubscriptionsByUserId: vi.fn(),
  replaceUserSubscriptions: vi.fn(),
  savePendingSubscriptions: vi.fn(),
  deletePendingSubscriptions: vi.fn(),
  deletePendingCaseSubscriptions: vi.fn(),
  savePendingCaseSubscriptions: vi.fn(),
  createCaseSubscription: vi.fn()
}));

describe("pending-subscriptions", () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;

  beforeEach(() => {
    mockReq = {
      user: { id: "user123" } as any,
      body: {},
      session: {
        emailSubscriptions: {
          pendingSubscriptions: ["456", "789"]
        }
      } as any,
      path: "/pending-subscriptions",
      app: { locals: { redisClient: {} } } as any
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
    it("should render page with pending subscriptions", async () => {
      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "pending-subscriptions/index",
        expect.objectContaining({
          locations: expect.arrayContaining([
            expect.objectContaining({ locationId: "456", name: "Location 456" }),
            expect.objectContaining({ locationId: "789", name: "Location 789" })
          ]),
          isPlural: true
        })
      );
    });

    it("should render error when no pending subscriptions", async () => {
      mockReq.session = { emailSubscriptions: { pendingSubscriptions: [] } } as any;

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "pending-subscriptions/index",
        expect.objectContaining({
          errors: expect.any(Object),
          locations: []
        })
      );
    });

    it("should handle single pending subscription", async () => {
      mockReq.session = { emailSubscriptions: { pendingSubscriptions: ["456"] } } as any;

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "pending-subscriptions/index",
        expect.objectContaining({
          isPlural: false
        })
      );
    });
  });

  describe("POST", () => {
    it("should remove location when action is remove", async () => {
      mockReq.body = { action: "remove", locationId: "456" };

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockReq.session?.emailSubscriptions?.pendingSubscriptions).toEqual(["789"]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/pending-subscriptions");
    });

    it("should show error when removing last location", async () => {
      mockReq.session = { emailSubscriptions: { pendingSubscriptions: ["456"] } } as any;
      mockReq.body = { action: "remove", locationId: "456" };

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith(
        "pending-subscriptions/index",
        expect.objectContaining({
          errors: expect.any(Object)
        })
      );
    });

    it("should confirm subscriptions when action is confirm", async () => {
      // Arrange: session has pending location IDs
      mockReq.body = { action: "confirm" };

      // Act
      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      // Assert: locations are moved to confirmedLocations and user is redirected to list type selection
      expect(mockReq.session?.emailSubscriptions?.confirmedLocations).toEqual(["456", "789"]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-add-list");
    });

    it("should redirect when confirming with no pending subscriptions", async () => {
      mockReq.session = { emailSubscriptions: { pendingSubscriptions: [] } } as any;
      mockReq.body = { action: "confirm" };

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.redirect).toHaveBeenCalledWith("/location-name-search");
    });

    it("should handle error when confirming subscriptions", async () => {
      // Arrange: deletePendingSubscriptions throws an error
      mockReq.body = { action: "confirm" };
      vi.mocked(subscriptionService.deletePendingSubscriptions).mockRejectedValue(new Error("Test error"));

      // Act & Assert: error propagates (not caught by controller)
      await expect(POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn())).rejects.toThrow("Test error");
    });

    it("should preserve existing subscriptions when adding new ones", async () => {
      // Arrange: session has pending location IDs ["456", "789"]
      mockReq.body = { action: "confirm" };
      mockReq.session = { emailSubscriptions: { pendingSubscriptions: ["456", "789"] } } as any;
      vi.mocked(subscriptionService.deletePendingSubscriptions).mockResolvedValue(undefined);

      // Act
      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      // Assert: both pending subscriptions are moved to confirmedLocations
      expect(mockReq.session?.emailSubscriptions?.confirmedLocations).toEqual(["456", "789"]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/subscription-add-list");
    });
  });
});

describe("pending-subscriptions characterisation", () => {
  const CASE_A = { caseName: "Case A", caseNumber: "A/1", searchType: "CASE_NUMBER", searchValue: "A/1" };
  const CASE_B = { caseName: "Case B", caseNumber: null, searchType: "CASE_NAME", searchValue: "Case B" };
  let req: Request;
  let res: Response;

  function buildRequest(body: Record<string, unknown>, emailSubscriptions?: Record<string, unknown>, userId: string | null = "user123") {
    return {
      user: userId ? { id: userId } : undefined,
      body,
      session: { emailSubscriptions },
      path: "/pending-subscriptions",
      app: { locals: { redisClient: { name: "redis" } } }
    } as unknown as Request;
  }

  async function post() {
    await POST[POST.length - 1](req, res, vi.fn());
  }

  beforeEach(() => {
    vi.clearAllMocks();
    res = { render: vi.fn(), redirect: vi.fn(), locals: {} } as unknown as Response;
  });

  describe("GET", () => {
    it("should merge confirmed case subscriptions ahead of pending ones, de-duplicate them and use Welsh names", async () => {
      // Arrange
      const duplicateOfA = { ...CASE_A, caseName: "Duplicate" };
      const duplicateOfB = { ...CASE_B, caseName: "Duplicate B" };
      req = buildRequest(
        {},
        {
          confirmedCaseSubscriptions: [CASE_A, CASE_B],
          pendingCaseSubscriptions: [duplicateOfA, duplicateOfB],
          pendingSubscriptions: ["1"],
          confirmedLocations: ["1", "2"]
        }
      );
      res.locals.locale = "cy";
      res.locals.navigation = { existing: true };

      // Act
      await GET[GET.length - 1](req, res, vi.fn());

      // Assert
      expect(req.session.emailSubscriptions).toEqual({
        pendingCaseSubscriptions: [CASE_A, CASE_B],
        pendingSubscriptions: ["1"],
        confirmedLocations: ["1", "2"]
      });
      expect(res.render).toHaveBeenCalledWith("pending-subscriptions/index", {
        ...cy,
        locations: [
          { locationId: "1", name: "Lleoliad 1" },
          { locationId: "2", name: "Lleoliad 2" }
        ],
        pendingCaseSubscriptions: [CASE_A, CASE_B],
        confirmButton: cy.confirmButton
      });
      expect(res.locals.navigation).toEqual({ existing: true, verifiedItems: [] });
    });

    it("should use the case-only confirm label when there are cases but no locations", async () => {
      // Arrange
      req = buildRequest({}, { pendingCaseSubscriptions: [CASE_A] });

      // Act
      await GET[GET.length - 1](req, res, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith("pending-subscriptions/index", {
        ...en,
        locations: [],
        pendingCaseSubscriptions: [CASE_A],
        confirmButton: en.confirmSubscription
      });
    });

    it("should use the singular confirm label for a single location", async () => {
      // Arrange
      req = buildRequest({}, { pendingSubscriptions: ["7"] });

      // Act
      await GET[GET.length - 1](req, res, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith("pending-subscriptions/index", {
        ...en,
        locations: [{ locationId: "7", name: "Location 7" }],
        isPlural: false,
        confirmButton: en.confirmButton
      });
    });
  });

  describe("POST remove-case", () => {
    it("should create the session namespace and keep the list when the index is not a number and there is no user", async () => {
      // Arrange
      req = buildRequest({ action: "remove-case", caseIndex: "x" }, undefined, null);

      // Act
      await post();

      // Assert
      expect(req.session.emailSubscriptions).toEqual({ pendingCaseSubscriptions: [] });
      expect(subscriptionService.savePendingCaseSubscriptions).not.toHaveBeenCalled();
      expect(subscriptionService.deletePendingCaseSubscriptions).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/pending-subscriptions");
    });

    it("should save the remaining cases to redis when some are left", async () => {
      // Arrange
      req = buildRequest({ action: "remove-case", caseIndex: "0" }, { pendingCaseSubscriptions: [CASE_A, CASE_B] });

      // Act
      await post();

      // Assert
      expect(req.session.emailSubscriptions?.pendingCaseSubscriptions).toEqual([CASE_B]);
      expect(subscriptionService.savePendingCaseSubscriptions).toHaveBeenCalledWith({ name: "redis" }, "user123", [CASE_B]);
      expect(subscriptionService.deletePendingCaseSubscriptions).not.toHaveBeenCalled();
    });

    it("should delete the pending cases from redis when the last one is removed", async () => {
      // Arrange
      req = buildRequest({ action: "remove-case", caseIndex: "0" }, { pendingCaseSubscriptions: [CASE_A] });

      // Act
      await post();

      // Assert
      expect(subscriptionService.deletePendingCaseSubscriptions).toHaveBeenCalledWith({ name: "redis" }, "user123");
      expect(subscriptionService.savePendingCaseSubscriptions).not.toHaveBeenCalled();
    });
  });

  describe("POST remove", () => {
    it("should merge confirmed locations into pending, remove the location from both and skip redis without a user", async () => {
      // Arrange
      req = buildRequest({ action: "remove", locationId: "2" }, { pendingSubscriptions: ["1", "2"], confirmedLocations: ["3", "2"] }, null);

      // Act
      await post();

      // Assert
      expect(req.session.emailSubscriptions).toEqual({ pendingSubscriptions: ["1", "3"], confirmedLocations: ["3"] });
      expect(subscriptionService.savePendingSubscriptions).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/pending-subscriptions");
    });

    it("should redirect back when the last location is removed but case subscriptions remain", async () => {
      // Arrange
      req = buildRequest({ action: "remove", locationId: "1" }, { pendingSubscriptions: ["1"], pendingCaseSubscriptions: [CASE_A] });

      // Act
      await post();

      // Assert
      expect(subscriptionService.deletePendingSubscriptions).toHaveBeenCalledWith({ name: "redis" }, "user123");
      expect(res.redirect).toHaveBeenCalledWith("/pending-subscriptions");
      expect(res.render).not.toHaveBeenCalled();
    });

    it("should render the at-least-one error in Welsh without touching redis when the last location is removed with no user", async () => {
      // Arrange
      req = buildRequest({ action: "remove", locationId: "1" }, undefined, null);
      (req.session as { emailSubscriptions?: unknown }).emailSubscriptions = { pendingSubscriptions: ["1"] };
      res.locals.locale = "cy";
      res.locals.navigation = { existing: true };

      // Act
      await post();

      // Assert
      expect(subscriptionService.deletePendingSubscriptions).not.toHaveBeenCalled();
      expect(res.render).toHaveBeenCalledWith("pending-subscriptions/index", {
        ...cy,
        errors: { titleText: cy.errorSummaryTitle, errorList: [{ text: cy.errorAtLeastOne, href: "#" }] },
        locations: [],
        showBackToSearch: true
      });
      expect(res.locals.navigation).toEqual({ existing: true, verifiedItems: [] });
    });

    it("should create the session namespace when removing without one", async () => {
      // Arrange
      req = buildRequest({ action: "remove", locationId: "1" });

      // Act
      await post();

      // Assert
      expect(req.session.emailSubscriptions).toEqual({ pendingSubscriptions: [], confirmedLocations: [] });
    });
  });

  describe("POST confirm", () => {
    it("should redirect to sign-in without creating the session namespace when there is no user", async () => {
      // Arrange
      req = buildRequest({ action: "confirm" }, undefined, null);

      // Act
      await post();

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/sign-in");
      expect(req.session.emailSubscriptions).toBeUndefined();
    });

    it("should create the session namespace and redirect to the search when there is nothing to confirm", async () => {
      // Arrange
      req = buildRequest({ action: "confirm" });

      // Act
      await post();

      // Assert
      expect(req.session.emailSubscriptions).toEqual({});
      expect(res.redirect).toHaveBeenCalledWith("/location-name-search");
    });

    it("should move cases and merged locations to confirmed state and clear redis when both are present", async () => {
      // Arrange
      req = buildRequest(
        { action: "confirm" },
        {
          pendingCaseSubscriptions: [CASE_A],
          caseSearchResults: [{ caseNumber: "A/1", caseName: "Case A" }],
          pendingSubscriptions: ["1"],
          confirmedLocations: ["2"]
        }
      );

      // Act
      await post();

      // Assert
      expect(req.session.emailSubscriptions).toEqual({ confirmedCaseSubscriptions: [CASE_A], confirmedLocations: ["1", "2"] });
      expect(vi.mocked(subscriptionService.deletePendingCaseSubscriptions).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(subscriptionService.deletePendingSubscriptions).mock.invocationCallOrder[0]
      );
      expect(subscriptionService.createCaseSubscription).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/subscription-add-list");
    });

    it("should stop at the first non-P2002 error when confirming cases only", async () => {
      // Arrange
      const { Prisma } = await import("@hmcts/postgres-prisma");
      req = buildRequest({ action: "confirm" }, { pendingCaseSubscriptions: [CASE_A, CASE_B, CASE_A] });
      vi.mocked(subscriptionService.createCaseSubscription)
        .mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "test" }))
        .mockRejectedValueOnce(new Error("database down"));

      // Act / Assert
      await expect(post()).rejects.toThrow("database down");
      expect(subscriptionService.createCaseSubscription).toHaveBeenCalledTimes(2);
      expect(req.session.emailSubscriptions?.pendingCaseSubscriptions).toEqual([CASE_A, CASE_B, CASE_A]);
      expect(subscriptionService.deletePendingCaseSubscriptions).not.toHaveBeenCalled();
    });

    it("should create cases, clear their session and redis state and mark confirmation complete", async () => {
      // Arrange
      req = buildRequest({ action: "confirm" }, { pendingCaseSubscriptions: [CASE_A], caseSearchResults: [], other: "kept" });

      // Act
      await post();

      // Assert
      expect(subscriptionService.createCaseSubscription).toHaveBeenCalledWith("user123", "CASE_NUMBER", "A/1", "Case A", "A/1");
      expect(req.session.emailSubscriptions).toEqual({ other: "kept", confirmationComplete: true });
      expect(subscriptionService.deletePendingCaseSubscriptions).toHaveBeenCalledWith({ name: "redis" }, "user123");
      expect(res.redirect).toHaveBeenCalledWith("/subscription-confirmed");
    });
  });

  it.each([
    { name: "an unknown action", body: { action: "other" } },
    { name: "remove without a location id", body: { action: "remove" } }
  ])("should send no response for $name", async ({ body }) => {
    // Arrange
    req = buildRequest(body, { pendingSubscriptions: ["1"] });

    // Act
    await post();

    // Assert
    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.render).not.toHaveBeenCalled();
  });
});
