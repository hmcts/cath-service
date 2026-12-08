import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadReferenceData } from "./reference-data.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    location: { findMany: vi.fn() },
    listType: { findMany: vi.fn() }
  }
}));

describe("loadReferenceData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should load every location ID and the non-deleted list types keyed by name", async () => {
    // Arrange
    vi.mocked(prisma.location.findMany).mockResolvedValue([{ locationId: 1 }, { locationId: 7 }] as never);
    vi.mocked(prisma.listType.findMany).mockResolvedValue([
      { id: 42, name: "CIVIL_DAILY_CAUSE_LIST" },
      { id: 43, name: "HIDDEN_LIST" }
    ] as never);

    // Act
    const reference = await loadReferenceData();

    // Assert
    expect(reference.locationIds).toEqual(new Set([1, 7]));
    expect(reference.listTypeIdByName).toEqual(
      new Map([
        ["CIVIL_DAILY_CAUSE_LIST", 42],
        ["HIDDEN_LIST", 43]
      ])
    );
    expect(prisma.listType.findMany).toHaveBeenCalledWith({ where: { deletedAt: null }, select: { id: true, name: true } });
  });
});
