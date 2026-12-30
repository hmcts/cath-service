import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedLocationData } from "../model.js";
import { validateLocationData } from "./validation.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    location: {
      findFirst: vi.fn()
    },
    subJurisdiction: {
      findMany: vi.fn()
    },
    region: {
      findMany: vi.fn()
    }
  }
}));

describe("validateLocationData", () => {
  const mockData: ParsedLocationData[] = [
    {
      locationId: 1,
      locationName: "Test Court",
      welshLocationName: "Llys Prawf",
      email: "test@example.com",
      contactNo: "01234567890",
      subJurisdictionNames: ["Civil Court"],
      regionNames: ["London"],
      locationReferences: [{ provenance: "SNL", provenanceLocationId: "ext-123", provenanceLocationType: "VENUE" }]
    }
  ];

  beforeEach(() => {
    vi.mocked(prisma.location.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.subJurisdiction.findMany).mockResolvedValue([{ name: "Civil Court" } as any]);
    vi.mocked(prisma.region.findMany).mockResolvedValue([{ name: "London" } as any]);
  });

  it("should return no errors for valid data", async () => {
    const errors = await validateLocationData(mockData);

    expect(errors).toHaveLength(0);
  });

  it("should return error when locationReferences is empty", async () => {
    const data: ParsedLocationData[] = [{ ...mockData[0], locationReferences: [] }];

    const errors = await validateLocationData(data);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].text).toContain("PROVENANCE, PROVENANCE_LOCATION_ID and PROVENANCE_LOCATION_TYPE are required");
  });

  it("should return error for missing location name", async () => {
    const data: ParsedLocationData[] = [{ ...mockData[0], locationName: "" }];

    const errors = await validateLocationData(data);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].text).toContain("LOCATION_NAME is required");
  });

  it("should return error for HTML tags in location name", async () => {
    const data: ParsedLocationData[] = [{ ...mockData[0], locationName: "<script>alert('xss')</script>Test Court" }];

    const errors = await validateLocationData(data);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].text).toContain("HTML tags");
  });

  it("should return error for missing welsh location name", async () => {
    const data: ParsedLocationData[] = [{ ...mockData[0], welshLocationName: "" }];

    const errors = await validateLocationData(data);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].text).toContain("WELSH_LOCATION_NAME is required");
  });

  it("should return error for HTML tags in email", async () => {
    const data: ParsedLocationData[] = [{ ...mockData[0], email: "<b>test@example.com</b>" }];

    const errors = await validateLocationData(data);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].text).toContain("EMAIL contains HTML tags");
  });

  it("should return error for missing sub-jurisdiction names", async () => {
    const data: ParsedLocationData[] = [{ ...mockData[0], subJurisdictionNames: [] }];

    const errors = await validateLocationData(data);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].text).toContain("SUB_JURISDICTION_NAME is required");
  });

  it("should return error for missing region names", async () => {
    const data: ParsedLocationData[] = [{ ...mockData[0], regionNames: [] }];

    const errors = await validateLocationData(data);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].text).toContain("REGION_NAME is required");
  });

  it("should detect duplicate location names with different IDs within file", async () => {
    const data: ParsedLocationData[] = [
      mockData[0],
      {
        ...mockData[0],
        locationId: 2,
        locationReferences: [{ provenance: "COMMON_PLATFORM", provenanceLocationId: "ext-456", provenanceLocationType: "VENUE" }]
      }
    ];

    const errors = await validateLocationData(data);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].text).toContain("appears for multiple location IDs in the file");
  });

  it("should produce only one error when the same location name appears across three or more rows with different IDs", async () => {
    const data: ParsedLocationData[] = [
      mockData[0],
      {
        ...mockData[0],
        locationId: 2,
        welshLocationName: "Llys Arall 2",
        locationReferences: [{ provenance: "COMMON_PLATFORM", provenanceLocationId: "ext-456", provenanceLocationType: "VENUE" }]
      },
      {
        ...mockData[0],
        locationId: 3,
        welshLocationName: "Llys Arall 3",
        locationReferences: [{ provenance: "PDDA", provenanceLocationId: "ext-789", provenanceLocationType: "VENUE" }]
      }
    ];

    const errors = await validateLocationData(data);

    const duplicateNameErrors = errors.filter((e) => e.text.includes("appears for multiple location IDs in the file"));
    expect(duplicateNameErrors).toHaveLength(1);
  });

  it("should allow same location name for same locationId with different provenances", async () => {
    const data: ParsedLocationData[] = [
      mockData[0],
      {
        ...mockData[0],
        locationReferences: [{ provenance: "COMMON_PLATFORM", provenanceLocationId: "ext-456", provenanceLocationType: "VENUE" }]
      }
    ];

    const errors = await validateLocationData(data);

    expect(errors.every((e) => !e.text.includes("appears for multiple location IDs"))).toBe(true);
  });

  it("should detect duplicate location name in database", async () => {
    vi.mocked(prisma.location.findFirst).mockResolvedValueOnce({ locationId: 999 } as any);

    const errors = await validateLocationData(mockData);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].text).toContain("already exists in the database");
  });

  it("should return error for non-existent sub-jurisdiction with link to jurisdiction data", async () => {
    vi.mocked(prisma.subJurisdiction.findMany).mockResolvedValue([]);

    const errors = await validateLocationData(mockData);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].text).toContain("not found in reference data");
    expect(errors[0].html).toContain("/jurisdiction-data");
    expect(errors[0].html).toContain("Manage jurisdiction data");
  });

  it("should return error for non-existent region", async () => {
    vi.mocked(prisma.region.findMany).mockResolvedValue([]);

    const errors = await validateLocationData(mockData);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].text).toContain("not found in reference data");
  });

  it("should return error when provenance is missing within a reference", async () => {
    const data: ParsedLocationData[] = [
      {
        ...mockData[0],
        locationReferences: [{ provenance: "", provenanceLocationId: "ext-123", provenanceLocationType: "VENUE" }]
      }
    ];

    const errors = await validateLocationData(data);

    expect(errors.some((e) => e.text.includes("PROVENANCE is required"))).toBe(true);
  });

  it("should return error when provenance is an invalid value", async () => {
    const data: ParsedLocationData[] = [
      {
        ...mockData[0],
        locationReferences: [{ provenance: "INVALID_PROVENANCE", provenanceLocationId: "ext-123", provenanceLocationType: "VENUE" }]
      }
    ];

    const errors = await validateLocationData(data);

    expect(errors.some((e) => e.text.includes("PROVENANCE") && e.text.includes("is invalid"))).toBe(true);
  });

  it("should return error when provenanceLocationId is missing within a reference", async () => {
    const data: ParsedLocationData[] = [
      {
        ...mockData[0],
        locationReferences: [{ provenance: "SNL", provenanceLocationId: "", provenanceLocationType: "VENUE" }]
      }
    ];

    const errors = await validateLocationData(data);

    expect(errors.some((e) => e.text.includes("PROVENANCE_LOCATION_ID is required"))).toBe(true);
  });

  it("should return error when provenanceLocationType is missing within a reference", async () => {
    const data: ParsedLocationData[] = [
      {
        ...mockData[0],
        locationReferences: [{ provenance: "SNL", provenanceLocationId: "ext-123", provenanceLocationType: "" }]
      }
    ];

    const errors = await validateLocationData(data);

    expect(errors.some((e) => e.text.includes("PROVENANCE_LOCATION_TYPE is required"))).toBe(true);
  });

  it("should return error when provenanceLocationType is an invalid value", async () => {
    const data: ParsedLocationData[] = [
      {
        ...mockData[0],
        locationReferences: [{ provenance: "SNL", provenanceLocationId: "ext-123", provenanceLocationType: "INVALID_TYPE" }]
      }
    ];

    const errors = await validateLocationData(data);

    expect(errors.some((e) => e.text.includes("PROVENANCE_LOCATION_TYPE") && e.text.includes("is invalid"))).toBe(true);
  });

  it("should return error for duplicate (provenance, provenanceLocationId) in file", async () => {
    const data: ParsedLocationData[] = [
      mockData[0],
      {
        ...mockData[0],
        locationId: 2,
        locationName: "Another Court",
        welshLocationName: "Llys Arall"
      }
    ];

    const errors = await validateLocationData(data);

    expect(errors.some((e) => e.text.includes("Duplicate (PROVENANCE, PROVENANCE_LOCATION_ID)"))).toBe(true);
  });

  it("should accept all valid provenance values", async () => {
    for (const provenance of ["SNL", "COMMON_PLATFORM", "CP_CATH", "PDDA"]) {
      const data: ParsedLocationData[] = [
        {
          ...mockData[0],
          locationReferences: [{ provenance, provenanceLocationId: "ext-123", provenanceLocationType: "VENUE" }]
        }
      ];
      const errors = await validateLocationData(data);

      expect(errors.every((e) => !e.text.includes("PROVENANCE") || !e.text.includes("invalid"))).toBe(true);
    }
  });

  it("should accept all valid provenance location type values", async () => {
    for (const provenanceLocationType of ["VENUE", "REGION", "OWNING_HEARING_LOCATION", "NATIONAL"]) {
      const data: ParsedLocationData[] = [
        {
          ...mockData[0],
          locationReferences: [{ provenance: "SNL", provenanceLocationId: "ext-123", provenanceLocationType }]
        }
      ];
      const errors = await validateLocationData(data);

      expect(errors.every((e) => !e.text.includes("PROVENANCE_LOCATION_TYPE") || !e.text.includes("invalid"))).toBe(true);
    }
  });
});

describe("validateLocationData error order across rows and checks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return row errors row by row, then in-file duplicates, database duplicates and missing lookups, in that order", async () => {
    // Arrange
    const row = (overrides: Partial<ParsedLocationData>): ParsedLocationData => ({
      locationId: 1,
      locationName: "Court",
      welshLocationName: "Llys",
      email: "",
      contactNo: "",
      subJurisdictionNames: ["Civil Court"],
      regionNames: ["London"],
      locationReferences: [{ provenance: "SNL", provenanceLocationId: "1", provenanceLocationType: "VENUE" }],
      ...overrides
    });
    const data = [
      row({
        locationId: 1,
        locationName: "",
        welshLocationName: "<b>Llys</b>",
        email: "<i>e</i>",
        contactNo: "<p>1</p>",
        subJurisdictionNames: [],
        regionNames: [],
        locationReferences: []
      }),
      row({
        locationId: 2,
        locationName: "<b>Court</b>",
        welshLocationName: "",
        locationReferences: [
          { provenance: "", provenanceLocationId: "", provenanceLocationType: "" },
          { provenance: "BAD", provenanceLocationId: "9", provenanceLocationType: "BAD" }
        ]
      }),
      row({ locationId: 3, locationName: "Dup Court", welshLocationName: "Llys Dup", regionNames: ["Nowhere"] }),
      row({
        locationId: 4,
        locationName: "dup court",
        welshLocationName: "llys dup",
        subJurisdictionNames: ["Missing SJ"],
        locationReferences: [{ provenance: "SNL", provenanceLocationId: "1", provenanceLocationType: "VENUE" }]
      }),
      row({ locationId: 5, locationName: "Existing", welshLocationName: "Bodoli" }),
      row({ locationId: 6, locationName: "EXISTING", welshLocationName: "BODOLI", subJurisdictionNames: ["Missing SJ"], regionNames: ["Nowhere"] })
    ];
    vi.mocked(prisma.location.findFirst).mockImplementation((async (args: { where: { name?: { equals: string }; welshName?: { equals: string } } }) => {
      const value = args.where.name?.equals ?? args.where.welshName?.equals;
      return value === "<b>Court</b>" || value === "Existing" ? ({ locationId: 99 } as never) : null;
    }) as never);
    vi.mocked(prisma.subJurisdiction.findMany).mockResolvedValue([{ name: "Civil Court" }] as never);
    vi.mocked(prisma.region.findMany).mockResolvedValue([{ name: "London" }] as never);

    // Act
    const errors = await validateLocationData(data);

    // Assert
    expect(errors.map((e) => e.text)).toEqual([
      "Row 1: LOCATION_NAME is required",
      "Row 1: WELSH_LOCATION_NAME contains HTML tags which are not allowed",
      "Row 1: EMAIL contains HTML tags which are not allowed",
      "Row 1: CONTACT_NO contains HTML tags which are not allowed",
      "Row 1: SUB_JURISDICTION_NAME is required",
      "Row 1: REGION_NAME is required",
      "Row 1: PROVENANCE, PROVENANCE_LOCATION_ID and PROVENANCE_LOCATION_TYPE are required",
      "Row 2: LOCATION_NAME contains HTML tags which are not allowed",
      "Row 2: WELSH_LOCATION_NAME is required",
      "Row 2: PROVENANCE is required",
      "Row 2: PROVENANCE_LOCATION_ID is required",
      "Row 2: PROVENANCE_LOCATION_TYPE is required",
      'Row 2: PROVENANCE "BAD" is invalid. Allowed values: SNL, COMMON_PLATFORM, CP_CATH, PDDA',
      'Row 2: PROVENANCE_LOCATION_TYPE "BAD" is invalid. Allowed values: VENUE, REGION, OWNING_HEARING_LOCATION, NATIONAL',
      'Duplicate (PROVENANCE, PROVENANCE_LOCATION_ID) combination "SNL, 1" in the file (rows 3 and 4)',
      'Duplicate (PROVENANCE, PROVENANCE_LOCATION_ID) combination "SNL, 1" in the file (rows 3 and 5)',
      'Duplicate (PROVENANCE, PROVENANCE_LOCATION_ID) combination "SNL, 1" in the file (rows 3 and 6)',
      'Location name "Dup Court" appears for multiple location IDs in the file',
      'Location name "Existing" appears for multiple location IDs in the file',
      'Welsh location name "Llys Dup" appears for multiple location IDs in the file',
      'Welsh location name "Bodoli" appears for multiple location IDs in the file',
      'Row 2: Location name "<b>Court</b>" already exists in the database with a different location ID',
      'Sub-jurisdiction "Missing SJ" not found in reference data (rows: 4, 6)',
      'Region "Nowhere" not found in reference data (rows: 3, 6)'
    ]);
    expect(vi.mocked(prisma.location.findFirst).mock.calls.map(([args]) => args?.where)).toEqual([
      { welshName: { equals: "<b>Llys</b>", mode: "insensitive" }, locationId: { not: 1 } },
      { name: { equals: "<b>Court</b>", mode: "insensitive" }, locationId: { not: 2 } }
    ]);
  });
});
