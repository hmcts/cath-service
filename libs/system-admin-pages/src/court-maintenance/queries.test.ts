import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockTransaction } = vi.hoisted(() => ({ mockTransaction: vi.fn() }));

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    location: { findUnique: vi.fn(), findFirst: vi.fn(), aggregate: vi.fn() },
    locationReference: { findUnique: vi.fn() },
    region: { findMany: vi.fn() },
    subJurisdiction: { findMany: vi.fn() },
    $transaction: mockTransaction
  }
}));

vi.mock("../jurisdiction-management/queries.js", () => ({
  replaceLocationJurisdictions: vi.fn()
}));

const { prisma } = await import("@hmcts/postgres-prisma");
const { replaceLocationJurisdictions } = await import("../jurisdiction-management/queries.js");
const {
  createCourtRecord,
  findCourtForUpdate,
  findExistingRegionIds,
  findExistingSubJurisdictionIds,
  findHighestLocationId,
  findLocationById,
  findLocationByNameInsensitive,
  findLocationByWelshNameInsensitive,
  findLocationReference,
  updateCourtRecord
} = await import("./queries.js");

const RECORD = {
  locationId: 390,
  name: "Newport Court",
  welshName: "Llys Casnewydd",
  email: "",
  contactNo: "",
  regionIds: [1, 2],
  subJurisdictionIds: [5],
  newReferences: []
};

function createTx(calls: string[] = []) {
  const track = (name: string, value: unknown = undefined) =>
    vi.fn(async () => {
      calls.push(name);
      return value;
    });
  return {
    location: { create: track("location.create"), update: track("location.update") },
    locationReference: {
      deleteMany: track("locationReference.deleteMany"),
      createMany: track("locationReference.createMany"),
      count: track("locationReference.count", 2)
    }
  };
}

describe("court maintenance queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("findLocationById", () => {
    it("should select the ID and both names", async () => {
      // Arrange
      vi.mocked(prisma.location.findUnique).mockResolvedValue({ locationId: 1, name: "Court", welshName: "Llys" } as never);

      // Act
      const result = await findLocationById(1);

      // Assert
      expect(result).toEqual({ locationId: 1, name: "Court", welshName: "Llys" });
      expect(prisma.location.findUnique).toHaveBeenCalledWith({ where: { locationId: 1 }, select: { locationId: true, name: true, welshName: true } });
    });
  });

  describe("findLocationByNameInsensitive", () => {
    it("should match the name case-insensitively", async () => {
      // Act
      await findLocationByNameInsensitive("newport court");

      // Assert
      expect(prisma.location.findFirst).toHaveBeenCalledWith({
        where: { name: { equals: "newport court", mode: "insensitive" } },
        select: { locationId: true, name: true }
      });
    });

    it("should exclude the court's own ID", async () => {
      // Act
      await findLocationByNameInsensitive("Newport Court", 390);

      // Assert
      expect(prisma.location.findFirst).toHaveBeenCalledWith({
        where: { name: { equals: "Newport Court", mode: "insensitive" }, NOT: { locationId: 390 } },
        select: { locationId: true, name: true }
      });
    });
  });

  describe("findLocationByWelshNameInsensitive", () => {
    it("should match the Welsh name case-insensitively and exclude the court's own ID", async () => {
      // Act
      await findLocationByWelshNameInsensitive("llys casnewydd", 390);

      // Assert
      expect(prisma.location.findFirst).toHaveBeenCalledWith({
        where: { welshName: { equals: "llys casnewydd", mode: "insensitive" }, NOT: { locationId: 390 } },
        select: { locationId: true, welshName: true }
      });
    });
  });

  describe("findHighestLocationId", () => {
    it("should return the maximum location ID", async () => {
      // Arrange
      vi.mocked(prisma.location.aggregate).mockResolvedValue({ _max: { locationId: 389 } } as never);

      // Act
      const result = await findHighestLocationId();

      // Assert
      expect(result).toBe(389);
      expect(prisma.location.aggregate).toHaveBeenCalledWith({ _max: { locationId: true } });
    });

    it("should return null when there are no courts", async () => {
      // Arrange
      vi.mocked(prisma.location.aggregate).mockResolvedValue({ _max: { locationId: null } } as never);

      // Act & Assert
      expect(await findHighestLocationId()).toBeNull();
    });
  });

  describe("findLocationReference", () => {
    it("should look the reference up by its unique pair", async () => {
      // Act
      await findLocationReference("SNL", "104");

      // Assert
      expect(prisma.locationReference.findUnique).toHaveBeenCalledWith({
        where: { provenance_provenanceLocationId: { provenance: "SNL", provenanceLocationId: "104" } },
        select: { locationReferenceId: true, locationId: true, location: { select: { name: true } } }
      });
    });
  });

  describe("findCourtForUpdate", () => {
    it("should select the court's contact details, jurisdictions and references", async () => {
      // Act
      await findCourtForUpdate(390);

      // Assert
      const call = vi.mocked(prisma.location.findUnique).mock.calls[0][0] as { where: unknown; select: Record<string, unknown> };
      expect(call.where).toEqual({ locationId: 390 });
      expect(Object.keys(call.select)).toEqual([
        "locationId",
        "name",
        "welshName",
        "email",
        "contactNo",
        "locationRegions",
        "locationSubJurisdictions",
        "locationReferences"
      ]);
    });
  });

  describe("findExistingRegionIds", () => {
    it("should return the IDs that exist", async () => {
      // Arrange
      vi.mocked(prisma.region.findMany).mockResolvedValue([{ regionId: 1 }] as never);

      // Act
      const result = await findExistingRegionIds([1, 99]);

      // Assert
      expect(result).toEqual([1]);
      expect(prisma.region.findMany).toHaveBeenCalledWith({ where: { regionId: { in: [1, 99] } }, select: { regionId: true } });
    });
  });

  describe("findExistingSubJurisdictionIds", () => {
    it("should return the IDs that exist", async () => {
      // Arrange
      vi.mocked(prisma.subJurisdiction.findMany).mockResolvedValue([{ subJurisdictionId: 5 }] as never);

      // Act
      const result = await findExistingSubJurisdictionIds([5, 6]);

      // Assert
      expect(result).toEqual([5]);
    });
  });

  describe("createCourtRecord", () => {
    it("should create the court with its regions and sub-jurisdictions in one transaction", async () => {
      // Arrange
      const tx = createTx();
      mockTransaction.mockImplementation(async (fn) => fn(tx));

      // Act
      await createCourtRecord(RECORD);

      // Assert
      expect(mockTransaction).toHaveBeenCalledTimes(1);
      expect(tx.location.create).toHaveBeenCalledWith({
        data: {
          locationId: 390,
          name: "Newport Court",
          welshName: "Llys Casnewydd",
          email: null,
          contactNo: null,
          locationRegions: { create: [{ regionId: 1 }, { regionId: 2 }] },
          locationSubJurisdictions: { create: [{ subJurisdictionId: 5 }] }
        }
      });
    });

    it("should include every new reference", async () => {
      // Arrange
      const tx = createTx();
      mockTransaction.mockImplementation(async (fn) => fn(tx));
      const newReferences = [
        { provenance: "SNL", provenanceLocationId: "123", provenanceLocationType: "VENUE" },
        { provenance: "PDDA", provenanceLocationId: "456", provenanceLocationType: "REGION" }
      ];

      // Act
      await createCourtRecord({ ...RECORD, email: "a@b.com", newReferences });

      // Assert
      expect(tx.location.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ email: "a@b.com", locationReferences: { create: newReferences } })
      });
    });

    it("should let a failure inside the transaction propagate", async () => {
      // Arrange
      mockTransaction.mockRejectedValue(new Error("write failed"));

      // Act & Assert
      await expect(createCourtRecord(RECORD)).rejects.toThrow("write failed");
    });
  });

  describe("updateCourtRecord", () => {
    it("should update, replace jurisdictions, remove scoped references and add the new ones, in that order", async () => {
      // Arrange
      const calls: string[] = [];
      const tx = createTx(calls);
      vi.mocked(replaceLocationJurisdictions).mockImplementation(async () => {
        calls.push("replaceLocationJurisdictions");
      });
      mockTransaction.mockImplementation(async (fn) => fn(tx));
      const newReferences = [
        { provenance: "SNL", provenanceLocationId: "X", provenanceLocationType: "REGION" },
        { provenance: "PDDA", provenanceLocationId: "Y", provenanceLocationType: "VENUE" }
      ];

      // Act
      const result = await updateCourtRecord({ ...RECORD, contactNo: "0123", newReferences, removeReferenceIds: ["ref-1"] });

      // Assert
      expect(result).toBe(2);
      expect(calls).toEqual([
        "location.update",
        "replaceLocationJurisdictions",
        "locationReference.deleteMany",
        "locationReference.createMany",
        "locationReference.count"
      ]);
      expect(tx.location.update).toHaveBeenCalledWith({
        where: { locationId: 390 },
        data: { name: "Newport Court", welshName: "Llys Casnewydd", email: null, contactNo: "0123" }
      });
      expect(replaceLocationJurisdictions).toHaveBeenCalledWith(tx, 390, [5], [1, 2]);
      expect(tx.locationReference.deleteMany).toHaveBeenCalledWith({ where: { locationId: 390, locationReferenceId: { in: ["ref-1"] } } });
      expect(tx.locationReference.createMany).toHaveBeenCalledWith({
        data: [
          { locationId: 390, ...newReferences[0] },
          { locationId: 390, ...newReferences[1] }
        ]
      });
    });

    it("should not delete or create references when none are changed", async () => {
      // Arrange
      const tx = createTx();
      mockTransaction.mockImplementation(async (fn) => fn(tx));

      // Act
      await updateCourtRecord({ ...RECORD, removeReferenceIds: [] });

      // Assert
      expect(tx.locationReference.deleteMany).not.toHaveBeenCalled();
      expect(tx.locationReference.createMany).not.toHaveBeenCalled();
    });

    it("should let a failure inside the transaction propagate", async () => {
      // Arrange
      const tx = createTx();
      tx.location.update.mockRejectedValue(Object.assign(new Error("gone"), { code: "P2025" }));
      mockTransaction.mockImplementation(async (fn) => fn(tx));

      // Act & Assert
      await expect(updateCourtRecord({ ...RECORD, removeReferenceIds: [] })).rejects.toThrow("gone");
      expect(replaceLocationJurisdictions).not.toHaveBeenCalled();
    });
  });
});
