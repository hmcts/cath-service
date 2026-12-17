import { prisma } from "@hmcts/postgres-prisma";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as validation from "../validation/validation.js";
import * as queries from "./queries.js";
import {
  createCaseSubscription,
  createMultipleSubscriptions,
  createSubscription,
  deleteSubscriptionsByIds,
  deleteSubscriptionsByLocationId,
  findSubscribersByLocationId,
  getAllSubscriptionsByUserId,
  getCaseSubscriptionsByUserId,
  getCourtSubscriptionsByUserId,
  getSubscriptionDetailsForConfirmation,
  removeSubscription,
  replaceUserSubscriptions
} from "./service.js";
import * as listTypeQueries from "./subscription-list-type-queries.js";
import * as listTypeService from "./subscription-list-type-service.js";

vi.mock("./queries.js");
vi.mock("../validation/validation.js");
vi.mock("./subscription-list-type-queries.js");
vi.mock("./subscription-list-type-service.js");
vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: { $transaction: vi.fn() }
}));
vi.mock("@hmcts/location", () => ({
  getLocationById: vi.fn(),
  getLocationsByIds: vi.fn()
}));

import { getLocationsByIds } from "@hmcts/location";

describe("Subscription Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("createSubscription", () => {
    const userId = "user123";
    const locationId = "456";

    it("should create a new subscription successfully", async () => {
      vi.mocked(validation.validateLocationId).mockResolvedValue(true);
      vi.mocked(queries.findSubscriptionByUserAndLocation).mockResolvedValue(null);
      vi.mocked(queries.countSubscriptionsByUserId).mockResolvedValue(5);
      vi.mocked(queries.createSubscriptionRecord).mockResolvedValue({
        subscriptionId: "sub123",
        userId,
        searchType: "LOCATION_ID",
        searchValue: "456",
        dateAdded: new Date()
      });

      const result = await createSubscription(userId, locationId);

      expect(result).toBeDefined();
      expect(result.userId).toBe(userId);
      expect(result.searchValue).toBe("456");
      expect(validation.validateLocationId).toHaveBeenCalledWith(locationId);
      expect(queries.createSubscriptionRecord).toHaveBeenCalledWith(userId, 456);
    });

    it("should throw error if location is invalid", async () => {
      vi.mocked(validation.validateLocationId).mockResolvedValue(false);

      await expect(createSubscription(userId, locationId)).rejects.toThrow("Invalid location ID");
    });

    it("should throw error if already subscribed", async () => {
      vi.mocked(validation.validateLocationId).mockResolvedValue(true);
      vi.mocked(queries.findSubscriptionByUserAndLocation).mockResolvedValue({
        subscriptionId: "sub123",
        userId,
        searchType: "LOCATION_ID",
        searchValue: "456",
        dateAdded: new Date()
      });

      await expect(createSubscription(userId, locationId)).rejects.toThrow("You are already subscribed to this court");
    });

    it("should throw error if subscription limit reached", async () => {
      vi.mocked(validation.validateLocationId).mockResolvedValue(true);
      vi.mocked(queries.findSubscriptionByUserAndLocation).mockResolvedValue(null);
      vi.mocked(queries.countSubscriptionsByUserId).mockResolvedValue(50);

      await expect(createSubscription(userId, locationId)).rejects.toThrow("Maximum 50 subscriptions allowed");
    });
  });

  describe("removeSubscription", () => {
    const subscriptionId = "sub123";
    const userId = "user123";

    it("should remove subscription successfully", async () => {
      const subscription = {
        subscriptionId,
        userId,
        searchType: "LOCATION_ID",
        searchValue: "456",
        dateAdded: new Date()
      };

      vi.mocked(queries.findSubscriptionById).mockResolvedValue(subscription);
      vi.mocked(queries.deleteSubscriptionRecord).mockResolvedValue(1);
      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue([]);
      vi.mocked(listTypeService.pruneStaleListTypesForUser).mockResolvedValue(undefined);

      const result = await removeSubscription(subscriptionId, userId);

      expect(result).toBe(1);
      expect(queries.findSubscriptionById).toHaveBeenCalledWith(subscriptionId, userId);
      expect(queries.deleteSubscriptionRecord).toHaveBeenCalledWith(subscriptionId, userId);
    });

    it("should throw error if subscription not found during lookup", async () => {
      vi.mocked(queries.findSubscriptionById).mockResolvedValue(null);

      await expect(removeSubscription(subscriptionId, userId)).rejects.toThrow("Subscription not found");
      expect(queries.findSubscriptionById).toHaveBeenCalledWith(subscriptionId, userId);
      expect(queries.deleteSubscriptionRecord).not.toHaveBeenCalled();
    });

    it("should throw error if delete returns 0 count", async () => {
      const subscription = {
        subscriptionId,
        userId,
        searchType: "LOCATION_ID",
        searchValue: "456",
        dateAdded: new Date()
      };

      vi.mocked(queries.findSubscriptionById).mockResolvedValue(subscription);
      vi.mocked(queries.deleteSubscriptionRecord).mockResolvedValue(0);

      await expect(removeSubscription(subscriptionId, userId)).rejects.toThrow("Subscription not found");
      expect(queries.deleteSubscriptionRecord).toHaveBeenCalledWith(subscriptionId, userId);
    });

    it("should call prune with removed location ID and remaining location IDs", async () => {
      const subscription = { subscriptionId, userId, searchType: "LOCATION_ID", searchValue: "456", dateAdded: new Date() };
      const remainingSubscription = { subscriptionId: "sub2", userId, searchType: "LOCATION_ID", searchValue: "789", dateAdded: new Date() };

      vi.mocked(queries.findSubscriptionById).mockResolvedValue(subscription);
      vi.mocked(queries.deleteSubscriptionRecord).mockResolvedValue(1);
      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue([remainingSubscription]);
      vi.mocked(listTypeService.pruneStaleListTypesForUser).mockResolvedValue(undefined);

      await removeSubscription(subscriptionId, userId);

      expect(listTypeService.pruneStaleListTypesForUser).toHaveBeenCalledWith(userId, [456], [789]);
    });

    it("should call prune with empty remaining when last subscription is removed", async () => {
      const subscription = { subscriptionId, userId, searchType: "LOCATION_ID", searchValue: "456", dateAdded: new Date() };

      vi.mocked(queries.findSubscriptionById).mockResolvedValue(subscription);
      vi.mocked(queries.deleteSubscriptionRecord).mockResolvedValue(1);
      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue([]);
      vi.mocked(listTypeService.pruneStaleListTypesForUser).mockResolvedValue(undefined);

      await removeSubscription(subscriptionId, userId);

      expect(listTypeService.pruneStaleListTypesForUser).toHaveBeenCalledWith(userId, [456], []);
    });
  });

  describe("createMultipleSubscriptions", () => {
    it("should create multiple subscriptions successfully", async () => {
      const userId = "user123";
      const locationIds = ["456", "789"];

      vi.mocked(validation.validateLocationId).mockResolvedValue(true);
      vi.mocked(queries.findSubscriptionByUserAndLocation).mockResolvedValue(null);
      vi.mocked(queries.countSubscriptionsByUserId).mockResolvedValue(5);
      vi.mocked(queries.createSubscriptionRecord).mockResolvedValue({
        subscriptionId: "sub123",
        userId,
        searchType: "LOCATION_ID",
        searchValue: "456",
        dateAdded: new Date()
      });

      const result = await createMultipleSubscriptions(userId, locationIds);

      expect(result.succeeded).toBe(2);
      expect(result.failed).toBe(0);
      expect(result.errors).toHaveLength(0);
    });

    it("should handle partial failures", async () => {
      const userId = "user123";
      const locationIds = ["456", "789"];

      vi.mocked(validation.validateLocationId).mockResolvedValueOnce(true).mockResolvedValueOnce(false);

      vi.mocked(queries.findSubscriptionByUserAndLocation).mockResolvedValue(null);
      vi.mocked(queries.countSubscriptionsByUserId).mockResolvedValue(5);
      vi.mocked(queries.createSubscriptionRecord).mockResolvedValue({
        subscriptionId: "sub123",
        userId,
        searchType: "LOCATION_ID",
        searchValue: "456",
        dateAdded: new Date()
      });

      const result = await createMultipleSubscriptions(userId, locationIds);

      expect(result.succeeded).toBe(1);
      expect(result.failed).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toBe("Invalid location ID");
    });
  });

  describe("replaceUserSubscriptions", () => {
    const userId = "user123";

    it("should replace subscriptions by adding new and removing old", async () => {
      const existingSubscriptions = [
        { subscriptionId: "sub1", userId, searchType: "LOCATION_ID", searchValue: "456", dateAdded: new Date() },
        { subscriptionId: "sub2", userId, searchType: "LOCATION_ID", searchValue: "789", dateAdded: new Date() }
      ];
      const newLocationIds = ["789", "101"];

      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue(existingSubscriptions);
      vi.mocked(validation.validateLocationIds).mockResolvedValue([true]);
      vi.mocked(queries.deleteSubscriptionRecord).mockResolvedValue(1);
      vi.mocked(queries.createSubscriptionRecord).mockResolvedValue({
        subscriptionId: "sub3",
        userId,
        searchType: "LOCATION_ID",
        searchValue: "101",
        dateAdded: new Date()
      });

      const result = await replaceUserSubscriptions(userId, newLocationIds);

      expect(result.added).toBe(1);
      expect(result.removed).toBe(1);
      expect(queries.deleteSubscriptionRecord).toHaveBeenCalledWith("sub1", userId);
      expect(queries.createSubscriptionRecord).toHaveBeenCalledWith(userId, 101);
    });

    it("should only add subscriptions when no existing ones", async () => {
      const newLocationIds = ["456", "789"];

      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue([]);
      vi.mocked(validation.validateLocationIds).mockResolvedValue([true, true]);
      vi.mocked(queries.createSubscriptionRecord).mockResolvedValue({
        subscriptionId: "sub1",
        userId,
        searchType: "LOCATION_ID",
        searchValue: "456",
        dateAdded: new Date()
      });

      const result = await replaceUserSubscriptions(userId, newLocationIds);

      expect(result.added).toBe(2);
      expect(result.removed).toBe(0);
      expect(queries.deleteSubscriptionRecord).not.toHaveBeenCalled();
    });

    it("should only remove subscriptions when new list is empty", async () => {
      const existingSubscriptions = [
        { subscriptionId: "sub1", userId, searchType: "LOCATION_ID", searchValue: "456", dateAdded: new Date() },
        { subscriptionId: "sub2", userId, searchType: "LOCATION_ID", searchValue: "789", dateAdded: new Date() }
      ];

      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue(existingSubscriptions);
      vi.mocked(queries.deleteSubscriptionRecord).mockResolvedValue(1);

      const result = await replaceUserSubscriptions(userId, []);

      expect(result.added).toBe(0);
      expect(result.removed).toBe(2);
      expect(queries.deleteSubscriptionRecord).toHaveBeenCalledTimes(2);
      expect(queries.deleteSubscriptionRecord).toHaveBeenCalledWith("sub1", userId);
      expect(queries.deleteSubscriptionRecord).toHaveBeenCalledWith("sub2", userId);
      expect(queries.createSubscriptionRecord).not.toHaveBeenCalled();
    });

    it("should throw error when exceeding max subscriptions", async () => {
      const existingSubscriptions = Array.from({ length: 48 }, (_, i) => ({
        subscriptionId: `sub${i}`,
        userId,
        searchType: "LOCATION_ID",
        searchValue: `${i}`,
        dateAdded: new Date()
      }));
      // Keep all existing 48 and try to add 3 new ones = 51 total
      const newLocationIds = [...Array.from({ length: 48 }, (_, i) => `${i}`), "456", "789", "101"];

      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue(existingSubscriptions);

      await expect(replaceUserSubscriptions(userId, newLocationIds)).rejects.toThrow("Maximum 50 subscriptions allowed");
    });

    it("should throw error for invalid location ID", async () => {
      const newLocationIds = ["456", "789"];

      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue([]);
      vi.mocked(validation.validateLocationIds).mockResolvedValue([true, false]);

      await expect(replaceUserSubscriptions(userId, newLocationIds)).rejects.toThrow("Invalid location ID");
    });

    it("should keep same subscriptions when lists match", async () => {
      const existingSubscriptions = [
        { subscriptionId: "sub1", userId, searchType: "LOCATION_ID", searchValue: "456", dateAdded: new Date() },
        { subscriptionId: "sub2", userId, searchType: "LOCATION_ID", searchValue: "789", dateAdded: new Date() }
      ];
      const newLocationIds = ["456", "789"];

      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue(existingSubscriptions);

      const result = await replaceUserSubscriptions(userId, newLocationIds);

      expect(result.added).toBe(0);
      expect(result.removed).toBe(0);
      expect(queries.deleteSubscriptionRecord).not.toHaveBeenCalled();
      expect(queries.createSubscriptionRecord).not.toHaveBeenCalled();
    });
  });

  describe("getAllSubscriptionsByUserId", () => {
    const mockUserId = "user-123";
    const mockSubscriptions = [
      {
        subscriptionId: "sub-1",
        userId: mockUserId,
        searchType: "LOCATION_ID",
        searchValue: "1",
        dateAdded: new Date("2024-01-01")
      },
      {
        subscriptionId: "sub-2",
        userId: mockUserId,
        searchType: "LOCATION_ID",
        searchValue: "2",
        dateAdded: new Date("2024-01-02")
      }
    ];

    it("should return all subscriptions with location details in English", async () => {
      vi.mocked(queries.findSubscriptionsWithLocationByUserId).mockResolvedValue(mockSubscriptions);
      vi.mocked(getLocationsByIds).mockResolvedValue([
        {
          locationId: 1,
          name: "Birmingham Crown Court",
          welshName: "Welsh Birmingham Crown Court",
          regions: [],
          subJurisdictions: []
        },
        {
          locationId: 2,
          name: "Manchester Crown Court",
          welshName: null,
          regions: [],
          subJurisdictions: []
        }
      ]);

      const result = await getAllSubscriptionsByUserId(mockUserId, "en");

      expect(result).toEqual([
        {
          subscriptionId: "sub-1",
          type: "court",
          courtOrTribunalName: "Birmingham Crown Court",
          locationId: 1,
          dateAdded: new Date("2024-01-01")
        },
        {
          subscriptionId: "sub-2",
          type: "court",
          courtOrTribunalName: "Manchester Crown Court",
          locationId: 2,
          dateAdded: new Date("2024-01-02")
        }
      ]);

      expect(queries.findSubscriptionsWithLocationByUserId).toHaveBeenCalledWith(mockUserId);
      expect(getLocationsByIds).toHaveBeenCalledWith([1, 2]);
    });

    it("should return subscriptions with Welsh names when locale is cy", async () => {
      vi.mocked(queries.findSubscriptionsWithLocationByUserId).mockResolvedValue(mockSubscriptions);
      vi.mocked(getLocationsByIds).mockResolvedValue([
        {
          locationId: 1,
          name: "Birmingham Crown Court",
          welshName: "Welsh Birmingham Crown Court",
          regions: [],
          subJurisdictions: []
        },
        {
          locationId: 2,
          name: "Manchester Crown Court",
          welshName: null,
          regions: [],
          subJurisdictions: []
        }
      ]);

      const result = await getAllSubscriptionsByUserId(mockUserId, "cy");

      expect(result[0].courtOrTribunalName).toBe("Welsh Birmingham Crown Court");
      expect(result[1].courtOrTribunalName).toBe("Manchester Crown Court");
    });

    it("should return empty array when user has no subscriptions", async () => {
      vi.mocked(queries.findSubscriptionsWithLocationByUserId).mockResolvedValue([]);

      const result = await getAllSubscriptionsByUserId(mockUserId);

      expect(result).toEqual([]);
    });
  });

  describe("getCaseSubscriptionsByUserId", () => {
    it("should return mapped case subscriptions for a user", async () => {
      const dateAdded = new Date();
      const mockSubscriptions = [
        {
          subscriptionId: "sub1",
          userId: "user-123",
          searchType: "CASE_NAME",
          searchValue: "Smith v Jones",
          caseName: "Smith v Jones",
          caseNumber: "AB-123",
          dateAdded
        }
      ];

      vi.spyOn(queries, "findCaseSubscriptionsByUserId").mockResolvedValue(mockSubscriptions as any);

      const result = await getCaseSubscriptionsByUserId("user-123");

      expect(result).toEqual([
        {
          subscriptionId: "sub1",
          caseName: "Smith v Jones",
          caseNumber: "AB-123",
          dateAdded
        }
      ]);
    });

    it("should return empty array when no case subscriptions exist", async () => {
      vi.spyOn(queries, "findCaseSubscriptionsByUserId").mockResolvedValue([]);

      const result = await getCaseSubscriptionsByUserId("user-123");

      expect(result).toEqual([]);
    });
  });

  describe("createCaseSubscription", () => {
    it("should call createCaseSubscriptionRecord with correct arguments", async () => {
      vi.spyOn(queries, "createCaseSubscriptionRecord").mockResolvedValue({} as any);

      await createCaseSubscription("user-123", "CASE_NAME", "Smith v Jones", "Smith v Jones", "AB-123");

      expect(queries.createCaseSubscriptionRecord).toHaveBeenCalledWith("user-123", "CASE_NAME", "Smith v Jones", "Smith v Jones", "AB-123");
    });

    it("should pass null caseNumber when provided", async () => {
      vi.spyOn(queries, "createCaseSubscriptionRecord").mockResolvedValue({} as any);

      await createCaseSubscription("user-123", "CASE_NUMBER", "CD-456", "R v Doe", null);

      expect(queries.createCaseSubscriptionRecord).toHaveBeenCalledWith("user-123", "CASE_NUMBER", "CD-456", "R v Doe", null);
    });
  });

  describe("getCourtSubscriptionsByUserId", () => {
    const mockUserId = "user-123";
    const mockSubscriptions = [
      {
        subscriptionId: "sub-1",
        userId: mockUserId,
        searchType: "LOCATION_ID",
        searchValue: "1",
        dateAdded: new Date("2024-01-01")
      },
      {
        subscriptionId: "sub-2",
        userId: mockUserId,
        searchType: "LOCATION_ID",
        searchValue: "2",
        dateAdded: new Date("2024-01-02")
      }
    ];

    it("should return court subscriptions with location details", async () => {
      vi.mocked(queries.findSubscriptionsWithLocationByUserId).mockResolvedValue(mockSubscriptions);
      vi.mocked(getLocationsByIds).mockResolvedValue([
        {
          locationId: 1,
          name: "Birmingham Crown Court",
          welshName: "Welsh Birmingham Crown Court",
          regions: [],
          subJurisdictions: []
        },
        {
          locationId: 2,
          name: "Manchester Crown Court",
          welshName: null,
          regions: [],
          subJurisdictions: []
        }
      ]);

      const result = await getCourtSubscriptionsByUserId(mockUserId, "en");

      expect(result).toEqual([
        {
          subscriptionId: "sub-1",
          type: "court",
          courtOrTribunalName: "Birmingham Crown Court",
          locationId: 1,
          dateAdded: new Date("2024-01-01")
        },
        {
          subscriptionId: "sub-2",
          type: "court",
          courtOrTribunalName: "Manchester Crown Court",
          locationId: 2,
          dateAdded: new Date("2024-01-02")
        }
      ]);
    });

    it("should use Welsh names when locale is cy", async () => {
      vi.mocked(queries.findSubscriptionsWithLocationByUserId).mockResolvedValue(mockSubscriptions);
      vi.mocked(getLocationsByIds).mockResolvedValue([
        {
          locationId: 1,
          name: "Birmingham Crown Court",
          welshName: "Welsh Birmingham Crown Court",
          regions: [],
          subJurisdictions: []
        },
        {
          locationId: 2,
          name: "Manchester Crown Court",
          welshName: null,
          regions: [],
          subJurisdictions: []
        }
      ]);

      const result = await getCourtSubscriptionsByUserId(mockUserId, "cy");

      expect(result[0].courtOrTribunalName).toBe("Welsh Birmingham Crown Court");
    });
  });

  describe("getSubscriptionDetailsForConfirmation", () => {
    const mockCourtSubscriptions = [
      {
        subscriptionId: "sub-1",
        userId: "user-123",
        searchType: "LOCATION_ID",
        searchValue: "1",
        caseName: null,
        caseNumber: null,
        dateAdded: new Date("2024-01-01")
      },
      {
        subscriptionId: "sub-2",
        userId: "user-123",
        searchType: "LOCATION_ID",
        searchValue: "2",
        caseName: null,
        caseNumber: null,
        dateAdded: new Date("2024-01-02")
      }
    ];

    it("should return subscription details with location information", async () => {
      vi.mocked(queries.findSubscriptionsWithLocationByIds).mockResolvedValue(mockCourtSubscriptions);
      vi.mocked(getLocationsByIds).mockResolvedValue([
        {
          locationId: 1,
          name: "Birmingham Crown Court",
          welshName: "Welsh Birmingham Crown Court",
          regions: [],
          subJurisdictions: []
        },
        {
          locationId: 2,
          name: "Manchester Crown Court",
          welshName: null,
          regions: [],
          subJurisdictions: []
        }
      ]);

      const result = await getSubscriptionDetailsForConfirmation(["sub-1", "sub-2"], "user-123", "en");

      expect(result).toEqual([
        {
          subscriptionId: "sub-1",
          type: "court",
          courtOrTribunalName: "Birmingham Crown Court",
          locationId: 1,
          dateAdded: new Date("2024-01-01")
        },
        {
          subscriptionId: "sub-2",
          type: "court",
          courtOrTribunalName: "Manchester Crown Court",
          locationId: 2,
          dateAdded: new Date("2024-01-02")
        }
      ]);
    });

    it("should return empty array when no subscription IDs provided", async () => {
      const result = await getSubscriptionDetailsForConfirmation([], "user-123");

      expect(result).toEqual([]);
      expect(queries.findSubscriptionsByIds).not.toHaveBeenCalled();
    });

    it("should use Welsh names when locale is cy", async () => {
      vi.mocked(queries.findSubscriptionsWithLocationByIds).mockResolvedValue([mockCourtSubscriptions[0]]);
      vi.mocked(getLocationsByIds).mockResolvedValue([
        {
          locationId: 1,
          name: "Birmingham Crown Court",
          welshName: "Welsh Birmingham Crown Court",
          regions: [],
          subJurisdictions: []
        }
      ]);

      const result = await getSubscriptionDetailsForConfirmation(["sub-1"], "user-123", "cy");

      expect((result[0] as any).courtOrTribunalName).toBe("Welsh Birmingham Crown Court");
    });
  });

  describe("deleteSubscriptionsByIds", () => {
    const mockUserId = "user-123";

    it("should delete subscriptions when user owns them", async () => {
      vi.mocked(queries.findSubscriptionsByIds).mockResolvedValue([
        { subscriptionId: "sub-1", userId: mockUserId, searchType: "LOCATION_ID", searchValue: "100", dateAdded: new Date() },
        { subscriptionId: "sub-2", userId: mockUserId, searchType: "LOCATION_ID", searchValue: "200", dateAdded: new Date() }
      ] as any);
      vi.mocked(queries.deleteSubscriptionsByIds).mockResolvedValue(2);
      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue([]);
      vi.mocked(listTypeService.pruneStaleListTypesForUser).mockResolvedValue(undefined);

      const result = await deleteSubscriptionsByIds(["sub-1", "sub-2"], mockUserId);

      expect(result).toBe(2);
      expect(queries.deleteSubscriptionsByIds).toHaveBeenCalledWith(["sub-1", "sub-2"], mockUserId);
    });

    it("should throw error when no subscriptions provided", async () => {
      await expect(deleteSubscriptionsByIds([], mockUserId)).rejects.toThrow("No subscriptions provided for deletion");
    });

    it("should throw error when count does not match (some subscriptions do not exist or user does not own them)", async () => {
      vi.mocked(queries.findSubscriptionsByIds).mockResolvedValue([]);
      vi.mocked(queries.deleteSubscriptionsByIds).mockResolvedValue(1);

      await expect(deleteSubscriptionsByIds(["sub-1", "sub-2"], mockUserId)).rejects.toThrow("Unauthorized: User does not own all selected subscriptions");
    });

    it("should handle database error", async () => {
      vi.mocked(queries.findSubscriptionsByIds).mockResolvedValue([
        { subscriptionId: "sub-1", userId: mockUserId, searchType: "LOCATION_ID", searchValue: "100", dateAdded: new Date() }
      ] as any);
      vi.mocked(queries.deleteSubscriptionsByIds).mockRejectedValue(new Error("Database connection failed"));

      await expect(deleteSubscriptionsByIds(["sub-1"], mockUserId)).rejects.toThrow("Database connection failed");
    });

    it("should throw error when no subscriptions match deletion criteria", async () => {
      vi.mocked(queries.findSubscriptionsByIds).mockResolvedValue([]);
      vi.mocked(queries.deleteSubscriptionsByIds).mockResolvedValue(0);

      await expect(deleteSubscriptionsByIds(["sub-1"], mockUserId)).rejects.toThrow("Unauthorized: User does not own all selected subscriptions");
    });

    it("should call prune with removed and remaining location IDs", async () => {
      vi.mocked(queries.findSubscriptionsByIds).mockResolvedValue([
        { subscriptionId: "sub-1", userId: mockUserId, searchType: "LOCATION_ID", searchValue: "100", dateAdded: new Date() },
        { subscriptionId: "sub-2", userId: mockUserId, searchType: "LOCATION_ID", searchValue: "200", dateAdded: new Date() }
      ] as any);
      vi.mocked(queries.deleteSubscriptionsByIds).mockResolvedValue(2);
      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue([
        { subscriptionId: "sub-3", userId: mockUserId, searchType: "LOCATION_ID", searchValue: "300", dateAdded: new Date() }
      ]);
      vi.mocked(listTypeService.pruneStaleListTypesForUser).mockResolvedValue(undefined);

      await deleteSubscriptionsByIds(["sub-1", "sub-2"], mockUserId);

      expect(listTypeService.pruneStaleListTypesForUser).toHaveBeenCalledWith(mockUserId, [100, 200], [300]);
    });

    it("should call prune with empty remaining when all subscriptions are deleted", async () => {
      vi.mocked(queries.findSubscriptionsByIds).mockResolvedValue([
        { subscriptionId: "sub-1", userId: mockUserId, searchType: "LOCATION_ID", searchValue: "100", dateAdded: new Date() }
      ] as any);
      vi.mocked(queries.deleteSubscriptionsByIds).mockResolvedValue(1);
      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue([]);
      vi.mocked(listTypeService.pruneStaleListTypesForUser).mockResolvedValue(undefined);

      await deleteSubscriptionsByIds(["sub-1"], mockUserId);

      expect(listTypeService.pruneStaleListTypesForUser).toHaveBeenCalledWith(mockUserId, [100], []);
    });

    it("should delete mixed case and court subscriptions when user owns them all", async () => {
      vi.mocked(queries.findSubscriptionsByIds).mockResolvedValue([
        { subscriptionId: "sub-1", userId: mockUserId, searchType: "LOCATION_ID", searchValue: "100", dateAdded: new Date() },
        { subscriptionId: "sub-2", userId: mockUserId, searchType: "CASE_NAME", searchValue: "Smith v Jones", dateAdded: new Date() }
      ] as any);
      vi.mocked(queries.deleteSubscriptionsByIds).mockResolvedValue(2);
      vi.mocked(queries.findSubscriptionsByUserId).mockResolvedValue([]);
      vi.mocked(listTypeService.pruneStaleListTypesForUser).mockResolvedValue(undefined);

      const result = await deleteSubscriptionsByIds(["sub-1", "sub-2"], mockUserId);

      expect(result).toBe(2);
      expect(listTypeService.pruneStaleListTypesForUser).toHaveBeenCalledWith(mockUserId, [100], []);
    });
  });

  describe("deleteSubscriptionsByLocationId", () => {
    const tx = { transaction: "client" };

    beforeEach(() => {
      vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => callback(tx));
    });

    it("should delete all subscriptions for a location regardless of owner", async () => {
      // Arrange
      vi.mocked(queries.findSubscriptionsByLocationId).mockResolvedValue([
        { subscriptionId: "sub-1", userId: "user-1" },
        { subscriptionId: "sub-2", userId: "user-2" }
      ] as any);
      vi.mocked(queries.deleteSubscriptionsByLocationIdRecord).mockResolvedValue(2);

      // Act
      const result = await deleteSubscriptionsByLocationId(123);

      // Assert
      expect(queries.deleteSubscriptionsByLocationIdRecord).toHaveBeenCalledWith(123, tx);
      expect(result).toBe(2);
    });

    it("should find, delete and prune orphaned list types for the unique users in one transaction", async () => {
      // Arrange
      vi.mocked(queries.findSubscriptionsByLocationId).mockResolvedValue([
        { subscriptionId: "sub-1", userId: "user-1" },
        { subscriptionId: "sub-2", userId: "user-2" },
        { subscriptionId: "sub-3", userId: "user-1" }
      ] as any);
      vi.mocked(queries.deleteSubscriptionsByLocationIdRecord).mockResolvedValue(3);
      vi.mocked(listTypeQueries.deleteOrphanedSubscriptionListTypes).mockResolvedValue(1);

      // Act
      const result = await deleteSubscriptionsByLocationId(123);

      // Assert
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(queries.findSubscriptionsByLocationId).toHaveBeenCalledWith(123, tx);
      expect(queries.deleteSubscriptionsByLocationIdRecord).toHaveBeenCalledWith(123, tx);
      expect(listTypeQueries.deleteOrphanedSubscriptionListTypes).toHaveBeenCalledWith(["user-1", "user-2"], tx);
      expect(vi.mocked(queries.deleteSubscriptionsByLocationIdRecord).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(listTypeQueries.deleteOrphanedSubscriptionListTypes).mock.invocationCallOrder[0]
      );
      expect(result).toBe(3);
    });

    it("should reject, so the transaction rolls back the deletes, when the orphan prune fails", async () => {
      // Arrange
      vi.mocked(queries.findSubscriptionsByLocationId).mockResolvedValue([{ subscriptionId: "sub-1", userId: "user-1" }] as any);
      vi.mocked(queries.deleteSubscriptionsByLocationIdRecord).mockResolvedValue(1);
      vi.mocked(listTypeQueries.deleteOrphanedSubscriptionListTypes).mockRejectedValue(new Error("prune failed"));

      // Act
      const result = deleteSubscriptionsByLocationId(123);

      // Assert
      await expect(result).rejects.toThrow("prune failed");
    });

    it("should be a no-op when the location has no subscriptions", async () => {
      // Arrange
      vi.mocked(queries.findSubscriptionsByLocationId).mockResolvedValue([] as any);

      // Act
      const result = await deleteSubscriptionsByLocationId(123);

      // Assert
      expect(queries.deleteSubscriptionsByLocationIdRecord).not.toHaveBeenCalled();
      expect(listTypeQueries.deleteOrphanedSubscriptionListTypes).not.toHaveBeenCalled();
      expect(result).toBe(0);
    });
  });

  describe("findSubscribersByLocationId", () => {
    it("should return subscriber user details for a location", async () => {
      const mockSubscribers = [{ userId: "user1", user: { email: "user1@example.com", firstName: "Jane", surname: "Doe" } }];
      vi.mocked(queries.findSubscribersByLocationIdRecord).mockResolvedValue(mockSubscribers as any);

      const result = await findSubscribersByLocationId(123);

      expect(queries.findSubscribersByLocationIdRecord).toHaveBeenCalledWith(123);
      expect(result).toEqual(mockSubscribers);
    });

    it("should return an empty array when the location has no subscribers", async () => {
      vi.mocked(queries.findSubscribersByLocationIdRecord).mockResolvedValue([] as any);

      const result = await findSubscribersByLocationId(123);

      expect(result).toEqual([]);
    });
  });
});
