import { beforeEach, describe, expect, it, vi } from "vitest";
import { createArtefactSearch, deleteArtefactSearchByArtefactId, findArtefactSearchByArtefactId } from "./artefact-search-queries.js";
import {
  createArtefact,
  deleteArtefactBlobs,
  deleteArtefacts,
  deleteArtefactsByLocationId,
  findArtefactPushFields,
  getArtefactById,
  getArtefactListTypeId,
  getArtefactMetadata,
  getArtefactSummariesByLocation,
  getArtefactsByIds,
  getArtefactsByLocation,
  getArtefactType,
  getLatestSjpArtefacts,
  getLocationsWithPublicationCount,
  isListTypeHidden,
  updateSourceArtefactId
} from "./queries.js";

vi.mock("@hmcts/azure-blob", () => ({
  CONTAINER: { ARTEFACT: "artefact", PUBLICATIONS: "publications" },
  deleteBlob: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    artefact: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn()
    },
    listType: {
      findMany: vi.fn(),
      findUnique: vi.fn()
    },
    artefactSearch: {
      create: vi.fn(),
      findFirst: vi.fn(),
      deleteMany: vi.fn()
    },
    $queryRaw: vi.fn()
  }
}));

vi.mock("@hmcts/location", () => ({
  getLocationById: vi.fn()
}));

vi.mock("@hmcts/web-core", () => ({
  trackBackgroundTask: vi.fn()
}));

import { getLocationById } from "@hmcts/location";
import { prisma } from "@hmcts/postgres-prisma";
import { trackBackgroundTask } from "@hmcts/web-core";

describe("createArtefact", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should create a new artefact when no existing artefact is found", async () => {
    const artefactData = {
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      type: "LIST",
      locationId: "1",
      listTypeId: 6,
      contentDate: new Date("2025-10-23"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-20"),
      displayTo: new Date("2025-10-30"),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD"
    };

    vi.mocked(prisma.artefact.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.artefact.create).mockResolvedValue({
      artefactId: artefactData.artefactId,
      locationId: artefactData.locationId,
      listTypeId: artefactData.listTypeId,
      contentDate: artefactData.contentDate,
      sensitivity: artefactData.sensitivity,
      language: artefactData.language,
      displayFrom: artefactData.displayFrom,
      displayTo: artefactData.displayTo,
      lastReceivedDate: new Date(),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0
    } as any);

    const result = await createArtefact(artefactData as any);

    expect(result).toEqual({ artefactId: artefactData.artefactId, isUpdate: false });
    expect(prisma.artefact.findFirst).toHaveBeenCalledWith({
      where: {
        locationId: artefactData.locationId,
        listTypeId: artefactData.listTypeId,
        contentDate: artefactData.contentDate,
        language: artefactData.language,
        provenance: artefactData.provenance
      }
    });
    expect(prisma.artefact.create).toHaveBeenCalledTimes(1);
    expect(prisma.artefact.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        artefactId: artefactData.artefactId,
        type: "LIST",
        locationId: artefactData.locationId,
        listTypeId: artefactData.listTypeId,
        contentDate: artefactData.contentDate,
        sensitivity: artefactData.sensitivity,
        language: artefactData.language,
        displayFrom: artefactData.displayFrom,
        displayTo: artefactData.displayTo,
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD"
      })
    });
    expect(prisma.artefact.update).not.toHaveBeenCalled();
  });

  it("should update an existing artefact when a match is found", async () => {
    const existingArtefactId = "existing-artefact-id-123";
    const artefactData = {
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      locationId: "1",
      listTypeId: 6,
      contentDate: new Date("2025-10-23"),
      sensitivity: "PRIVATE",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-21"),
      displayTo: new Date("2025-10-31"),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD"
    };

    vi.mocked(prisma.artefact.findFirst).mockResolvedValue({
      artefactId: existingArtefactId,
      locationId: artefactData.locationId,
      listTypeId: artefactData.listTypeId,
      contentDate: artefactData.contentDate,
      sensitivity: "PUBLIC",
      language: artefactData.language,
      displayFrom: new Date("2025-10-20"),
      displayTo: new Date("2025-10-30"),
      lastReceivedDate: new Date("2025-10-19"),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0
    } as any);

    vi.mocked(prisma.artefact.update).mockResolvedValue({
      artefactId: existingArtefactId,
      locationId: artefactData.locationId,
      listTypeId: artefactData.listTypeId,
      contentDate: artefactData.contentDate,
      sensitivity: artefactData.sensitivity,
      language: artefactData.language,
      displayFrom: artefactData.displayFrom,
      displayTo: artefactData.displayTo,
      lastReceivedDate: new Date(),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 1
    } as any);

    const result = await createArtefact(artefactData as any);

    expect(result).toEqual({ artefactId: existingArtefactId, isUpdate: true });
    expect(prisma.artefact.findFirst).toHaveBeenCalledWith({
      where: {
        locationId: artefactData.locationId,
        listTypeId: artefactData.listTypeId,
        contentDate: artefactData.contentDate,
        language: artefactData.language,
        provenance: artefactData.provenance
      }
    });
    expect(prisma.artefact.update).toHaveBeenCalledTimes(1);
    expect(prisma.artefact.update).toHaveBeenCalledWith({
      where: { artefactId: existingArtefactId },
      data: {
        sensitivity: artefactData.sensitivity,
        displayFrom: artefactData.displayFrom,
        displayTo: artefactData.displayTo,
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD",
        lastReceivedDate: expect.any(Date),
        supersededCount: {
          increment: 1
        }
      }
    });
    expect(prisma.artefact.create).not.toHaveBeenCalled();
  });

  it("should create an artefact with PRIVATE sensitivity", async () => {
    const artefactData = {
      artefactId: "550e8400-e29b-41d4-a716-446655440001",
      locationId: "2",
      listTypeId: 1,
      contentDate: new Date("2025-11-15"),
      sensitivity: "PRIVATE",
      language: "WELSH",
      displayFrom: new Date("2025-11-10"),
      displayTo: new Date("2025-11-20"),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD"
    };

    vi.mocked(prisma.artefact.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.artefact.create).mockResolvedValue({
      artefactId: artefactData.artefactId,
      locationId: artefactData.locationId,
      listTypeId: artefactData.listTypeId,
      contentDate: artefactData.contentDate,
      sensitivity: artefactData.sensitivity,
      language: artefactData.language,
      displayFrom: artefactData.displayFrom,
      displayTo: artefactData.displayTo,
      lastReceivedDate: new Date(),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0
    } as any);

    await createArtefact(artefactData as any);

    expect(prisma.artefact.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sensitivity: "PRIVATE"
      })
    });
  });

  it("should create an artefact with BILINGUAL language", async () => {
    const artefactData = {
      artefactId: "550e8400-e29b-41d4-a716-446655440002",
      locationId: "3",
      listTypeId: 2,
      contentDate: new Date("2025-12-01"),
      sensitivity: "PUBLIC",
      language: "BILINGUAL",
      displayFrom: new Date("2025-11-25"),
      displayTo: new Date("2025-12-05"),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD"
    };

    vi.mocked(prisma.artefact.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.artefact.create).mockResolvedValue({
      artefactId: artefactData.artefactId,
      locationId: artefactData.locationId,
      listTypeId: artefactData.listTypeId,
      contentDate: artefactData.contentDate,
      sensitivity: artefactData.sensitivity,
      language: artefactData.language,
      displayFrom: artefactData.displayFrom,
      displayTo: artefactData.displayTo,
      lastReceivedDate: new Date(),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0
    } as any);

    await createArtefact(artefactData as any);

    expect(prisma.artefact.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        language: "BILINGUAL"
      })
    });
  });

  it("should handle database errors", async () => {
    const artefactData = {
      artefactId: "550e8400-e29b-41d4-a716-446655440003",
      locationId: "4",
      listTypeId: 3,
      contentDate: new Date("2025-10-25"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-22"),
      displayTo: new Date("2025-10-28"),
      lastReceivedDate: new Date(),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD"
    };

    vi.mocked(prisma.artefact.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.artefact.create).mockRejectedValue(new Error("Database connection error"));

    await expect(createArtefact(artefactData as any)).rejects.toThrow("Database connection error");
  });

  it("should create an artefact with different list type IDs", async () => {
    const listTypeIds = [1, 2, 3, 4, 5, 6, 7];

    for (const listTypeId of listTypeIds) {
      vi.clearAllMocks();

      const artefactData = {
        artefactId: `550e8400-e29b-41d4-a716-44665544000${listTypeId}`,
        locationId: "1",
        listTypeId,
        contentDate: new Date("2025-10-23"),
        sensitivity: "PUBLIC",
        language: "ENGLISH",
        displayFrom: new Date("2025-10-20"),
        displayTo: new Date("2025-10-30"),
        lastReceivedDate: new Date(),
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD"
      };

      vi.mocked(prisma.artefact.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.artefact.create).mockResolvedValue({
        artefactId: artefactData.artefactId,
        locationId: artefactData.locationId,
        listTypeId: artefactData.listTypeId,
        contentDate: artefactData.contentDate,
        sensitivity: artefactData.sensitivity,
        language: artefactData.language,
        displayFrom: artefactData.displayFrom,
        displayTo: artefactData.displayTo,
        lastReceivedDate: new Date(),
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD",
        supersededCount: 0
      } as any);

      await createArtefact(artefactData as any);

      expect(prisma.artefact.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          listTypeId
        })
      });
    }
  });

  it("should preserve date values exactly as provided", async () => {
    const contentDate = new Date("2025-10-23T00:00:00.000Z");
    const displayFrom = new Date("2025-10-20T00:00:00.000Z");
    const displayTo = new Date("2025-10-30T23:59:59.999Z");

    const artefactData = {
      artefactId: "550e8400-e29b-41d4-a716-446655440010",
      locationId: "1",
      listTypeId: 6,
      type: "LIST",
      contentDate,
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom,
      displayTo,
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD"
    };

    vi.mocked(prisma.artefact.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.artefact.create).mockResolvedValue({
      artefactId: artefactData.artefactId,
      locationId: artefactData.locationId,
      listTypeId: artefactData.listTypeId,
      contentDate: artefactData.contentDate,
      sensitivity: artefactData.sensitivity,
      language: artefactData.language,
      displayFrom: artefactData.displayFrom,
      displayTo: artefactData.displayTo,
      lastReceivedDate: new Date(),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0
    } as any);

    await createArtefact(artefactData as any);

    expect(prisma.artefact.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        artefactId: artefactData.artefactId,
        type: "LIST",
        locationId: artefactData.locationId,
        listTypeId: artefactData.listTypeId,
        contentDate,
        sensitivity: artefactData.sensitivity,
        language: artefactData.language,
        displayFrom,
        displayTo,
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD"
      })
    });
  });

  it("should supersede an existing artefact when all five key values including provenance match", async () => {
    // Arrange
    const artefactData = {
      artefactId: "550e8400-e29b-41d4-a716-446655440010",
      type: "LIST",
      locationId: "1",
      listTypeId: 6,
      contentDate: new Date("2025-10-23"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: null,
      displayTo: null,
      isFlatFile: false,
      provenance: "SNL"
    };
    vi.mocked(prisma.artefact.findFirst).mockResolvedValue({ artefactId: "existing-id", provenance: "SNL" } as any);
    vi.mocked(prisma.artefact.update).mockResolvedValue({ artefactId: "existing-id" } as any);

    // Act
    const result = await createArtefact(artefactData as any);

    // Assert
    expect(result).toEqual({ artefactId: "existing-id", isUpdate: true });
    expect(prisma.artefact.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ supersededCount: { increment: 1 } }) }));
    expect(prisma.artefact.create).not.toHaveBeenCalled();
  });

  it("should create a new artefact rather than supersede when only the provenance differs", async () => {
    // Arrange
    const artefactData = {
      artefactId: "550e8400-e29b-41d4-a716-446655440011",
      type: "LIST",
      locationId: "1",
      listTypeId: 6,
      contentDate: new Date("2025-10-23"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: null,
      displayTo: null,
      isFlatFile: false,
      provenance: "PDDA"
    };
    // The provenance filter means the MANUAL_UPLOAD row for the same court/date/list type/language is not matched.
    vi.mocked(prisma.artefact.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.artefact.create).mockResolvedValue({ artefactId: artefactData.artefactId } as any);

    // Act
    const result = await createArtefact(artefactData as any);

    // Assert
    expect(prisma.artefact.findFirst).toHaveBeenCalledWith({ where: expect.objectContaining({ provenance: "PDDA" }) });
    expect(result).toEqual({ artefactId: artefactData.artefactId, isUpdate: false });
    expect(prisma.artefact.update).not.toHaveBeenCalled();
  });

  it("should persist null display dates", async () => {
    // Arrange
    const artefactData = {
      artefactId: "550e8400-e29b-41d4-a716-446655440012",
      type: "LIST",
      locationId: "1",
      listTypeId: 6,
      contentDate: new Date("2025-10-23"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: null,
      displayTo: null,
      isFlatFile: false,
      provenance: "SNL"
    };
    vi.mocked(prisma.artefact.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.artefact.create).mockResolvedValue({ artefactId: artefactData.artefactId } as any);

    // Act
    await createArtefact(artefactData as any);

    // Assert
    expect(prisma.artefact.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ displayFrom: null, displayTo: null })
    });
  });
});

describe("createArtefact derived file cleanup", () => {
  const artefactData = {
    artefactId: "550e8400-e29b-41d4-a716-446655440000",
    type: "LIST",
    locationId: "1",
    listTypeId: 999,
    contentDate: new Date("2025-10-23"),
    sensitivity: "PUBLIC",
    language: "ENGLISH",
    displayFrom: new Date("2025-10-20"),
    displayTo: new Date("2025-10-30"),
    isFlatFile: true,
    provenance: "MANUAL_UPLOAD"
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should delete the derived PDF and Excel files when an existing artefact is superseded", async () => {
    // Arrange
    const { deleteBlob } = await import("@hmcts/azure-blob");
    vi.mocked(prisma.artefact.findFirst).mockResolvedValue({ artefactId: "existing-artefact-id" } as any);
    vi.mocked(prisma.artefact.update).mockResolvedValue({ artefactId: "existing-artefact-id" } as any);

    // Act
    const result = await createArtefact(artefactData as any);

    // Assert
    expect(result).toEqual({ artefactId: "existing-artefact-id", isUpdate: true });
    expect(deleteBlob).toHaveBeenCalledTimes(2);
    expect(deleteBlob).toHaveBeenCalledWith("existing-artefact-id.pdf", "publications");
    expect(deleteBlob).toHaveBeenCalledWith("existing-artefact-id.xlsx", "publications");
  });

  it("should not delete the uploaded artefact blob when an existing artefact is superseded", async () => {
    // Arrange
    const { deleteBlob } = await import("@hmcts/azure-blob");
    vi.mocked(prisma.artefact.findFirst).mockResolvedValue({ artefactId: "existing-artefact-id" } as any);
    vi.mocked(prisma.artefact.update).mockResolvedValue({ artefactId: "existing-artefact-id" } as any);

    // Act
    await createArtefact(artefactData as any);

    // Assert
    expect(deleteBlob).not.toHaveBeenCalledWith(expect.anything(), "artefact");
  });

  it("should not delete any files when a new artefact is created", async () => {
    // Arrange
    const { deleteBlob } = await import("@hmcts/azure-blob");
    vi.mocked(prisma.artefact.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.artefact.create).mockResolvedValue({ artefactId: artefactData.artefactId } as any);

    // Act
    await createArtefact(artefactData as any);

    // Assert
    expect(deleteBlob).not.toHaveBeenCalled();
  });

  it("should still complete the update when deleting a derived file fails", async () => {
    // Arrange
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { deleteBlob } = await import("@hmcts/azure-blob");
    vi.mocked(prisma.artefact.findFirst).mockResolvedValue({ artefactId: "existing-artefact-id" } as any);
    vi.mocked(prisma.artefact.update).mockResolvedValue({ artefactId: "existing-artefact-id" } as any);
    vi.mocked(deleteBlob).mockRejectedValueOnce(new Error("Storage unavailable"));

    // Act
    const result = await createArtefact(artefactData as any);

    // Assert
    expect(result).toEqual({ artefactId: "existing-artefact-id", isUpdate: true });
    expect(consoleErrorSpy).toHaveBeenCalledWith("Failed to delete PDF blob for artefact existing-artefact-id:", expect.any(Error));

    consoleErrorSpy.mockRestore();
  });
});

describe("getArtefactsByLocation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return artefacts for a given location", async () => {
    const mockArtefacts = [
      {
        artefactId: "550e8400-e29b-41d4-a716-446655440000",
        locationId: "123",
        listTypeId: 1,
        contentDate: new Date("2025-10-25"),
        sensitivity: "PUBLIC",
        language: "ENGLISH",
        displayFrom: new Date("2025-10-20"),
        displayTo: new Date("2025-10-30"),
        lastReceivedDate: new Date(),
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD",
        supersededCount: 0
      },
      {
        artefactId: "550e8400-e29b-41d4-a716-446655440001",
        locationId: "123",
        listTypeId: 2,
        contentDate: new Date("2025-10-24"),
        sensitivity: "PRIVATE",
        language: "WELSH",
        displayFrom: new Date("2025-10-22"),
        displayTo: new Date("2025-10-28"),
        lastReceivedDate: new Date(),
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD",
        supersededCount: 0
      }
    ] as any;

    vi.mocked(prisma.artefact.findMany).mockResolvedValue(mockArtefacts);

    const result = await getArtefactsByLocation("123");

    expect(prisma.artefact.findMany).toHaveBeenCalledWith({
      where: { locationId: "123" },
      orderBy: { contentDate: "desc" },
      select: {
        artefactId: true,
        type: true,
        locationId: true,
        listTypeId: true,
        contentDate: true,
        sensitivity: true,
        language: true,
        displayFrom: true,
        displayTo: true,
        lastReceivedDate: true,
        isFlatFile: true,
        provenance: true
      }
    });
    expect(result).toHaveLength(2);
    expect(result[0].artefactId).toBe("550e8400-e29b-41d4-a716-446655440000");
    expect(result[1].artefactId).toBe("550e8400-e29b-41d4-a716-446655440001");
  });

  it("should return empty array when no artefacts found", async () => {
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([]);

    const result = await getArtefactsByLocation("999");

    expect(result).toEqual([]);
  });
});

describe("getArtefactsByIds", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return artefacts by their IDs", async () => {
    const mockArtefacts = [
      {
        artefactId: "550e8400-e29b-41d4-a716-446655440000",
        locationId: "123",
        listTypeId: 1,
        contentDate: new Date("2025-10-25"),
        sensitivity: "PUBLIC",
        language: "ENGLISH",
        displayFrom: new Date("2025-10-20"),
        displayTo: new Date("2025-10-30"),
        lastReceivedDate: new Date(),
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD",
        supersededCount: 0
      }
    ] as any;

    vi.mocked(prisma.artefact.findMany).mockResolvedValue(mockArtefacts);

    const result = await getArtefactsByIds(["550e8400-e29b-41d4-a716-446655440000"]);

    expect(prisma.artefact.findMany).toHaveBeenCalledWith({
      where: {
        artefactId: {
          in: ["550e8400-e29b-41d4-a716-446655440000"]
        }
      },
      select: {
        artefactId: true,
        type: true,
        locationId: true,
        listTypeId: true,
        contentDate: true,
        sensitivity: true,
        language: true,
        displayFrom: true,
        displayTo: true,
        lastReceivedDate: true,
        isFlatFile: true,
        provenance: true,
        sourceArtefactId: true
      }
    });
    expect(result).toHaveLength(1);
    expect(result[0].artefactId).toBe("550e8400-e29b-41d4-a716-446655440000");
  });

  it("should return multiple artefacts by their IDs", async () => {
    const mockArtefacts = [
      {
        artefactId: "550e8400-e29b-41d4-a716-446655440000",
        locationId: "123",
        listTypeId: 1,
        contentDate: new Date("2025-10-25"),
        sensitivity: "PUBLIC",
        language: "ENGLISH",
        displayFrom: new Date("2025-10-20"),
        displayTo: new Date("2025-10-30"),
        lastReceivedDate: new Date(),
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD",
        supersededCount: 0
      },
      {
        artefactId: "550e8400-e29b-41d4-a716-446655440001",
        locationId: "456",
        listTypeId: 2,
        contentDate: new Date("2025-10-24"),
        sensitivity: "PRIVATE",
        language: "WELSH",
        displayFrom: new Date("2025-10-22"),
        displayTo: new Date("2025-10-28"),
        lastReceivedDate: new Date(),
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD",
        supersededCount: 0
      }
    ] as any;

    vi.mocked(prisma.artefact.findMany).mockResolvedValue(mockArtefacts);

    const result = await getArtefactsByIds(["550e8400-e29b-41d4-a716-446655440000", "550e8400-e29b-41d4-a716-446655440001"]);

    expect(result).toHaveLength(2);
  });

  it("should return empty array when no matching IDs found", async () => {
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([]);

    const result = await getArtefactsByIds(["non-existent-id"]);

    expect(result).toEqual([]);
  });
});

describe("deleteArtefacts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should delete artefacts by their IDs — new-style blob (no extension) and legacy blob with extension", async () => {
    const { deleteBlob } = await import("@hmcts/azure-blob");
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([
      { artefactId: "550e8400-e29b-41d4-a716-446655440000", sourceArtefactId: "upload.json" },
      { artefactId: "550e8400-e29b-41d4-a716-446655440001", sourceArtefactId: null }
    ] as any);
    vi.mocked(prisma.artefact.deleteMany).mockResolvedValue({ count: 2 });

    await deleteArtefacts(["550e8400-e29b-41d4-a716-446655440000", "550e8400-e29b-41d4-a716-446655440001"]);

    expect(prisma.artefact.deleteMany).toHaveBeenCalledWith({
      where: {
        artefactId: {
          in: ["550e8400-e29b-41d4-a716-446655440000", "550e8400-e29b-41d4-a716-446655440001"]
        }
      }
    });
    // New-style (no extension)
    expect(deleteBlob).toHaveBeenCalledWith("550e8400-e29b-41d4-a716-446655440000", "artefact");
    expect(deleteBlob).toHaveBeenCalledWith("550e8400-e29b-41d4-a716-446655440001", "artefact");
    // Legacy backward-compat (with extension)
    expect(deleteBlob).toHaveBeenCalledWith("550e8400-e29b-41d4-a716-446655440000.json", "artefact");
    expect(deleteBlob).toHaveBeenCalledWith("550e8400-e29b-41d4-a716-446655440001.pdf", "artefact");
    // Publications blob
    expect(deleteBlob).toHaveBeenCalledWith("550e8400-e29b-41d4-a716-446655440000.pdf", "publications");
    expect(deleteBlob).toHaveBeenCalledWith("550e8400-e29b-41d4-a716-446655440001.pdf", "publications");
    expect(deleteBlob).toHaveBeenCalledWith("550e8400-e29b-41d4-a716-446655440000.xlsx", "publications");
    expect(deleteBlob).toHaveBeenCalledWith("550e8400-e29b-41d4-a716-446655440001.xlsx", "publications");
  });

  it("should track each blob deletion so shutdown waits for it", async () => {
    // Arrange
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([
      { artefactId: "550e8400-e29b-41d4-a716-446655440000", sourceArtefactId: "upload.json" },
      { artefactId: "550e8400-e29b-41d4-a716-446655440001", sourceArtefactId: null }
    ] as any);
    vi.mocked(prisma.artefact.deleteMany).mockResolvedValue({ count: 2 });

    // Act
    await deleteArtefacts(["550e8400-e29b-41d4-a716-446655440000", "550e8400-e29b-41d4-a716-446655440001"]);

    // Assert
    expect(trackBackgroundTask).toHaveBeenCalledTimes(2);
    expect(trackBackgroundTask).toHaveBeenCalledWith(expect.any(Promise), "deleteArtefactBlobs artefactId=550e8400-e29b-41d4-a716-446655440000");
    expect(trackBackgroundTask).toHaveBeenCalledWith(expect.any(Promise), "deleteArtefactBlobs artefactId=550e8400-e29b-41d4-a716-446655440001");
  });

  it("should delete both new-style and legacy blobs for flat file names", async () => {
    const { deleteBlob } = await import("@hmcts/azure-blob");
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([
      { artefactId: "550e8400-e29b-41d4-a716-446655440000", sourceArtefactId: "civil-daily-cause-list.pdf" }
    ] as any);
    vi.mocked(prisma.artefact.deleteMany).mockResolvedValue({ count: 1 });

    await deleteArtefacts(["550e8400-e29b-41d4-a716-446655440000"]);

    expect(deleteBlob).toHaveBeenCalledWith("550e8400-e29b-41d4-a716-446655440000", "artefact");
    expect(deleteBlob).toHaveBeenCalledWith("550e8400-e29b-41d4-a716-446655440000.pdf", "artefact");
  });

  it("should delete single artefact", async () => {
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([{ artefactId: "550e8400-e29b-41d4-a716-446655440000", sourceArtefactId: "upload.json" }] as any);
    vi.mocked(prisma.artefact.deleteMany).mockResolvedValue({ count: 1 });

    await deleteArtefacts(["550e8400-e29b-41d4-a716-446655440000"]);

    expect(prisma.artefact.deleteMany).toHaveBeenCalledWith({
      where: {
        artefactId: {
          in: ["550e8400-e29b-41d4-a716-446655440000"]
        }
      }
    });
  });

  it("should handle empty array", async () => {
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([]);
    vi.mocked(prisma.artefact.deleteMany).mockResolvedValue({ count: 0 });

    await deleteArtefacts([]);

    expect(prisma.artefact.deleteMany).toHaveBeenCalledWith({
      where: {
        artefactId: {
          in: []
        }
      }
    });
  });

  it("should delete the database rows and log without throwing when blob deletion fails", async () => {
    // Arrange
    const { deleteBlob } = await import("@hmcts/azure-blob");
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([{ artefactId: "550e8400-e29b-41d4-a716-446655440000", sourceArtefactId: null }] as any);
    vi.mocked(prisma.artefact.deleteMany).mockResolvedValue({ count: 1 });
    vi.mocked(deleteBlob).mockRejectedValueOnce(new Error("Storage unavailable"));

    // Act
    await deleteArtefacts(["550e8400-e29b-41d4-a716-446655440000"]);
    await vi.waitFor(() => expect(consoleErrorSpy).toHaveBeenCalled());

    // Assert
    expect(prisma.artefact.deleteMany).toHaveBeenCalledWith({ where: { artefactId: { in: ["550e8400-e29b-41d4-a716-446655440000"] } } });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Failed to delete blobs for artefact 550e8400-e29b-41d4-a716-446655440000: artefact/550e8400-e29b-41d4-a716-446655440000 (Storage unavailable)"
    );
    consoleErrorSpy.mockRestore();
  });
});

describe("deleteArtefactBlobs", () => {
  const ARTEFACT_ID = "550e8400-e29b-41d4-a716-446655440000";

  beforeEach(async () => {
    vi.clearAllMocks();
    const { deleteBlob } = await import("@hmcts/azure-blob");
    vi.mocked(deleteBlob).mockResolvedValue(undefined);
  });

  it("should delete the payload, legacy payload, PDF and Excel blobs from their containers", async () => {
    // Arrange
    const { deleteBlob } = await import("@hmcts/azure-blob");

    // Act
    await deleteArtefactBlobs(ARTEFACT_ID, "upload.json");

    // Assert
    expect(deleteBlob).toHaveBeenCalledTimes(4);
    expect(deleteBlob).toHaveBeenCalledWith(ARTEFACT_ID, "artefact");
    expect(deleteBlob).toHaveBeenCalledWith(`${ARTEFACT_ID}.json`, "artefact");
    expect(deleteBlob).toHaveBeenCalledWith(`${ARTEFACT_ID}.pdf`, "publications");
    expect(deleteBlob).toHaveBeenCalledWith(`${ARTEFACT_ID}.xlsx`, "publications");
  });

  it("should use the .pdf legacy extension when sourceArtefactId is null", async () => {
    // Arrange
    const { deleteBlob } = await import("@hmcts/azure-blob");

    // Act
    await deleteArtefactBlobs(ARTEFACT_ID, null);

    // Assert
    expect(deleteBlob).toHaveBeenCalledWith(`${ARTEFACT_ID}.pdf`, "artefact");
  });

  it("should use the .pdf legacy extension when sourceArtefactId has no extension", async () => {
    // Arrange
    const { deleteBlob } = await import("@hmcts/azure-blob");

    // Act
    await deleteArtefactBlobs(ARTEFACT_ID, "upload");

    // Assert
    expect(deleteBlob).toHaveBeenCalledWith(`${ARTEFACT_ID}.pdf`, "artefact");
  });

  it("should resolve when every blob delete resolves", async () => {
    // Act
    const result = deleteArtefactBlobs(ARTEFACT_ID, null);

    // Assert
    await expect(result).resolves.toBeUndefined();
  });

  it("should attempt all four deletes and reject listing every failed blob", async () => {
    // Arrange
    const { deleteBlob } = await import("@hmcts/azure-blob");
    vi.mocked(deleteBlob)
      .mockRejectedValueOnce(new Error("Timeout"))
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce("Forbidden");

    // Act
    const result = deleteArtefactBlobs(ARTEFACT_ID, null);

    // Assert
    await expect(result).rejects.toThrow(
      `Failed to delete blobs for artefact ${ARTEFACT_ID}: artefact/${ARTEFACT_ID} (Timeout), publications/${ARTEFACT_ID}.xlsx (Forbidden)`
    );
    expect(deleteBlob).toHaveBeenCalledTimes(4);
  });
});

describe("deleteArtefactsByLocationId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should delete all artefacts for a location and return the count", async () => {
    vi.mocked(prisma.artefact.findMany).mockResolvedValueOnce([
      { artefactId: "550e8400-e29b-41d4-a716-446655440000" },
      { artefactId: "550e8400-e29b-41d4-a716-446655440001" }
    ] as any);
    // Second findMany call inside deleteArtefacts (fetches sourceArtefactId)
    vi.mocked(prisma.artefact.findMany).mockResolvedValueOnce([
      { artefactId: "550e8400-e29b-41d4-a716-446655440000", sourceArtefactId: null },
      { artefactId: "550e8400-e29b-41d4-a716-446655440001", sourceArtefactId: null }
    ] as any);
    vi.mocked(prisma.artefact.deleteMany).mockResolvedValue({ count: 2 });

    const result = await deleteArtefactsByLocationId("123");

    expect(prisma.artefact.deleteMany).toHaveBeenCalledWith({
      where: { artefactId: { in: ["550e8400-e29b-41d4-a716-446655440000", "550e8400-e29b-41d4-a716-446655440001"] } }
    });
    expect(result).toBe(2);
  });

  it("should be a no-op when the location has no artefacts", async () => {
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([] as any);

    const result = await deleteArtefactsByLocationId("999");

    expect(prisma.artefact.deleteMany).not.toHaveBeenCalled();
    expect(result).toBe(0);
  });
});

describe("updateSourceArtefactId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should update sourceArtefactId for an artefact", async () => {
    // Arrange
    vi.mocked(prisma.artefact.update).mockResolvedValue({} as any);
    const artefactId = "550e8400-e29b-41d4-a716-446655440000";
    const sourceArtefactId = "civil-daily-cause-list.pdf";

    // Act
    await updateSourceArtefactId(artefactId, sourceArtefactId);

    // Assert
    expect(prisma.artefact.update).toHaveBeenCalledWith({
      where: { artefactId },
      data: { sourceArtefactId }
    });
  });

  it("should store the provided string value", async () => {
    // Arrange
    vi.mocked(prisma.artefact.update).mockResolvedValue({} as any);
    const artefactId = "550e8400-e29b-41d4-a716-446655440000";

    // Act
    await updateSourceArtefactId(artefactId, "upload.json");

    // Assert
    expect(prisma.artefact.update).toHaveBeenCalledWith({
      where: { artefactId },
      data: { sourceArtefactId: "upload.json" }
    });
  });

  it("should store null when no source_artefact_id is provided", async () => {
    // Arrange
    vi.mocked(prisma.artefact.update).mockResolvedValue({} as any);
    const artefactId = "550e8400-e29b-41d4-a716-446655440000";

    // Act
    await updateSourceArtefactId(artefactId, null);

    // Assert
    expect(prisma.artefact.update).toHaveBeenCalledWith({
      where: { artefactId },
      data: { sourceArtefactId: null }
    });
  });
});

describe("getArtefactById", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return artefact when found", async () => {
    const mockArtefact = {
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      locationId: "123",
      listTypeId: 1,
      listType: { name: "CIVIL_DAILY_CAUSE_LIST" },
      contentDate: new Date("2025-10-25"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-20"),
      displayTo: new Date("2025-10-30"),
      lastReceivedDate: new Date(),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0
    } as any;

    vi.mocked(prisma.artefact.findFirst).mockResolvedValue({ ...mockArtefact, listType: { name: "CIVIL_DAILY_CAUSE_LIST" } } as any);

    const result = await getArtefactById("550e8400-e29b-41d4-a716-446655440000");

    expect(prisma.artefact.findFirst).toHaveBeenCalledWith({
      where: { artefactId: "550e8400-e29b-41d4-a716-446655440000", listType: { isHidden: false } },
      select: {
        artefactId: true,
        type: true,
        locationId: true,
        listTypeId: true,
        listType: { select: { name: true } },
        contentDate: true,
        sensitivity: true,
        language: true,
        displayFrom: true,
        displayTo: true,
        lastReceivedDate: true,
        isFlatFile: true,
        provenance: true,
        supersededCount: true
      }
    });
    expect(result).toEqual({
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      locationId: "123",
      listTypeId: 1,
      listTypeName: "CIVIL_DAILY_CAUSE_LIST",
      contentDate: mockArtefact.contentDate,
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: mockArtefact.displayFrom,
      displayTo: mockArtefact.displayTo,
      lastReceivedDate: mockArtefact.lastReceivedDate,
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0
    });
  });

  it("should return null when the artefact's list type is hidden", async () => {
    // Arrange
    vi.mocked(prisma.artefact.findFirst).mockResolvedValue(null);

    // Act
    const result = await getArtefactById("hidden-artefact-id");

    // Assert
    expect(prisma.artefact.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { artefactId: "hidden-artefact-id", listType: { isHidden: false } } })
    );
    expect(result).toBeNull();
  });

  it("should return null when artefact not found", async () => {
    vi.mocked(prisma.artefact.findFirst).mockResolvedValue(null);

    const result = await getArtefactById("non-existent-id");

    expect(prisma.artefact.findFirst).toHaveBeenCalledWith({
      where: { artefactId: "non-existent-id", listType: { isHidden: false } },
      select: {
        artefactId: true,
        type: true,
        locationId: true,
        listTypeId: true,
        listType: { select: { name: true } },
        contentDate: true,
        sensitivity: true,
        language: true,
        displayFrom: true,
        displayTo: true,
        lastReceivedDate: true,
        isFlatFile: true,
        provenance: true,
        supersededCount: true
      }
    });
    expect(result).toBeNull();
  });

  it("should map database fields correctly", async () => {
    const mockArtefact = {
      artefactId: "550e8400-e29b-41d4-a716-446655440001",
      locationId: "456",
      listTypeId: 2,
      listType: { name: "FAMILY_DAILY_CAUSE_LIST" },
      contentDate: new Date("2025-11-15"),
      sensitivity: "PRIVATE",
      language: "WELSH",
      displayFrom: new Date("2025-11-10"),
      displayTo: new Date("2025-11-20"),
      lastReceivedDate: new Date(),
      isFlatFile: false,
      provenance: "API",
      supersededCount: 5
    } as any;

    vi.mocked(prisma.artefact.findFirst).mockResolvedValue({ ...mockArtefact, listType: { name: "FAMILY_DAILY_CAUSE_LIST" } } as any);

    const result = await getArtefactById("550e8400-e29b-41d4-a716-446655440001");

    expect(result).toEqual({
      artefactId: "550e8400-e29b-41d4-a716-446655440001",
      locationId: "456",
      listTypeId: 2,
      listTypeName: "FAMILY_DAILY_CAUSE_LIST",
      contentDate: mockArtefact.contentDate,
      sensitivity: "PRIVATE",
      language: "WELSH",
      displayFrom: mockArtefact.displayFrom,
      displayTo: mockArtefact.displayTo,
      lastReceivedDate: mockArtefact.lastReceivedDate,
      isFlatFile: false,
      provenance: "API",
      supersededCount: 5
    });
  });
});

describe("isListTypeHidden", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return true when the list type is hidden", async () => {
    // Arrange
    vi.mocked(prisma.listType.findUnique).mockResolvedValue({ isHidden: true } as any);

    // Act
    const result = await isListTypeHidden(7);

    // Assert
    expect(prisma.listType.findUnique).toHaveBeenCalledWith({ where: { id: 7 }, select: { isHidden: true } });
    expect(result).toBe(true);
  });

  it("should return false when the list type is visible", async () => {
    // Arrange
    vi.mocked(prisma.listType.findUnique).mockResolvedValue({ isHidden: false } as any);

    // Act
    const result = await isListTypeHidden(7);

    // Assert
    expect(result).toBe(false);
  });

  it("should return false when the list type does not exist", async () => {
    // Arrange
    vi.mocked(prisma.listType.findUnique).mockResolvedValue(null);

    // Act
    const result = await isListTypeHidden(7);

    // Assert
    expect(result).toBe(false);
  });
});

describe("getArtefactSummariesByLocation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return artefact summaries for a given location", async () => {
    const mockArtefacts = [
      {
        artefactId: "550e8400-e29b-41d4-a716-446655440000",
        displayFrom: new Date("2025-10-20T10:00:00.000Z"),
        displayTo: new Date("2025-10-30T16:00:00.000Z"),
        isFlatFile: false,
        listType: {
          friendlyName: "Civil Daily Cause List"
        }
      },
      {
        artefactId: "550e8400-e29b-41d4-a716-446655440001",
        displayFrom: new Date("2025-10-22T09:00:00.000Z"),
        displayTo: new Date("2025-10-28T17:00:00.000Z"),
        isFlatFile: true,
        listType: {
          friendlyName: "Family Daily Cause List"
        }
      }
    ] as any;

    vi.mocked(prisma.artefact.findMany).mockResolvedValue(mockArtefacts);

    const result = await getArtefactSummariesByLocation("123");

    expect(prisma.artefact.findMany).toHaveBeenCalledWith({
      where: { locationId: "123" },
      orderBy: { displayFrom: "desc" },
      select: {
        artefactId: true,
        displayFrom: true,
        displayTo: true,
        isFlatFile: true,
        listType: {
          select: {
            friendlyName: true
          }
        }
      }
    });
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      listType: "Civil Daily Cause List",
      displayFrom: "2025-10-20T10:00:00.000Z",
      displayTo: "2025-10-30T16:00:00.000Z",
      isFlatFile: false
    });
    expect(result[1]).toEqual({
      artefactId: "550e8400-e29b-41d4-a716-446655440001",
      listType: "Family Daily Cause List",
      displayFrom: "2025-10-22T09:00:00.000Z",
      displayTo: "2025-10-28T17:00:00.000Z",
      isFlatFile: true
    });
  });

  it("should return Unknown for list type when not found", async () => {
    const mockArtefacts = [
      {
        artefactId: "550e8400-e29b-41d4-a716-446655440000",
        locationId: "123",
        listTypeId: 999,
        contentDate: new Date("2025-10-25"),
        sensitivity: "PUBLIC",
        language: "ENGLISH",
        displayFrom: new Date("2025-10-20T10:00:00.000Z"),
        displayTo: new Date("2025-10-30T16:00:00.000Z"),
        lastReceivedDate: new Date(),
        isFlatFile: false,
        provenance: "MANUAL_UPLOAD",
        supersededCount: 0
      }
    ] as any;

    vi.mocked(prisma.artefact.findMany).mockResolvedValue(mockArtefacts);
    vi.mocked(prisma.listType.findMany).mockResolvedValue([]);

    const result = await getArtefactSummariesByLocation("123");

    expect(result[0].listType).toBe("Unknown");
  });

  it("should return empty array when no artefacts found", async () => {
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([]);

    const result = await getArtefactSummariesByLocation("999");

    expect(result).toEqual([]);
  });
});

describe("getArtefactMetadata", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return artefact metadata with location and list type details", async () => {
    const mockArtefact = {
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      locationId: "123",
      listTypeId: 1,
      contentDate: new Date("2025-10-25T00:00:00.000Z"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-20T10:00:00.000Z"),
      displayTo: new Date("2025-10-30T16:00:00.000Z"),
      isFlatFile: false,
      provenance: "MANUAL_UPLOAD",
      sourceArtefactId: "civil-daily-cause-list.json",
      listType: {
        friendlyName: "Civil Daily Cause List"
      }
    } as any;

    const mockLocation = {
      locationId: 123,
      name: "Test Court",
      welshName: "Llys Prawf",
      regions: [1],
      subJurisdictions: [1]
    };

    vi.mocked(prisma.artefact.findUnique).mockResolvedValue(mockArtefact);
    vi.mocked(getLocationById).mockResolvedValue(mockLocation);

    const result = await getArtefactMetadata("550e8400-e29b-41d4-a716-446655440000");

    expect(prisma.artefact.findUnique).toHaveBeenCalledWith({
      where: { artefactId: "550e8400-e29b-41d4-a716-446655440000" },
      select: {
        artefactId: true,
        locationId: true,
        listTypeId: true,
        contentDate: true,
        sensitivity: true,
        language: true,
        displayFrom: true,
        displayTo: true,
        isFlatFile: true,
        provenance: true,
        sourceArtefactId: true,
        listType: {
          select: {
            friendlyName: true
          }
        }
      }
    });
    expect(getLocationById).toHaveBeenCalledWith(123);
    expect(result).toEqual({
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      locationId: "123",
      locationName: "Test Court",
      publicationType: "JSON",
      listType: "Civil Daily Cause List",
      provenance: "Manual Upload",
      language: "ENGLISH",
      sensitivity: "PUBLIC",
      contentDate: "2025-10-25T00:00:00.000Z",
      displayFrom: "2025-10-20T10:00:00.000Z",
      displayTo: "2025-10-30T16:00:00.000Z"
    });
  });

  it("should return Flat File for publication type when isFlatFile is true", async () => {
    const mockArtefact = {
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      locationId: "123",
      listTypeId: 1,
      contentDate: new Date("2025-10-25T00:00:00.000Z"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-20T10:00:00.000Z"),
      displayTo: new Date("2025-10-30T16:00:00.000Z"),
      lastReceivedDate: new Date(),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0
    } as any;

    const mockLocation = {
      locationId: 123,
      name: "Test Court",
      welshName: "Llys Prawf",
      regions: [1],
      subJurisdictions: [1]
    };

    const mockListType = {
      id: 1,
      friendlyName: "Civil Daily Cause List"
    } as any;

    vi.mocked(prisma.artefact.findUnique).mockResolvedValue(mockArtefact);
    vi.mocked(prisma.listType.findUnique).mockResolvedValue(mockListType);
    vi.mocked(getLocationById).mockResolvedValue(mockLocation);

    const result = await getArtefactMetadata("550e8400-e29b-41d4-a716-446655440000");

    expect(result?.publicationType).toBe("Flat File");
  });

  describe("publication type", () => {
    const baseArtefact = {
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      locationId: "123",
      listTypeId: 999,
      contentDate: new Date("2025-10-25T00:00:00.000Z"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-20T10:00:00.000Z"),
      displayTo: new Date("2025-10-30T16:00:00.000Z"),
      isFlatFile: false,
      provenance: "MANUAL_UPLOAD",
      sourceArtefactId: null,
      listType: { friendlyName: "CST Weekly Hearing List" }
    };

    it.each([
      { description: "a flat file with an .xlsx source", isFlatFile: true, provenance: "MANUAL_UPLOAD", sourceArtefactId: "list.xlsx", expected: "Flat File" },
      {
        description: "a manual upload with an .xlsx source",
        isFlatFile: false,
        provenance: "MANUAL_UPLOAD",
        sourceArtefactId: "cstWeeklyHearingList.xlsx",
        expected: "Excel"
      },
      {
        description: "a manual upload with an upper-case .XLSX source",
        isFlatFile: false,
        provenance: "MANUAL_UPLOAD",
        sourceArtefactId: "LIST.XLSX",
        expected: "Excel"
      },
      { description: "a manual upload with a .json source", isFlatFile: false, provenance: "MANUAL_UPLOAD", sourceArtefactId: "list.json", expected: "JSON" },
      { description: "a manual upload with no source artefact id", isFlatFile: false, provenance: "MANUAL_UPLOAD", sourceArtefactId: null, expected: "JSON" },
      {
        description: "an API publication with an .xlsx source artefact id",
        isFlatFile: false,
        provenance: "SNL",
        sourceArtefactId: "list.xlsx",
        expected: "JSON"
      },
      {
        description: "an .xlsx name that is not the file extension",
        isFlatFile: false,
        provenance: "MANUAL_UPLOAD",
        sourceArtefactId: "list.xlsx.json",
        expected: "JSON"
      }
    ])("should return $expected for $description", async ({ isFlatFile, provenance, sourceArtefactId, expected }) => {
      // Arrange
      vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ ...baseArtefact, isFlatFile, provenance, sourceArtefactId } as any);
      vi.mocked(getLocationById).mockResolvedValue(undefined);

      // Act
      const result = await getArtefactMetadata(baseArtefact.artefactId);

      // Assert
      expect(result?.publicationType).toBe(expected);
    });
  });

  it("should return Unknown for location name when location not found", async () => {
    const mockArtefact = {
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      locationId: "999",
      listTypeId: 1,
      contentDate: new Date("2025-10-25T00:00:00.000Z"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-20T10:00:00.000Z"),
      displayTo: new Date("2025-10-30T16:00:00.000Z"),
      lastReceivedDate: new Date(),
      isFlatFile: false,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0
    } as any;

    const mockListType = {
      id: 1,
      friendlyName: "Civil Daily Cause List"
    } as any;

    vi.mocked(prisma.artefact.findUnique).mockResolvedValue(mockArtefact);
    vi.mocked(prisma.listType.findUnique).mockResolvedValue(mockListType);
    vi.mocked(getLocationById).mockResolvedValue(undefined);

    const result = await getArtefactMetadata("550e8400-e29b-41d4-a716-446655440000");

    expect(result?.locationName).toBe("Unknown");
  });

  it("should return Unknown for list type when not found", async () => {
    const mockArtefact = {
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      locationId: "123",
      listTypeId: 999,
      contentDate: new Date("2025-10-25T00:00:00.000Z"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-20T10:00:00.000Z"),
      displayTo: new Date("2025-10-30T16:00:00.000Z"),
      lastReceivedDate: new Date(),
      isFlatFile: false,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0
    } as any;

    const mockLocation = {
      locationId: 123,
      name: "Test Court",
      welshName: "Llys Prawf",
      regions: [1],
      subJurisdictions: [1]
    };

    vi.mocked(prisma.artefact.findUnique).mockResolvedValue(mockArtefact);
    vi.mocked(prisma.listType.findUnique).mockResolvedValue(null);
    vi.mocked(getLocationById).mockResolvedValue(mockLocation);

    const result = await getArtefactMetadata("550e8400-e29b-41d4-a716-446655440000");

    expect(result?.listType).toBe("Unknown");
  });

  it("should return provenance label from PROVENANCE_LABELS", async () => {
    const mockArtefact = {
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      locationId: "123",
      listTypeId: 1,
      contentDate: new Date("2025-10-25T00:00:00.000Z"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-20T10:00:00.000Z"),
      displayTo: new Date("2025-10-30T16:00:00.000Z"),
      lastReceivedDate: new Date(),
      isFlatFile: false,
      provenance: "PDDA",
      supersededCount: 0
    } as any;

    const mockLocation = {
      locationId: 123,
      name: "Test Court",
      welshName: "Llys Prawf",
      regions: [1],
      subJurisdictions: [1]
    };

    const mockListType = {
      id: 1,
      friendlyName: "Civil Daily Cause List"
    } as any;

    vi.mocked(prisma.artefact.findUnique).mockResolvedValue(mockArtefact);
    vi.mocked(prisma.listType.findUnique).mockResolvedValue(mockListType);
    vi.mocked(getLocationById).mockResolvedValue(mockLocation);

    const result = await getArtefactMetadata("550e8400-e29b-41d4-a716-446655440000");

    expect(result?.provenance).toBe("PDDA");
  });

  it("should return Libra as the provenance label for CP_CATH", async () => {
    // Arrange
    const mockArtefact = {
      artefactId: "550e8400-e29b-41d4-a716-446655440000",
      locationId: "123",
      listTypeId: 999,
      contentDate: new Date("2025-10-25T00:00:00.000Z"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-20T10:00:00.000Z"),
      displayTo: new Date("2025-10-30T16:00:00.000Z"),
      isFlatFile: false,
      provenance: "CP_CATH",
      listType: { friendlyName: "Magistrates Standard List" }
    } as any;
    vi.mocked(prisma.artefact.findUnique).mockResolvedValue(mockArtefact);
    vi.mocked(getLocationById).mockResolvedValue({
      locationId: 123,
      name: "Test Court",
      welshName: "Llys Prawf",
      regions: [1],
      subJurisdictions: [1]
    });

    // Act
    const result = await getArtefactMetadata("550e8400-e29b-41d4-a716-446655440000");

    // Assert
    expect(result?.provenance).toBe("Libra");
  });

  it("should return null when artefact not found", async () => {
    vi.mocked(prisma.artefact.findUnique).mockResolvedValue(null);

    const result = await getArtefactMetadata("non-existent-id");

    expect(result).toBeNull();
    expect(getLocationById).not.toHaveBeenCalled();
  });
});

describe("getArtefactType", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return flat-file when isFlatFile is true", async () => {
    vi.mocked(prisma.artefact.findUnique).mockResolvedValue({
      isFlatFile: true
    } as any);

    const result = await getArtefactType("550e8400-e29b-41d4-a716-446655440000");

    expect(prisma.artefact.findUnique).toHaveBeenCalledWith({
      where: { artefactId: "550e8400-e29b-41d4-a716-446655440000" },
      select: { isFlatFile: true }
    });
    expect(result).toBe("flat-file");
  });

  it("should return json when isFlatFile is false", async () => {
    vi.mocked(prisma.artefact.findUnique).mockResolvedValue({
      isFlatFile: false
    } as any);

    const result = await getArtefactType("550e8400-e29b-41d4-a716-446655440001");

    expect(result).toBe("json");
  });

  it("should return null when artefact not found", async () => {
    vi.mocked(prisma.artefact.findUnique).mockResolvedValue(null);

    const result = await getArtefactType("non-existent-id");

    expect(result).toBeNull();
  });
});

describe("getLocationsWithPublicationCount", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return locations with publication counts", async () => {
    const mockResult = [
      {
        location_id: 1,
        location_name: "Manchester Crown Court",
        publication_count: BigInt(5)
      },
      {
        location_id: 2,
        location_name: "Birmingham Crown Court",
        publication_count: BigInt(3)
      }
    ];

    vi.mocked(prisma.$queryRaw).mockResolvedValue(mockResult);

    const result = await getLocationsWithPublicationCount();

    expect(result).toEqual([
      {
        locationId: "1",
        locationName: "Manchester Crown Court",
        publicationCount: 5
      },
      {
        locationId: "2",
        locationName: "Birmingham Crown Court",
        publicationCount: 3
      }
    ]);
  });

  it("should return empty array when no locations have publications", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([]);

    const result = await getLocationsWithPublicationCount();

    expect(result).toEqual([]);
  });

  it("should handle bigint conversion correctly", async () => {
    const mockResult = [
      {
        location_id: 123,
        location_name: "Test Court",
        publication_count: BigInt(999)
      }
    ];

    vi.mocked(prisma.$queryRaw).mockResolvedValue(mockResult);

    const result = await getLocationsWithPublicationCount();

    expect(result[0].publicationCount).toBe(999);
    expect(typeof result[0].publicationCount).toBe("number");
  });

  it("should convert location_id to string", async () => {
    const mockResult = [
      {
        location_id: 456,
        location_name: "Test Location",
        publication_count: BigInt(10)
      }
    ];

    vi.mocked(prisma.$queryRaw).mockResolvedValue(mockResult);

    const result = await getLocationsWithPublicationCount();

    expect(result[0].locationId).toBe("456");
    expect(typeof result[0].locationId).toBe("string");
  });
});

describe("getArtefactListTypeId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return listTypeId for valid artefact", async () => {
    vi.mocked(prisma.artefact.findUnique).mockResolvedValue({
      listTypeId: 1
    } as any);

    const result = await getArtefactListTypeId("test-artefact-id");

    expect(result).toBe(1);
    expect(prisma.artefact.findUnique).toHaveBeenCalledWith({
      where: { artefactId: "test-artefact-id" },
      select: { listTypeId: true }
    });
  });

  it("should return null when artefact not found", async () => {
    vi.mocked(prisma.artefact.findUnique).mockResolvedValue(null);

    const result = await getArtefactListTypeId("non-existent-id");

    expect(result).toBeNull();
  });

  it("should return correct listTypeId for different artefacts", async () => {
    vi.mocked(prisma.artefact.findUnique).mockResolvedValue({
      listTypeId: 5
    } as any);

    const result = await getArtefactListTypeId("another-artefact");

    expect(result).toBe(5);
  });
});

describe("findArtefactPushFields", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return the type and sourceArtefactId for the artefact", async () => {
    // Arrange
    vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ type: "LIST", sourceArtefactId: "hearing-list.xlsx" } as any);

    // Act
    const result = await findArtefactPushFields("artefact-1");

    // Assert
    expect(result).toEqual({ type: "LIST", sourceArtefactId: "hearing-list.xlsx" });
    expect(prisma.artefact.findUnique).toHaveBeenCalledWith({
      where: { artefactId: "artefact-1" },
      select: { type: true, sourceArtefactId: true }
    });
  });

  it("should return null when the artefact does not exist", async () => {
    // Arrange
    vi.mocked(prisma.artefact.findUnique).mockResolvedValue(null);

    // Act
    const result = await findArtefactPushFields("missing");

    // Assert
    expect(result).toBeNull();
  });
});

describe("getLatestSjpArtefacts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return latest SJP artefacts ordered by lastReceivedDate desc", async () => {
    const mockArtefacts = [
      {
        artefactId: "sjp-1",
        locationId: "123",
        listTypeId: 999, // arbitrary — must not affect behaviour; filter is by name
        contentDate: new Date("2025-10-25"),
        sensitivity: "PRIVATE",
        language: "ENGLISH",
        displayFrom: new Date("2025-10-20"),
        displayTo: new Date("2025-10-30"),
        lastReceivedDate: new Date("2025-10-26"),
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD",
        supersededCount: 0
      },
      {
        artefactId: "sjp-2",
        locationId: "456",
        listTypeId: 998, // arbitrary — must not affect behaviour; filter is by name
        contentDate: new Date("2025-10-24"),
        sensitivity: "PUBLIC",
        language: "ENGLISH",
        displayFrom: new Date("2025-10-22"),
        displayTo: new Date("2025-10-28"),
        lastReceivedDate: new Date("2025-10-25"),
        isFlatFile: true,
        provenance: "MANUAL_UPLOAD",
        supersededCount: 0
      }
    ] as any;

    vi.mocked(prisma.artefact.findMany).mockResolvedValue(mockArtefacts);

    const result = await getLatestSjpArtefacts();

    expect(prisma.artefact.findMany).toHaveBeenCalledWith({
      where: {
        listType: { name: { in: ["SJP_PRESS_LIST", "SJP_PUBLIC_LIST", "SJP_DELTA_PRESS_LIST", "SJP_DELTA_PUBLIC_LIST"] } }
      },
      orderBy: { lastReceivedDate: "desc" },
      take: 10
    });
    expect(result).toHaveLength(2);
    expect(result[0].artefactId).toBe("sjp-1");
    expect(result[0].listTypeId).toBe(999);
    expect(result[1].artefactId).toBe("sjp-2");
    expect(result[1].listTypeId).toBe(998);
  });

  it("should return empty array when no SJP artefacts found", async () => {
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([]);

    const result = await getLatestSjpArtefacts();

    expect(result).toEqual([]);
  });

  it("should limit results to 10 artefacts", async () => {
    const mockArtefacts = Array.from({ length: 15 }, (_, i) => ({
      artefactId: `sjp-${i}`,
      locationId: "123",
      listTypeId: 999, // arbitrary — must not affect behaviour; filter is by name
      contentDate: new Date("2025-10-25"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      displayFrom: new Date("2025-10-20"),
      displayTo: new Date("2025-10-30"),
      lastReceivedDate: new Date(`2025-10-${25 - i}`),
      isFlatFile: true,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0
    }));

    vi.mocked(prisma.artefact.findMany).mockResolvedValue(mockArtefacts as any);

    const result = await getLatestSjpArtefacts();

    expect(prisma.artefact.findMany).toHaveBeenCalledWith({
      where: {
        listType: { name: { in: ["SJP_PRESS_LIST", "SJP_PUBLIC_LIST", "SJP_DELTA_PRESS_LIST", "SJP_DELTA_PUBLIC_LIST"] } }
      },
      orderBy: { lastReceivedDate: "desc" },
      take: 10
    });
    expect(result).toHaveLength(15); // Prisma mock returns all, but the query specifies take: 10
  });
});

describe("createArtefactSearch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should create artefact search with all fields", async () => {
    const mockArtefactSearch = {
      artefactSearchId: "search-id-1",
      artefactId: "artefact-123",
      caseNumber: "CASE-456",
      caseName: "Smith vs Jones"
    };

    vi.mocked(prisma.artefactSearch.create).mockResolvedValue(mockArtefactSearch as any);

    const result = await createArtefactSearch("artefact-123", "CASE-456", "Smith vs Jones");

    expect(result).toEqual(mockArtefactSearch);
    expect(prisma.artefactSearch.create).toHaveBeenCalledWith({
      data: {
        artefactId: "artefact-123",
        caseNumber: "CASE-456",
        caseName: "Smith vs Jones"
      }
    });
  });

  it("should create artefact search with null case number", async () => {
    const mockArtefactSearch = {
      artefactSearchId: "search-id-2",
      artefactId: "artefact-456",
      caseNumber: null,
      caseName: "Jones vs Smith"
    };

    vi.mocked(prisma.artefactSearch.create).mockResolvedValue(mockArtefactSearch as any);

    const result = await createArtefactSearch("artefact-456", null, "Jones vs Smith");

    expect(result).toEqual(mockArtefactSearch);
    expect(prisma.artefactSearch.create).toHaveBeenCalledWith({
      data: {
        artefactId: "artefact-456",
        caseNumber: null,
        caseName: "Jones vs Smith"
      }
    });
  });

  it("should create artefact search with null case name", async () => {
    const mockArtefactSearch = {
      artefactSearchId: "search-id-3",
      artefactId: "artefact-789",
      caseNumber: "CASE-789",
      caseName: null
    };

    vi.mocked(prisma.artefactSearch.create).mockResolvedValue(mockArtefactSearch as any);

    const result = await createArtefactSearch("artefact-789", "CASE-789", null);

    expect(result).toEqual(mockArtefactSearch);
    expect(prisma.artefactSearch.create).toHaveBeenCalledWith({
      data: {
        artefactId: "artefact-789",
        caseNumber: "CASE-789",
        caseName: null
      }
    });
  });

  it("should create artefact search with both fields null", async () => {
    const mockArtefactSearch = {
      artefactSearchId: "search-id-4",
      artefactId: "artefact-000",
      caseNumber: null,
      caseName: null
    };

    vi.mocked(prisma.artefactSearch.create).mockResolvedValue(mockArtefactSearch as any);

    const result = await createArtefactSearch("artefact-000", null, null);

    expect(result).toEqual(mockArtefactSearch);
    expect(prisma.artefactSearch.create).toHaveBeenCalledWith({
      data: {
        artefactId: "artefact-000",
        caseNumber: null,
        caseName: null
      }
    });
  });
});

describe("findArtefactSearchByArtefactId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should find artefact search by artefact id", async () => {
    const mockArtefactSearch = {
      artefactSearchId: "search-id-1",
      artefactId: "artefact-123",
      caseNumber: "CASE-456",
      caseName: "Smith vs Jones"
    };

    vi.mocked(prisma.artefactSearch.findFirst).mockResolvedValue(mockArtefactSearch as any);

    const result = await findArtefactSearchByArtefactId("artefact-123");

    expect(result).toEqual(mockArtefactSearch);
    expect(prisma.artefactSearch.findFirst).toHaveBeenCalledWith({
      where: { artefactId: "artefact-123" }
    });
  });

  it("should return null when artefact search not found", async () => {
    vi.mocked(prisma.artefactSearch.findFirst).mockResolvedValue(null);

    const result = await findArtefactSearchByArtefactId("non-existent-artefact");

    expect(result).toBeNull();
    expect(prisma.artefactSearch.findFirst).toHaveBeenCalledWith({
      where: { artefactId: "non-existent-artefact" }
    });
  });

  it("should find artefact search with null fields", async () => {
    const mockArtefactSearch = {
      artefactSearchId: "search-id-2",
      artefactId: "artefact-456",
      caseNumber: null,
      caseName: null
    };

    vi.mocked(prisma.artefactSearch.findFirst).mockResolvedValue(mockArtefactSearch as any);

    const result = await findArtefactSearchByArtefactId("artefact-456");

    expect(result).toEqual(mockArtefactSearch);
  });

  it("should handle different artefact ids", async () => {
    const mockArtefactSearch = {
      artefactSearchId: "search-id-3",
      artefactId: "artefact-xyz-999",
      caseNumber: "CASE-XYZ",
      caseName: "Test Case"
    };

    vi.mocked(prisma.artefactSearch.findFirst).mockResolvedValue(mockArtefactSearch as any);

    const result = await findArtefactSearchByArtefactId("artefact-xyz-999");

    expect(result).toEqual(mockArtefactSearch);
    expect(result?.artefactId).toBe("artefact-xyz-999");
  });
});

describe("deleteArtefactSearchByArtefactId", () => {
  it("should delete all artefact search entries for given artefact ID", async () => {
    const mockDeleteResult = { count: 3 };

    vi.mocked(prisma.artefactSearch.deleteMany).mockResolvedValue(mockDeleteResult);

    const result = await deleteArtefactSearchByArtefactId("artefact-123");

    expect(prisma.artefactSearch.deleteMany).toHaveBeenCalledWith({
      where: { artefactId: "artefact-123" }
    });
    expect(result).toEqual(mockDeleteResult);
  });

  it("should delete single artefact search entry", async () => {
    const mockDeleteResult = { count: 1 };

    vi.mocked(prisma.artefactSearch.deleteMany).mockResolvedValue(mockDeleteResult);

    const result = await deleteArtefactSearchByArtefactId("artefact-456");

    expect(prisma.artefactSearch.deleteMany).toHaveBeenCalledWith({
      where: { artefactId: "artefact-456" }
    });
    expect(result).toEqual(mockDeleteResult);
  });

  it("should return zero count when no entries exist for artefact ID", async () => {
    const mockDeleteResult = { count: 0 };

    vi.mocked(prisma.artefactSearch.deleteMany).mockResolvedValue(mockDeleteResult);

    const result = await deleteArtefactSearchByArtefactId("non-existent-artefact");

    expect(prisma.artefactSearch.deleteMany).toHaveBeenCalledWith({
      where: { artefactId: "non-existent-artefact" }
    });
    expect(result).toEqual(mockDeleteResult);
  });
});
