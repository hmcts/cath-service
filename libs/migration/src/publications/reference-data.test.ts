import { prisma } from "@hmcts/postgres-prisma";
import { describe, expect, it, vi } from "vitest";
import { loadPublicationReferenceData } from "./reference-data.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: { location: { findMany: vi.fn() }, listType: { findMany: vi.fn() } }
}));

describe("loadPublicationReferenceData", () => {
  it("should load location IDs and the list types not soft-deleted, keyed by name", async () => {
    // Arrange
    vi.mocked(prisma.location.findMany).mockResolvedValue([{ locationId: 1 }, { locationId: 240 }] as never);
    vi.mocked(prisma.listType.findMany).mockResolvedValue([{ id: 999, name: "CIVIL_DAILY_CAUSE_LIST", friendlyName: "Civil" }] as never);

    // Act
    const reference = await loadPublicationReferenceData();

    // Assert
    expect(reference).toEqual({
      locationIds: new Set([1, 240]),
      listTypeIdByName: new Map([["CIVIL_DAILY_CAUSE_LIST", 999]]),
      listTypes: [{ id: 999, name: "CIVIL_DAILY_CAUSE_LIST", friendlyName: "Civil" }]
    });
    expect(prisma.listType.findMany).toHaveBeenCalledWith({ where: { deletedAt: null }, select: { id: true, name: true, friendlyName: true } });
  });
});
