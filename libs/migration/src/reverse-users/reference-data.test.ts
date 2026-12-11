import { prisma } from "@hmcts/postgres-prisma";
import { describe, expect, it, vi } from "vitest";
import { loadReverseReferenceData } from "./reference-data.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: { location: { findMany: vi.fn() }, listType: { findMany: vi.fn() } }
}));

describe("loadReverseReferenceData", () => {
  it("should map location IDs to names and list type IDs to names, soft-deleted list types included", async () => {
    // Arrange
    vi.mocked(prisma.location.findMany).mockResolvedValue([{ locationId: 1, name: "Oxford Combined Court Centre" }] as never);
    vi.mocked(prisma.listType.findMany).mockResolvedValue([
      { id: 11, name: "CIVIL_DAILY_CAUSE_LIST" },
      { id: 12, name: "CRIME_DAILY_LIST" }
    ] as never);

    // Act
    const reference = await loadReverseReferenceData();

    // Assert
    expect(reference.locationNameById.get(1)).toBe("Oxford Combined Court Centre");
    expect(reference.listTypeNameById).toEqual(
      new Map([
        [11, "CIVIL_DAILY_CAUSE_LIST"],
        [12, "CRIME_DAILY_LIST"]
      ])
    );
    expect(prisma.listType.findMany).toHaveBeenCalledWith({ select: { id: true, name: true } });
  });
});
