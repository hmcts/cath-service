import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedLocationData } from "../model.js";
import { validateLocationData } from "./validation.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    location: {
      findFirst: vi.fn()
    },
    locationReference: {
      findMany: vi.fn()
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
    vi.clearAllMocks();
    vi.mocked(prisma.location.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.locationReference.findMany).mockResolvedValue([]);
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

  describe("markup in lookup names", () => {
    it("should escape markup in a missing region name in the error html", async () => {
      // Arrange
      vi.mocked(prisma.region.findMany).mockResolvedValue([]);
      const data: ParsedLocationData[] = [{ ...mockData[0], regionNames: ["<script>alert(1)</script>"] }];

      // Act
      const errors = await validateLocationData(data);

      // Assert
      const regionError = errors.find((e) => e.text.startsWith("Region"));
      expect(regionError?.html).toContain('Region "&lt;script&gt;alert(1)&lt;/script&gt;"');
      expect(regionError?.html).not.toContain("<script>");
      expect(regionError?.html).toContain('<a href="/region-data-create" class="govuk-link">');
    });

    it("should escape markup in a missing sub-jurisdiction name in the error html", async () => {
      // Arrange
      vi.mocked(prisma.subJurisdiction.findMany).mockResolvedValue([]);
      const data: ParsedLocationData[] = [{ ...mockData[0], subJurisdictionNames: ["<b>Civil</b>"] }];

      // Act
      const errors = await validateLocationData(data);

      // Assert
      const subJurisdictionError = errors.find((e) => e.text.startsWith("Sub-jurisdiction"));
      expect(subJurisdictionError?.html).toContain('Sub-jurisdiction "&lt;b&gt;Civil&lt;/b&gt;"');
      expect(subJurisdictionError?.html).not.toContain("<b>");
      expect(subJurisdictionError?.html).toContain('<a href="/jurisdiction-data" class="govuk-link">');
    });

    it("should escape an ampersand in a missing region name in the error html", async () => {
      // Arrange
      vi.mocked(prisma.region.findMany).mockResolvedValue([]);
      const data: ParsedLocationData[] = [{ ...mockData[0], regionNames: ["Tyne & Wear"] }];

      // Act
      const errors = await validateLocationData(data);

      // Assert
      const regionError = errors.find((e) => e.text.startsWith("Region"));
      expect(regionError?.html).toContain('Region "Tyne &amp; Wear"');
      expect(regionError?.text).toContain('Region "Tyne & Wear"');
    });
  });

  describe("provenance reference held in the database", () => {
    it("should return a row-numbered error when the pair belongs to a different location", async () => {
      // Arrange
      vi.mocked(prisma.locationReference.findMany).mockResolvedValue([{ provenance: "SNL", provenanceLocationId: "ext-123", locationId: 50 } as any]);

      // Act
      const errors = await validateLocationData(mockData);

      // Assert
      expect(errors).toEqual([
        {
          text: 'Row 1: PROVENANCE, PROVENANCE_LOCATION_ID "SNL, ext-123" is already used by location ID 50',
          href: "#file"
        }
      ]);
    });

    it("should list errors in row order when the database returns them out of order", async () => {
      // Arrange
      const data: ParsedLocationData[] = [
        mockData[0],
        {
          ...mockData[0],
          locationId: 2,
          locationName: "Another Court",
          welshLocationName: "Llys Arall",
          locationReferences: [{ provenance: "SNL", provenanceLocationId: "ext-456", provenanceLocationType: "VENUE" }]
        }
      ];
      vi.mocked(prisma.locationReference.findMany).mockResolvedValue([
        { provenance: "SNL", provenanceLocationId: "ext-456", locationId: 60 },
        { provenance: "SNL", provenanceLocationId: "ext-123", locationId: 50 }
      ] as any);

      // Act
      const errors = await validateLocationData(data);

      // Assert
      expect(errors.map((e) => e.text.split(":")[0])).toEqual(["Row 1", "Row 2"]);
    });

    it("should return no error when the pair belongs to the same location", async () => {
      // Arrange
      vi.mocked(prisma.locationReference.findMany).mockResolvedValue([{ provenance: "SNL", provenanceLocationId: "ext-123", locationId: 1 } as any]);

      // Act
      const errors = await validateLocationData(mockData);

      // Assert
      expect(errors).toHaveLength(0);
    });

    it("should return the in-file duplicate error and one database error when a duplicated pair belongs to another location", async () => {
      // Arrange
      const data: ParsedLocationData[] = [mockData[0], { ...mockData[0], locationId: 2, locationName: "Another Court", welshLocationName: "Llys Arall" }];
      vi.mocked(prisma.locationReference.findMany).mockResolvedValue([{ provenance: "SNL", provenanceLocationId: "ext-123", locationId: 50 } as any]);

      // Act
      const errors = await validateLocationData(data);

      // Assert
      expect(errors.filter((e) => e.text.includes("Duplicate (PROVENANCE, PROVENANCE_LOCATION_ID)"))).toHaveLength(1);
      const databaseErrors = errors.filter((e) => e.text.includes("is already used by location ID"));
      expect(databaseErrors).toHaveLength(1);
      expect(databaseErrors[0].text).toContain("Row 1:");
    });

    it("should only look up references that have both a provenance and a provenance location ID", async () => {
      // Arrange
      const data: ParsedLocationData[] = [
        {
          ...mockData[0],
          locationReferences: [
            { provenance: "SNL", provenanceLocationId: "ext-123", provenanceLocationType: "VENUE" },
            { provenance: "", provenanceLocationId: "ext-456", provenanceLocationType: "VENUE" },
            { provenance: "PDDA", provenanceLocationId: "", provenanceLocationType: "VENUE" }
          ]
        }
      ];

      // Act
      await validateLocationData(data);

      // Assert
      expect(prisma.locationReference.findMany).toHaveBeenCalledWith({
        where: { OR: [{ provenance: "SNL", provenanceLocationId: "ext-123" }] },
        select: { provenance: true, provenanceLocationId: true, locationId: true }
      });
    });

    it("should not query the database when no reference is complete", async () => {
      // Arrange
      const data: ParsedLocationData[] = [
        { ...mockData[0], locationReferences: [{ provenance: "", provenanceLocationId: "", provenanceLocationType: "VENUE" }] }
      ];

      // Act
      await validateLocationData(data);

      // Assert
      expect(prisma.locationReference.findMany).not.toHaveBeenCalled();
    });

    it("should look up all pairs in a single query for many rows", async () => {
      // Arrange
      const data: ParsedLocationData[] = Array.from({ length: 5 }, (_, i) => ({
        ...mockData[0],
        locationId: i + 1,
        locationName: `Court ${i + 1}`,
        welshLocationName: `Llys ${i + 1}`,
        locationReferences: [{ provenance: "SNL", provenanceLocationId: `ext-${i + 1}`, provenanceLocationType: "VENUE" }]
      }));

      // Act
      await validateLocationData(data);

      // Assert
      expect(prisma.locationReference.findMany).toHaveBeenCalledTimes(1);
      const [query] = vi.mocked(prisma.locationReference.findMany).mock.calls[0];
      expect((query as { where: { OR: unknown[] } }).where.OR).toHaveLength(5);
    });
  });
});
