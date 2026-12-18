import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedLocationData } from "../model.js";
import { classifyUploadRows } from "./upload-outcome-service.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    location: {
      findMany: vi.fn()
    }
  }
}));

function buildRow(locationId: number, locationName = `Court ${locationId}`): ParsedLocationData {
  return {
    locationId,
    locationName,
    welshLocationName: `Llys ${locationId}`,
    email: "",
    contactNo: "",
    subJurisdictionNames: ["Civil Court"],
    regionNames: ["London"],
    locationReferences: [{ provenance: "SNL", provenanceLocationId: `ext-${locationId}`, provenanceLocationType: "VENUE" }]
  };
}

describe("classifyUploadRows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should count new and existing courts and name the existing court from the database", async () => {
    // Arrange
    vi.mocked(prisma.location.findMany).mockResolvedValue([{ locationId: 16, name: "Birmingham Civil and Family Justice Centre" }] as any);
    const data = [buildRow(390), buildRow(391), buildRow(16, "Asylum Support Tribunal")];

    // Act
    const result = await classifyUploadRows(data);

    // Assert
    expect(result).toEqual({
      newCount: 2,
      overwriteCount: 1,
      existingNames: { 16: "Birmingham Civil and Family Justice Centre" }
    });
    expect(prisma.location.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.location.findMany).toHaveBeenCalledWith({
      where: { locationId: { in: [390, 391, 16] } },
      select: { locationId: true, name: true }
    });
  });

  it("should count a repeated new location ID once", async () => {
    // Arrange
    vi.mocked(prisma.location.findMany).mockResolvedValue([]);
    const data = [buildRow(390), buildRow(390)];

    // Act
    const result = await classifyUploadRows(data);

    // Assert
    expect(result.newCount).toBe(1);
    expect(prisma.location.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { locationId: { in: [390] } } }));
  });

  it("should count a repeated existing location ID once", async () => {
    // Arrange
    vi.mocked(prisma.location.findMany).mockResolvedValue([{ locationId: 16, name: "Existing Court" }] as any);
    const data = [buildRow(16), buildRow(16)];

    // Act
    const result = await classifyUploadRows(data);

    // Assert
    expect(result.overwriteCount).toBe(1);
    expect(result.newCount).toBe(0);
  });

  it("should return no overwrites when every court is new", async () => {
    // Arrange
    vi.mocked(prisma.location.findMany).mockResolvedValue([]);

    // Act
    const result = await classifyUploadRows([buildRow(1), buildRow(2)]);

    // Assert
    expect(result).toEqual({ newCount: 2, overwriteCount: 0, existingNames: {} });
  });

  it("should return no new courts when every court exists", async () => {
    // Arrange
    vi.mocked(prisma.location.findMany).mockResolvedValue([
      { locationId: 1, name: "Court One" },
      { locationId: 2, name: "Court Two" }
    ] as any);

    // Act
    const result = await classifyUploadRows([buildRow(1), buildRow(2)]);

    // Assert
    expect(result.newCount).toBe(0);
    expect(result.overwriteCount).toBe(2);
  });

  it("should return zero counts without querying when the file has no rows", async () => {
    // Act
    const result = await classifyUploadRows([]);

    // Assert
    expect(result).toEqual({ newCount: 0, overwriteCount: 0, existingNames: {} });
    expect(prisma.location.findMany).not.toHaveBeenCalled();
  });
});
