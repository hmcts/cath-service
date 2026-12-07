import type { Prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type LocationWrite, writeLocation } from "./location-write.js";

vi.mock("@hmcts/postgres-prisma", () => ({ prisma: {} }));

const LOCATION: LocationWrite = {
  locationId: 7,
  name: "Test Court",
  welshName: "Llys Prawf",
  email: "court@example.com",
  contactNo: "01234 567890",
  locationType: "VENUE",
  regionIds: [1, 2],
  subJurisdictionIds: [3],
  references: [{ provenance: "SNL", provenanceLocationId: "107", provenanceLocationType: "VENUE" }]
};

function createTx() {
  return {
    location: { upsert: vi.fn().mockResolvedValue({}) },
    locationRegion: { deleteMany: vi.fn().mockResolvedValue({}), createMany: vi.fn().mockResolvedValue({}) },
    locationSubJurisdiction: { deleteMany: vi.fn().mockResolvedValue({}), createMany: vi.fn().mockResolvedValue({}) },
    locationReference: { deleteMany: vi.fn().mockResolvedValue({}), createMany: vi.fn().mockResolvedValue({}) }
  };
}

describe("writeLocation", () => {
  let tx: ReturnType<typeof createTx>;

  beforeEach(() => {
    tx = createTx();
  });

  it("should upsert the location fields, including the location type, through the given transaction", async () => {
    // Act
    await writeLocation(tx as unknown as Prisma.TransactionClient, LOCATION);

    // Assert
    const fields = { name: "Test Court", welshName: "Llys Prawf", email: "court@example.com", contactNo: "01234 567890", locationType: "VENUE" };
    expect(tx.location.upsert).toHaveBeenCalledWith({ where: { locationId: 7 }, create: { locationId: 7, ...fields }, update: fields });
  });

  it("should replace the region, sub-jurisdiction and reference sets", async () => {
    // Act
    await writeLocation(tx as unknown as Prisma.TransactionClient, LOCATION);

    // Assert
    expect(tx.locationRegion.deleteMany).toHaveBeenCalledWith({ where: { locationId: 7 } });
    expect(tx.locationRegion.createMany).toHaveBeenCalledWith({
      data: [
        { locationId: 7, regionId: 1 },
        { locationId: 7, regionId: 2 }
      ]
    });
    expect(tx.locationSubJurisdiction.deleteMany).toHaveBeenCalledWith({ where: { locationId: 7 } });
    expect(tx.locationSubJurisdiction.createMany).toHaveBeenCalledWith({ data: [{ locationId: 7, subJurisdictionId: 3 }] });
    expect(tx.locationReference.deleteMany).toHaveBeenCalledWith({ where: { locationId: 7 } });
    expect(tx.locationReference.createMany).toHaveBeenCalledWith({
      data: [{ locationId: 7, provenance: "SNL", provenanceLocationId: "107", provenanceLocationType: "VENUE" }]
    });
  });

  it("should store blank email and contact number as null and skip empty sets", async () => {
    // Act
    await writeLocation(tx as unknown as Prisma.TransactionClient, {
      ...LOCATION,
      email: "",
      contactNo: null,
      locationType: null,
      regionIds: [],
      subJurisdictionIds: [],
      references: []
    });

    // Assert
    expect(tx.location.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.objectContaining({ email: null, contactNo: null, locationType: null }) })
    );
    expect(tx.locationRegion.deleteMany).toHaveBeenCalled();
    expect(tx.locationRegion.createMany).not.toHaveBeenCalled();
    expect(tx.locationSubJurisdiction.createMany).not.toHaveBeenCalled();
    expect(tx.locationReference.createMany).not.toHaveBeenCalled();
  });

  it("should keep the stored location type when the write leaves it out", async () => {
    // Act
    await writeLocation(tx as unknown as Prisma.TransactionClient, { ...LOCATION, locationType: undefined });

    // Assert
    const { create, update } = vi.mocked(tx.location.upsert).mock.calls[0][0];
    expect(update).not.toHaveProperty("locationType");
    expect(create).not.toHaveProperty("locationType");
  });
});
