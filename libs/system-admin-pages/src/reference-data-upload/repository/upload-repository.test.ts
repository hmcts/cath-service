import { writeLocation } from "@hmcts/location";
import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedLocationData } from "../model.js";
import { upsertLocations } from "./upload-repository.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    $transaction: vi.fn()
  }
}));

vi.mock("@hmcts/location", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/location")>()),
  writeLocation: vi.fn()
}));

const ROW: ParsedLocationData = {
  locationId: 1,
  locationName: "Test Court",
  welshLocationName: "Llys Prawf",
  email: "test@example.com",
  contactNo: "01234567890",
  subJurisdictionNames: ["Civil Court"],
  regionNames: ["London"],
  locationReferences: [{ provenance: "SNL", provenanceLocationId: "ext-123", provenanceLocationType: "VENUE" }]
};

describe("upsertLocations", () => {
  let tx: { subJurisdiction: { findMany: ReturnType<typeof vi.fn> }; region: { findMany: ReturnType<typeof vi.fn> } };

  beforeEach(() => {
    vi.clearAllMocks();
    tx = {
      subJurisdiction: { findMany: vi.fn().mockResolvedValue([{ subJurisdictionId: 3 }]) },
      region: { findMany: vi.fn().mockResolvedValue([{ regionId: 5 }]) }
    };
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => callback(tx));
  });

  it("should resolve names to IDs and write each location inside one transaction", async () => {
    // Act
    await upsertLocations([ROW]);

    // Assert
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.subJurisdiction.findMany).toHaveBeenCalledWith({ where: { name: { in: ["Civil Court"] } }, select: { subJurisdictionId: true } });
    expect(tx.region.findMany).toHaveBeenCalledWith({ where: { name: { in: ["London"] } }, select: { regionId: true } });
    expect(writeLocation).toHaveBeenCalledWith(tx, {
      locationId: 1,
      name: "Test Court",
      welshName: "Llys Prawf",
      email: "test@example.com",
      contactNo: "01234567890",
      locationType: "VENUE",
      regionIds: [5],
      subJurisdictionIds: [3],
      references: [{ provenance: "SNL", provenanceLocationId: "ext-123", provenanceLocationType: "VENUE" }]
    });
  });

  it("should take the location type from the first reference", async () => {
    // Act
    await upsertLocations([
      {
        ...ROW,
        locationReferences: [
          { provenance: "SNL", provenanceLocationId: "1", provenanceLocationType: "OWNING_HEARING_LOCATION" },
          { provenance: "PDDA", provenanceLocationId: "2", provenanceLocationType: "VENUE" }
        ]
      }
    ]);

    // Assert
    expect(writeLocation).toHaveBeenCalledWith(tx, expect.objectContaining({ locationType: "OWNING_HEARING_LOCATION" }));
  });

  it("should leave the stored location type alone and write null contact details when the row has none", async () => {
    // Act
    await upsertLocations([{ ...ROW, email: "", contactNo: "", locationReferences: [] }]);

    // Assert
    expect(writeLocation).toHaveBeenCalledWith(tx, expect.objectContaining({ email: null, contactNo: null, locationType: undefined, references: [] }));
  });

  it("should merge rows with the same locationId so all their provenance references are stored", async () => {
    // Act
    await upsertLocations([
      { ...ROW, locationReferences: [{ provenance: "SNL", provenanceLocationId: "snl-001", provenanceLocationType: "VENUE" }] },
      { ...ROW, regionNames: ["Midlands"], locationReferences: [{ provenance: "PDDA", provenanceLocationId: "pdda-001", provenanceLocationType: "VENUE" }] },
      { ...ROW, locationReferences: [{ provenance: "COMMON_PLATFORM", provenanceLocationId: "cp-001", provenanceLocationType: "VENUE" }] }
    ]);

    // Assert
    expect(writeLocation).toHaveBeenCalledTimes(1);
    expect(tx.region.findMany).toHaveBeenCalledWith({ where: { name: { in: ["London", "Midlands"] } }, select: { regionId: true } });
    expect(writeLocation).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        references: [
          { provenance: "SNL", provenanceLocationId: "snl-001", provenanceLocationType: "VENUE" },
          { provenance: "PDDA", provenanceLocationId: "pdda-001", provenanceLocationType: "VENUE" },
          { provenance: "COMMON_PLATFORM", provenanceLocationId: "cp-001", provenanceLocationType: "VENUE" }
        ]
      })
    );
  });

  it("should write each distinct location", async () => {
    // Act
    await upsertLocations([ROW, { ...ROW, locationId: 2, locationName: "Second Court" }]);

    // Assert
    expect(writeLocation).toHaveBeenCalledTimes(2);
    expect(vi.mocked(writeLocation).mock.calls.map(([, location]) => location.locationId)).toEqual([1, 2]);
  });
});
