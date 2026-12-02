import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadReferenceDataCsv } from "./csv-load-service.js";

vi.mock("@hmcts/postgres-prisma", () => {
  const client = {
    $transaction: vi.fn(),
    location: { findFirst: vi.fn(), upsert: vi.fn() },
    subJurisdiction: { findMany: vi.fn() },
    region: { findMany: vi.fn() },
    locationSubJurisdiction: { deleteMany: vi.fn(), createMany: vi.fn() },
    locationRegion: { deleteMany: vi.fn(), createMany: vi.fn() },
    locationReference: { deleteMany: vi.fn(), createMany: vi.fn() }
  };
  return { prisma: client };
});

const HEADER =
  "LOCATION_ID,LOCATION_NAME,WELSH_LOCATION_NAME,EMAIL,CONTACT_NO,SUB_JURISDICTION_NAME,REGION_NAME,PROVENANCE,PROVENANCE_LOCATION_ID,PROVENANCE_LOCATION_TYPE";
const VALID_CSV = [
  HEADER,
  "9,Single Justice Procedure,Gweithdrefn Un Ynad,,,Magistrates Court,National,COMMON_PLATFORM,0,NATIONAL",
  "243,City of London Magistrates' Court,Llys Ynadon Dinas Llundain,court@example.com,020 1234 5678,Magistrates Court,London,CP_CATH;SNL,B01CN00;243,VENUE;VENUE"
].join("\n");

describe("loadReferenceDataCsv", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => callback(prisma));
    vi.mocked(prisma.location.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.subJurisdiction.findMany).mockResolvedValue([{ name: "Magistrates Court", subJurisdictionId: 7 }] as never);
    vi.mocked(prisma.region.findMany).mockResolvedValue([
      { name: "National", regionId: 8 },
      { name: "London", regionId: 1 }
    ] as never);
  });

  it("should upsert every location at its CSV location ID and report how many were loaded", async () => {
    // Act
    const result = await loadReferenceDataCsv(Buffer.from(VALID_CSV));

    // Assert
    expect(result).toEqual({ loaded: 2 });
    expect(prisma.location.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.location.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { locationId: 243 },
        create: expect.objectContaining({ locationId: 243, name: "City of London Magistrates' Court", email: "court@example.com" })
      })
    );
    expect(prisma.locationReference.createMany).toHaveBeenCalledWith({
      data: [
        { locationId: 243, provenance: "CP_CATH", provenanceLocationId: "B01CN00", provenanceLocationType: "VENUE" },
        { locationId: 243, provenance: "SNL", provenanceLocationId: "243", provenanceLocationType: "VENUE" }
      ]
    });
  });

  it("should return parse errors and write nothing when a required column is missing", async () => {
    // Arrange
    const csv = VALID_CSV.split("\n")
      .map((line) => line.split(",").slice(0, -1).join(","))
      .join("\n");

    // Act
    const result = await loadReferenceDataCsv(Buffer.from(csv));

    // Assert
    expect(result).toEqual({ errors: ["Missing required columns: PROVENANCE_LOCATION_TYPE"] });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.location.upsert).not.toHaveBeenCalled();
  });

  it("should return validation errors and write nothing when a sub-jurisdiction has not been seeded", async () => {
    // Arrange
    vi.mocked(prisma.subJurisdiction.findMany).mockResolvedValue([]);

    // Act
    const result = await loadReferenceDataCsv(Buffer.from(VALID_CSV));

    // Assert
    expect(result).toEqual({ errors: ['Sub-jurisdiction "Magistrates Court" not found in reference data (rows: 1, 2)'] });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.location.upsert).not.toHaveBeenCalled();
  });

  it("should return validation errors and write nothing when a name is already used by another location ID", async () => {
    // Arrange
    vi.mocked(prisma.location.findFirst).mockImplementation((async (args: { where: { name?: unknown } }) =>
      args.where.name ? { locationId: 6 } : null) as never);

    // Act
    const result = await loadReferenceDataCsv(Buffer.from(VALID_CSV));

    // Assert
    expect("errors" in result && result.errors).toContain(
      'Row 1: Location name "Single Justice Procedure" already exists in the database with a different location ID'
    );
    expect(prisma.location.upsert).not.toHaveBeenCalled();
  });

  it("should write the same rows when run again on an already loaded database", async () => {
    // Arrange
    await loadReferenceDataCsv(Buffer.from(VALID_CSV));
    const firstRun = vi.mocked(prisma.location.upsert).mock.calls.map(([args]) => args);
    vi.mocked(prisma.location.upsert).mockClear();

    // Act
    const result = await loadReferenceDataCsv(Buffer.from(VALID_CSV));

    // Assert
    expect(result).toEqual({ loaded: 2 });
    expect(vi.mocked(prisma.location.upsert).mock.calls.map(([args]) => args)).toEqual(firstRun);
  });
});
