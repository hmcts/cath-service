import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findExistingUsers, findListTypePreferences, findSubscriptionKeys, writeMigratedUser } from "./target-queries.js";

const tx = {
  user: { create: vi.fn(), update: vi.fn() },
  subscription: { createMany: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn(), count: vi.fn() },
  subscriptionListType: { upsert: vi.fn(), deleteMany: vi.fn() }
};

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    user: { findMany: vi.fn(), findUnique: vi.fn() },
    subscription: { findMany: vi.fn() },
    subscriptionListType: { findMany: vi.fn() }
  }
}));

const USER = {
  userId: "7f1d6c1e-0000-4000-8000-000000000001",
  email: "person@example.com",
  firstName: "Pat",
  surname: "Person",
  userProvenance: "PI_AAD",
  userProvenanceId: "b2c-1",
  role: "VERIFIED",
  lastSignedInDate: null,
  createdDate: new Date("2024-03-01T08:30:00Z"),
  lastVerifiedDate: new Date("2025-11-20T10:00:00Z")
};
const SUBSCRIPTION = { searchType: "LOCATION_ID", searchValue: "1", caseName: null, caseNumber: null };

function plan(overrides = {}) {
  return { user: USER, subscriptions: [SUBSCRIPTION], ogSubscriptionKeys: ["LOCATION_ID|1"], listTypeIds: [11], listLanguage: ["ENGLISH"], ...overrides };
}

describe("target-queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) => (callback as (client: typeof tx) => unknown)(tx));
    tx.user.create.mockResolvedValue({ userId: USER.userId });
    tx.subscription.createMany.mockResolvedValue({ count: 1 });
    tx.subscription.findMany.mockResolvedValue([]);
    tx.subscription.deleteMany.mockImplementation(async ({ where }) => ({ count: where.subscriptionId.in.length }));
    tx.subscription.count.mockResolvedValue(1);
  });

  describe("findExistingUsers", () => {
    it("should find users by provenance ID with their details, and every user ID already taken", async () => {
      // Arrange
      vi.mocked(prisma.user.findMany).mockResolvedValue([
        { userId: "ai-1", userProvenanceId: "b2c-1", email: "one@example.com", firstName: "One", surname: null, role: "VERIFIED" },
        { userId: "pip-2", userProvenanceId: "someone-else", email: "two@example.com", firstName: null, surname: null, role: "VERIFIED" }
      ] as never);

      // Act
      const existing = await findExistingUsers(["b2c-1", "b2c-2"], ["pip-1", "pip-2"]);

      // Assert
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { OR: [{ userProvenanceId: { in: ["b2c-1", "b2c-2"] } }, { userId: { in: ["pip-1", "pip-2"] } }] },
        select: { userId: true, userProvenanceId: true, email: true, firstName: true, surname: true, role: true }
      });
      expect(existing.userIdByProvenanceId).toEqual(new Map([["b2c-1", "ai-1"]]));
      expect(existing.takenUserIds).toEqual(new Set(["ai-1", "pip-2"]));
      expect(existing.detailsByUserId).toEqual(new Map([["ai-1", { email: "one@example.com", firstName: "One", surname: null, role: "VERIFIED" }]]));
    });

    it("should not query when there is nothing to look up", async () => {
      // Act
      const existing = await findExistingUsers([], []);

      // Assert
      expect(prisma.user.findMany).not.toHaveBeenCalled();
      expect(existing.userIdByProvenanceId.size).toBe(0);
    });
  });

  describe("findListTypePreferences", () => {
    it("should key each user's list types and languages by user ID", async () => {
      // Arrange
      vi.mocked(prisma.subscriptionListType.findMany).mockResolvedValue([{ userId: "ai-1", listTypeIds: [11, 12], listLanguage: ["ENGLISH"] }] as never);

      // Act
      const preferences = await findListTypePreferences(["ai-1", "ai-2"]);

      // Assert
      expect(prisma.subscriptionListType.findMany).toHaveBeenCalledWith({
        where: { userId: { in: ["ai-1", "ai-2"] } },
        select: { userId: true, listTypeIds: true, listLanguage: true }
      });
      expect(preferences).toEqual(new Map([["ai-1", { listTypeIds: [11, 12], listLanguage: ["ENGLISH"] }]]));
    });

    it("should not query for no users", async () => {
      // Act
      const preferences = await findListTypePreferences([]);

      // Assert
      expect(preferences.size).toBe(0);
      expect(prisma.subscriptionListType.findMany).not.toHaveBeenCalled();
    });
  });

  describe("findSubscriptionKeys", () => {
    it("should group existing subscription keys by user", async () => {
      // Arrange
      vi.mocked(prisma.subscription.findMany).mockResolvedValue([
        { userId: "ai-1", searchType: "LOCATION_ID", searchValue: "1" },
        { userId: "ai-1", searchType: "CASE_NUMBER", searchValue: "T1" }
      ] as never);

      // Act
      const keys = await findSubscriptionKeys(["ai-1"]);

      // Assert
      expect(keys.get("ai-1")).toEqual(new Set(["LOCATION_ID|1", "CASE_NUMBER|T1"]));
    });

    it("should not query for no users", async () => {
      expect((await findSubscriptionKeys([])).size).toBe(0);
      expect(prisma.subscription.findMany).not.toHaveBeenCalled();
    });
  });

  describe("writeMigratedUser", () => {
    it("should create the user first, then their subscriptions without duplicates, then their list types", async () => {
      // Act
      const outcome = await writeMigratedUser(plan());

      // Assert
      expect(outcome).toEqual({
        kind: "written",
        userId: USER.userId,
        isUserCreated: true,
        subscriptionsCreated: 1,
        subscriptionsRemoved: 0,
        listTypes: { listTypeIds: [11], listLanguage: ["ENGLISH"] }
      });
      expect(tx.user.create).toHaveBeenCalledWith({ data: USER, select: { userId: true } });
      expect(tx.user.update).not.toHaveBeenCalled();
      expect(tx.subscription.findMany).not.toHaveBeenCalled();
      expect(tx.subscription.createMany).toHaveBeenCalledWith({ data: [{ ...SUBSCRIPTION, userId: USER.userId }], skipDuplicates: true });
      expect(tx.subscriptionListType.upsert).toHaveBeenCalledWith({
        where: { userId: USER.userId },
        create: { userId: USER.userId, listTypeIds: [11], listLanguage: ["ENGLISH"] },
        update: { listTypeIds: [11], listLanguage: ["ENGLISH"] }
      });
      expect(tx.user.create.mock.invocationCallOrder[0]).toBeLessThan(tx.subscription.createMany.mock.invocationCallOrder[0]);
    });

    it("should update an existing user's names and role but not email, and replace their list types with OG CaTH's", async () => {
      // Act
      const outcome = await writeMigratedUser(plan({ existingUserId: "ai-1" }));

      // Assert
      expect(outcome).toEqual({
        kind: "written",
        userId: "ai-1",
        isUserCreated: false,
        subscriptionsCreated: 1,
        subscriptionsRemoved: 0,
        listTypes: { listTypeIds: [11], listLanguage: ["ENGLISH"] }
      });
      expect(tx.user.create).not.toHaveBeenCalled();
      expect(tx.user.update).toHaveBeenCalledWith({
        where: { userId: "ai-1" },
        data: { firstName: USER.firstName, surname: USER.surname, role: USER.role }
      });
      expect(tx.subscriptionListType.upsert).toHaveBeenCalledWith({
        where: { userId: "ai-1" },
        create: { userId: "ai-1", listTypeIds: [11], listLanguage: ["ENGLISH"] },
        update: { listTypeIds: [11], listLanguage: ["ENGLISH"] }
      });
    });

    it("should remove an existing user's migrated subscriptions that OG CaTH no longer has, keeping other search types", async () => {
      // Arrange
      tx.subscription.findMany.mockResolvedValue([
        { subscriptionId: "keep", searchType: "LOCATION_ID", searchValue: "1" },
        { subscriptionId: "gone-location", searchType: "LOCATION_ID", searchValue: "2" },
        { subscriptionId: "gone-case", searchType: "CASE_NUMBER", searchValue: "T9" }
      ]);

      // Act
      const outcome = await writeMigratedUser(plan({ existingUserId: "ai-1" }));

      // Assert
      expect(tx.subscription.findMany).toHaveBeenCalledWith({
        where: { userId: "ai-1", searchType: { in: ["LOCATION_ID", "CASE_NUMBER", "CASE_NAME"] } },
        select: { subscriptionId: true, searchType: true, searchValue: true }
      });
      expect(tx.subscription.deleteMany).toHaveBeenCalledWith({ where: { subscriptionId: { in: ["gone-location", "gone-case"] } } });
      expect(outcome).toEqual(expect.objectContaining({ subscriptionsRemoved: 2 }));
    });

    it("should remove every migrated subscription and the list type preferences when OG CaTH has none left", async () => {
      // Arrange
      tx.subscription.findMany.mockResolvedValue([{ subscriptionId: "gone", searchType: "CASE_NAME", searchValue: "Smith" }]);

      // Act
      const outcome = await writeMigratedUser(plan({ existingUserId: "ai-1", subscriptions: [], ogSubscriptionKeys: [], listTypeIds: [], listLanguage: [] }));

      // Assert
      expect(tx.subscription.deleteMany).toHaveBeenCalledWith({ where: { subscriptionId: { in: ["gone"] } } });
      expect(tx.subscriptionListType.deleteMany).toHaveBeenCalledWith({ where: { userId: "ai-1" } });
      expect(tx.subscriptionListType.upsert).not.toHaveBeenCalled();
      expect(outcome).toEqual(expect.objectContaining({ subscriptionsCreated: 0, subscriptionsRemoved: 1 }));
    });

    it("should not delete anything when an existing user's subscriptions all still exist in OG CaTH", async () => {
      // Arrange
      tx.subscription.findMany.mockResolvedValue([{ subscriptionId: "keep", searchType: "LOCATION_ID", searchValue: "1" }]);

      // Act
      await writeMigratedUser(plan({ existingUserId: "ai-1" }));

      // Assert
      expect(tx.subscription.deleteMany).not.toHaveBeenCalled();
    });

    it("should write no subscriptions or list types when there are none", async () => {
      // Act
      const outcome = await writeMigratedUser(plan({ subscriptions: [], listTypeIds: [], listLanguage: [] }));

      // Assert
      expect(outcome).toEqual(expect.objectContaining({ subscriptionsCreated: 0 }));
      expect(tx.subscription.createMany).not.toHaveBeenCalled();
      expect(tx.subscriptionListType.upsert).not.toHaveBeenCalled();
      expect(tx.subscriptionListType.deleteMany).not.toHaveBeenCalled();
    });

    it("should count the user's court subscriptions after the subscription writes before upserting a new user's list types", async () => {
      // Act
      await writeMigratedUser(plan());

      // Assert
      expect(tx.subscription.count).toHaveBeenCalledWith({ where: { userId: USER.userId, searchType: "LOCATION_ID" } });
      expect(tx.subscription.createMany.mock.invocationCallOrder[0]).toBeLessThan(tx.subscription.count.mock.invocationCallOrder[0]);
      expect(tx.subscriptionListType.upsert).toHaveBeenCalled();
    });

    it("should not write list types for a new user who has only case subscriptions", async () => {
      // Arrange
      tx.subscription.count.mockResolvedValue(0);
      const caseSubscription = { searchType: "CASE_NUMBER", searchValue: "T1", caseName: null, caseNumber: "T1" };

      // Act
      const outcome = await writeMigratedUser(plan({ subscriptions: [caseSubscription], ogSubscriptionKeys: ["CASE_NUMBER|T1"] }));

      // Assert
      expect(outcome).toEqual(expect.objectContaining({ kind: "written", isUserCreated: true, listTypes: { listTypeIds: [], listLanguage: [] } }));
      expect(tx.subscriptionListType.upsert).not.toHaveBeenCalled();
      expect(tx.subscriptionListType.deleteMany).not.toHaveBeenCalled();
    });

    it("should delete an existing user's list types when the re-run removed their last court", async () => {
      // Arrange
      tx.subscription.findMany.mockResolvedValue([{ subscriptionId: "gone-location", searchType: "LOCATION_ID", searchValue: "2" }]);
      tx.subscription.count.mockResolvedValue(0);

      // Act
      const outcome = await writeMigratedUser(plan({ existingUserId: "ai-1", subscriptions: [], ogSubscriptionKeys: [] }));

      // Assert
      expect(tx.subscription.count).toHaveBeenCalledWith({ where: { userId: "ai-1", searchType: "LOCATION_ID" } });
      expect(tx.subscriptionListType.upsert).not.toHaveBeenCalled();
      expect(tx.subscriptionListType.deleteMany).toHaveBeenCalledWith({ where: { userId: "ai-1" } });
      expect(outcome).toEqual(expect.objectContaining({ subscriptionsRemoved: 1, listTypes: { listTypeIds: [], listLanguage: [] } }));
    });

    it("should not count court subscriptions when OG CaTH has no list type preferences", async () => {
      // Act
      const outcome = await writeMigratedUser(plan({ existingUserId: "ai-1", listTypeIds: [], listLanguage: [] }));

      // Assert
      expect(outcome).toEqual(expect.objectContaining({ listTypes: { listTypeIds: [], listLanguage: [] } }));
      expect(tx.subscription.count).not.toHaveBeenCalled();
      expect(tx.subscriptionListType.upsert).not.toHaveBeenCalled();
      expect(tx.subscriptionListType.deleteMany).toHaveBeenCalledWith({ where: { userId: "ai-1" } });
    });

    it("should retry once as an existing user when the user signed in during the run (P2002)", async () => {
      // Arrange
      tx.user.create.mockRejectedValueOnce(Object.assign(new Error("unique"), { code: "P2002" }));
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ userId: "ai-9" } as never);

      // Act
      const outcome = await writeMigratedUser(plan());

      // Assert
      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { userProvenanceId: "b2c-1" }, select: { userId: true } });
      expect(outcome).toEqual({
        kind: "written",
        userId: "ai-9",
        isUserCreated: false,
        subscriptionsCreated: 1,
        subscriptionsRemoved: 0,
        listTypes: { listTypeIds: [11], listLanguage: ["ENGLISH"] }
      });
      expect(tx.subscription.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ userId: "ai-9" }) }));
    });

    it("should report a user ID conflict when the P2002 was not on the provenance ID", async () => {
      // Arrange
      tx.user.create.mockRejectedValueOnce(Object.assign(new Error("unique"), { code: "P2002" }));
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      // Act & Assert
      expect(await writeMigratedUser(plan())).toEqual({ kind: "user-id-conflict" });
    });

    it("should rethrow other errors", async () => {
      // Arrange
      tx.user.create.mockRejectedValueOnce(new Error("db down"));

      // Act & Assert
      await expect(writeMigratedUser(plan())).rejects.toThrow("db down");
    });
  });
});
