import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  region: { upsert: vi.fn() },
  jurisdiction: { upsert: vi.fn() },
  subJurisdiction: { upsert: vi.fn() },
  location: { upsert: vi.fn(), count: vi.fn() },
  locationRegion: { createMany: vi.fn() },
  locationSubJurisdiction: { createMany: vi.fn() },
  locationReference: { create: vi.fn() },
  locationMetadata: { upsert: vi.fn() }
}));
const mockSeedListTypes = vi.hoisted(() => vi.fn());

vi.mock("@hmcts/postgres-prisma", () => ({ prisma: mockPrisma }));
vi.mock("./seed-list-types.js", () => ({ seedListTypes: mockSeedListTypes }));
vi.mock("./location-data.js", () => ({
  locationData: {
    regions: [
      { regionId: 1, name: "Test Region 1", welshName: "Rhanbarth Prawf 1" },
      { regionId: 2, name: "Test Region 2", welshName: "Rhanbarth Prawf 2" }
    ],
    jurisdictions: [{ jurisdictionId: 1, name: "Test Jurisdiction 1", welshName: "Awdurdodaeth Prawf 1" }],
    subJurisdictions: [{ subJurisdictionId: 1, name: "Test Sub-Jurisdiction 1", welshName: "Is-awdurdodaeth Prawf 1", jurisdictionId: 1 }],
    locations: [
      {
        locationId: 1,
        name: "Test Location 1",
        welshName: "Lleoliad Prawf 1",
        regions: [1],
        subJurisdictions: [1],
        cautionMessage: "Test caution",
        welshCautionMessage: "Rhybudd prawf"
      }
    ]
  }
}));

import { seedReferenceData } from "./seed-data.js";

describe("seedReferenceData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    mockSeedListTypes.mockResolvedValue(undefined);
  });

  it("should upsert every region, jurisdiction and sub-jurisdiction by ID", async () => {
    // Act
    await seedReferenceData();

    // Assert
    expect(mockPrisma.region.upsert).toHaveBeenCalledTimes(2);
    expect(mockPrisma.region.upsert).toHaveBeenCalledWith({
      where: { regionId: 1 },
      create: { regionId: 1, name: "Test Region 1", welshName: "Rhanbarth Prawf 1" },
      update: { name: "Test Region 1", welshName: "Rhanbarth Prawf 1" }
    });
    expect(mockPrisma.jurisdiction.upsert).toHaveBeenCalledWith({
      where: { jurisdictionId: 1 },
      create: { jurisdictionId: 1, name: "Test Jurisdiction 1", welshName: "Awdurdodaeth Prawf 1" },
      update: { name: "Test Jurisdiction 1", welshName: "Awdurdodaeth Prawf 1" }
    });
    expect(mockPrisma.subJurisdiction.upsert).toHaveBeenCalledWith({
      where: { subJurisdictionId: 1 },
      create: { subJurisdictionId: 1, name: "Test Sub-Jurisdiction 1", welshName: "Is-awdurdodaeth Prawf 1", jurisdictionId: 1 },
      update: { name: "Test Sub-Jurisdiction 1", welshName: "Is-awdurdodaeth Prawf 1", jurisdictionId: 1 }
    });
  });

  it("should seed list types after the sub-jurisdictions they link to", async () => {
    // Act
    await seedReferenceData();

    // Assert
    expect(mockSeedListTypes).toHaveBeenCalledTimes(1);
    expect(mockPrisma.subJurisdiction.upsert.mock.invocationCallOrder[0]).toBeLessThan(mockSeedListTypes.mock.invocationCallOrder[0]);
  });

  it("should not seed locations or anything attached to them, because they come from OG CaTH", async () => {
    // Act
    await seedReferenceData();

    // Assert
    expect(mockPrisma.location.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.locationRegion.createMany).not.toHaveBeenCalled();
    expect(mockPrisma.locationSubJurisdiction.createMany).not.toHaveBeenCalled();
    expect(mockPrisma.locationReference.create).not.toHaveBeenCalled();
    expect(mockPrisma.locationMetadata.upsert).not.toHaveBeenCalled();
  });

  it("should propagate a database error", async () => {
    // Arrange
    mockPrisma.region.upsert.mockRejectedValueOnce(new Error("connection lost"));

    // Act & Assert
    await expect(seedReferenceData()).rejects.toThrow("connection lost");
  });
});
