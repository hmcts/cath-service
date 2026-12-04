import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findExistingUsers, findSubscriptionKeys, writeMigratedUser } from "./target-queries.js";

const tx = {
  user: { create: vi.fn() },
  subscription: { createMany: vi.fn() },
  subscriptionListType: { findUnique: vi.fn(), upsert: vi.fn() }
};

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    user: { findMany: vi.fn(), findUnique: vi.fn() },
    subscription: { findMany: vi.fn() }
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
  return { user: USER, subscriptions: [SUBSCRIPTION], listTypeIds: [11], listLanguage: ["ENGLISH"], ...overrides };
}

describe("target-queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) => (callback as (client: typeof tx) => unknown)(tx));
    tx.user.create.mockResolvedValue({ userId: USER.userId });
    tx.subscription.createMany.mockResolvedValue({ count: 1 });
    tx.subscriptionListType.findUnique.mockResolvedValue(null);
  });

  describe("findExistingUsers", () => {
    it("should find users by provenance ID, and every user ID already taken", async () => {
      // Arrange
      vi.mocked(prisma.user.findMany).mockResolvedValue([
        { userId: "ai-1", userProvenanceId: "b2c-1" },
        { userId: "pip-2", userProvenanceId: "someone-else" }
      ] as never);

      // Act
      const existing = await findExistingUsers(["b2c-1", "b2c-2"], ["pip-1", "pip-2"]);

      // Assert
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { OR: [{ userProvenanceId: { in: ["b2c-1", "b2c-2"] } }, { userId: { in: ["pip-1", "pip-2"] } }] },
        select: { userId: true, userProvenanceId: true }
      });
      expect(existing.userIdByProvenanceId).toEqual(new Map([["b2c-1", "ai-1"]]));
      expect(existing.takenUserIds).toEqual(new Set(["ai-1", "pip-2"]));
    });

    it("should not query when there is nothing to look up", async () => {
      // Act
      const existing = await findExistingUsers([], []);

      // Assert
      expect(prisma.user.findMany).not.toHaveBeenCalled();
      expect(existing.userIdByProvenanceId.size).toBe(0);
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
      expect(outcome).toEqual({ kind: "written", userId: USER.userId, isUserCreated: true, subscriptionsCreated: 1 });
      expect(tx.user.create).toHaveBeenCalledWith({ data: USER, select: { userId: true } });
      expect(tx.subscription.createMany).toHaveBeenCalledWith({ data: [{ ...SUBSCRIPTION, userId: USER.userId }], skipDuplicates: true });
      expect(tx.subscriptionListType.upsert).toHaveBeenCalledWith({
        where: { userId: USER.userId },
        create: { userId: USER.userId, listTypeIds: [11], listLanguage: ["ENGLISH"] },
        update: { listTypeIds: [11], listLanguage: ["ENGLISH"] }
      });
      expect(tx.user.create.mock.invocationCallOrder[0]).toBeLessThan(tx.subscription.createMany.mock.invocationCallOrder[0]);
    });

    it("should leave an existing user untouched and union their list types", async () => {
      // Arrange
      tx.subscriptionListType.findUnique.mockResolvedValue({ listTypeIds: [5, 11], listLanguage: ["WELSH"] });

      // Act
      const outcome = await writeMigratedUser(plan({ existingUserId: "ai-1" }));

      // Assert
      expect(outcome).toEqual({ kind: "written", userId: "ai-1", isUserCreated: false, subscriptionsCreated: 1 });
      expect(tx.user.create).not.toHaveBeenCalled();
      expect(tx.subscriptionListType.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: { listTypeIds: [5, 11], listLanguage: ["WELSH", "ENGLISH"] } })
      );
    });

    it("should write no subscriptions or list types when there are none", async () => {
      // Act
      const outcome = await writeMigratedUser(plan({ subscriptions: [], listTypeIds: [], listLanguage: [] }));

      // Assert
      expect(outcome).toEqual(expect.objectContaining({ subscriptionsCreated: 0 }));
      expect(tx.subscription.createMany).not.toHaveBeenCalled();
      expect(tx.subscriptionListType.upsert).not.toHaveBeenCalled();
    });

    it("should retry once as an existing user when the user signed in during the run (P2002)", async () => {
      // Arrange
      tx.user.create.mockRejectedValueOnce(Object.assign(new Error("unique"), { code: "P2002" }));
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ userId: "ai-9" } as never);

      // Act
      const outcome = await writeMigratedUser(plan());

      // Assert
      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { userProvenanceId: "b2c-1" }, select: { userId: true } });
      expect(outcome).toEqual({ kind: "written", userId: "ai-9", isUserCreated: false, subscriptionsCreated: 1 });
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
