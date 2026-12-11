import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { countSelection, findAdminIdentity, findMediaSelectionPage, findSelectionPage, findUserForWrite } from "./ai-cath-source.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    user: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
    subscription: { count: vi.fn() }
  }
}));

const JANUARY_2001 = { scope: "DATE_RANGE" as const, changedFrom: "2001-01-01", changedTo: "2001-01-31" };
const IN_JANUARY = { gte: new Date("2001-01-01T00:00:00Z"), lt: new Date("2001-02-01T00:00:00Z") };
const JANUARY_WHERE = {
  OR: [{ createdDate: IN_JANUARY }, { lastSignedInDate: IN_JANUARY }, { subscriptions: { some: { dateAdded: IN_JANUARY } } }]
};

describe("ai-cath-source", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should count every user and subscription for all records", async () => {
    // Arrange
    vi.mocked(prisma.user.count).mockResolvedValue(40);
    vi.mocked(prisma.subscription.count).mockResolvedValue(90);

    // Act
    const counts = await countSelection({ scope: "ALL" });

    // Assert
    expect(counts).toEqual({ users: 40, subscriptions: 90 });
    expect(prisma.user.count).toHaveBeenCalledWith({ where: {} });
    expect(prisma.subscription.count).toHaveBeenCalledWith({ where: { user: {} } });
  });

  it("should select users created, signed in or who added a subscription in the London-inclusive range", async () => {
    // Arrange
    vi.mocked(prisma.user.count).mockResolvedValue(3);
    vi.mocked(prisma.subscription.count).mockResolvedValue(5);

    // Act
    await countSelection(JANUARY_2001);

    // Assert
    expect(prisma.user.count).toHaveBeenCalledWith({ where: JANUARY_WHERE });
    expect(prisma.subscription.count).toHaveBeenCalledWith({ where: { user: JANUARY_WHERE } });
  });

  it("should page by user ID after the last one seen, with subscriptions and list types", async () => {
    // Arrange
    vi.mocked(prisma.user.findMany).mockResolvedValue([]);

    // Act
    await findSelectionPage(JANUARY_2001, "user-100", 100);

    // Assert
    const query = vi.mocked(prisma.user.findMany).mock.calls[0][0];
    expect(query).toMatchObject({ where: { AND: [JANUARY_WHERE, { userId: { gt: "user-100" } }] }, orderBy: { userId: "asc" }, take: 100 });
    expect(query?.select).toMatchObject({ subscriptions: expect.any(Object), subscriptionListTypes: expect.any(Object), lastSignedInDate: true });
  });

  it("should start the first page with no keyset", async () => {
    // Arrange
    vi.mocked(prisma.user.findMany).mockResolvedValue([]);

    // Act
    await findSelectionPage({ scope: "ALL" }, undefined, 100);

    // Assert
    expect(vi.mocked(prisma.user.findMany).mock.calls[0][0]).toMatchObject({ where: {} });
  });

  it("should re-read one user by ID", async () => {
    // Arrange
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

    // Act
    const user = await findUserForWrite("user-1");

    // Assert
    expect(user).toBeNull();
    expect(vi.mocked(prisma.user.findUnique).mock.calls[0][0]).toMatchObject({ where: { userId: "user-1" } });
  });

  it("should page only the selection's VERIFIED PI_AAD users, the creates that need the admin as requester", async () => {
    // Arrange
    vi.mocked(prisma.user.findMany).mockResolvedValue([]);

    // Act
    await findMediaSelectionPage(JANUARY_2001, "user-100", 100);
    await findMediaSelectionPage({ scope: "ALL" }, undefined, 100);

    // Assert
    const media = { AND: [JANUARY_WHERE, { userProvenance: "PI_AAD", role: "VERIFIED" }] };
    expect(vi.mocked(prisma.user.findMany).mock.calls[0][0]).toMatchObject({
      where: { AND: [media, { userId: { gt: "user-100" } }] },
      orderBy: { userId: "asc" },
      take: 100
    });
    expect(vi.mocked(prisma.user.findMany).mock.calls[1][0]).toMatchObject({ where: { AND: [{}, { userProvenance: "PI_AAD", role: "VERIFIED" }] } });
  });

  it("should read the running admin's sign-in identity by their AI CaTH user ID", async () => {
    // Arrange
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ userProvenance: "SSO", userProvenanceId: "entra-oid" } as never);

    // Act
    const identity = await findAdminIdentity("admin-1");

    // Assert
    expect(identity).toEqual({ userProvenance: "SSO", userProvenanceId: "entra-oid" });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { userId: "admin-1" }, select: { userProvenance: true, userProvenanceId: true } });
  });
});
