import { describe, expect, it } from "vitest";
import type { Taxonomy } from "../plan/ai-location-queries.js";
import { normaliseOgLocations } from "./og-location-normaliser.js";
import type { OgLocation } from "./og-location-parser.js";

const TAXONOMY: Taxonomy = {
  regions: [
    { id: 1, name: "London" },
    { id: 5, name: "Wales" },
    { id: 13, name: "South West" }
  ],
  subJurisdictions: [
    { id: 1, name: "Civil Court", jurisdictionName: "Civil" },
    { id: 2, name: "Family Court", jurisdictionName: "Family" },
    { id: 3, name: "Employment Tribunal", jurisdictionName: "Tribunal" },
    { id: 4, name: "Crown Court", jurisdictionName: "Crime" }
  ]
};

function buildOgLocation(overrides: Partial<OgLocation> = {}): OgLocation {
  return {
    locationId: 1,
    name: "Test Court",
    welshName: "Llys Prawf",
    locationType: "VENUE",
    email: "court@example.com",
    contactNo: "01234 567890",
    region: ["London"],
    jurisdiction: ["Civil"],
    jurisdictionType: ["Civil Court"],
    locationReferenceList: [{ provenance: "SNL", provenanceLocationId: "100", provenanceLocationType: "VENUE" }],
    ...overrides
  };
}

describe("normaliseOgLocations", () => {
  it("should map OG names to AI taxonomy IDs and resolve references with no issues", () => {
    // Act
    const result = normaliseOgLocations([buildOgLocation()], TAXONOMY);

    // Assert
    expect(result.issues).toEqual([]);
    expect(result.locations).toEqual([
      {
        locationId: 1,
        name: "Test Court",
        welshName: "Llys Prawf",
        email: "court@example.com",
        contactNo: "01234 567890",
        locationType: "VENUE",
        regionIds: [1],
        subJurisdictionIds: [1],
        references: [{ provenance: "SNL", provenanceLocationId: "100", provenanceLocationType: "VENUE" }],
        regionNames: ["London"],
        subJurisdictionNames: ["Civil Court"]
      }
    ]);
  });

  it("should apply the OG region map and sort locations by ID", () => {
    // Act
    const result = normaliseOgLocations(
      [
        buildOgLocation({ locationId: 5, name: "Second", welshName: "Ail", region: ["Wales and South West"], locationReferenceList: [] }),
        buildOgLocation({ locationId: 2, name: "First", welshName: "Cyntaf", locationReferenceList: [] })
      ],
      TAXONOMY
    );

    // Assert
    expect(result.locations.map((location) => location.locationId)).toEqual([2, 5]);
    expect(result.locations[1].regionIds).toEqual([5, 13]);
  });

  it("should merge duplicate records that agree", () => {
    // Act
    const result = normaliseOgLocations(
      [
        buildOgLocation({ region: ["London"] }),
        buildOgLocation({ region: ["Wales"], locationReferenceList: [{ provenance: "PDDA", provenanceLocationId: "445", provenanceLocationType: "venue" }] })
      ],
      TAXONOMY
    );

    // Assert
    expect(result.issues).toEqual([]);
    expect(result.locations).toHaveLength(1);
    expect(result.locations[0].regionIds).toEqual([1, 5]);
    expect(result.locations[0].references.map((reference) => reference.provenance)).toEqual(["SNL", "PDDA"]);
  });

  it("should give a blocking issue when duplicate records disagree", () => {
    // Act
    const result = normaliseOgLocations([buildOgLocation(), buildOgLocation({ email: "other@example.com" })], TAXONOMY);

    // Assert
    expect(result.issues).toContainEqual({ code: "og-rows-disagree", ogLocationId: 1 });
  });

  it("should not repeat a reference given on two duplicate records", () => {
    // Act
    const result = normaliseOgLocations([buildOgLocation(), buildOgLocation()], TAXONOMY);

    // Assert
    expect(result.locations[0].references).toHaveLength(1);
  });

  it("should give a blocking issue for each unmapped region and sub-jurisdiction, keeping the names for display", () => {
    // Act
    const result = normaliseOgLocations([buildOgLocation({ region: ["Atlantis"], jurisdictionType: ["Moon Court", "Civil Court"] })], TAXONOMY);

    // Assert
    expect(result.issues).toEqual(
      expect.arrayContaining([
        { code: "unmapped-region", ogLocationId: 1 },
        { code: "unmapped-sub-jurisdiction", ogLocationId: 1 }
      ])
    );
    expect(result.locations[0].regionNames).toEqual(["Atlantis"]);
    expect(result.locations[0].regionIds).toEqual([]);
    expect(result.locations[0].subJurisdictionIds).toEqual([1]);
  });

  it("should warn when the OG jurisdiction differs from the AI parent of a sub-jurisdiction", () => {
    // Act
    const result = normaliseOgLocations([buildOgLocation({ jurisdiction: ["Family"], jurisdictionType: ["Civil Court"] })], TAXONOMY);

    // Assert
    expect(result.issues).toEqual([{ code: "jurisdiction-mismatch", ogLocationId: 1 }]);
  });

  it("should add Employment Tribunal to an employment tribunal without a jurisdiction mismatch warning", () => {
    // Act
    const result = normaliseOgLocations(
      [buildOgLocation({ name: "Manchester Employment Tribunal", jurisdiction: ["Civil", "Family"], jurisdictionType: ["Civil Court", "Family Court"] })],
      TAXONOMY
    );

    // Assert
    expect(result.locations[0].subJurisdictionIds).toEqual([1, 2, 3]);
    expect(result.issues).toEqual([{ code: "employment-tribunal-added", ogLocationId: 1 }]);
  });

  it("should use the English name with a warning when the Welsh name is blank", () => {
    // Act
    const result = normaliseOgLocations([buildOgLocation({ welshName: null })], TAXONOMY);

    // Assert
    expect(result.locations[0].welshName).toBe("Test Court");
    expect(result.issues).toEqual([{ code: "welsh-name-blank", ogLocationId: 1 }]);
  });

  it("should accept OG's CSV form of a location type and block an unknown one", () => {
    // Act
    const recognised = normaliseOgLocations([buildOgLocation({ locationType: "owning hearing location" })], TAXONOMY);
    const unknown = normaliseOgLocations([buildOgLocation({ locationType: "BUILDING" })], TAXONOMY);
    const blank = normaliseOgLocations([buildOgLocation({ locationType: null })], TAXONOMY);

    // Assert
    expect(recognised.locations[0].locationType).toBe("OWNING_HEARING_LOCATION");
    expect(unknown.locations[0].locationType).toBeNull();
    expect(unknown.issues).toEqual([{ code: "unknown-location-type", ogLocationId: 1 }]);
    expect(blank.issues).toEqual([]);
  });

  it("should take the location type from the first row and warn, without blocking, when its rows disagree", () => {
    // Arrange
    const ogLocations = [
      buildOgLocation({ locationType: "venue" }),
      buildOgLocation({
        locationType: "owning hearing location",
        locationReferenceList: [{ provenance: "CP_CATH", provenanceLocationId: "B10JQ01", provenanceLocationType: "owning hearing location" }]
      })
    ];

    // Act
    const result = normaliseOgLocations(ogLocations, TAXONOMY);

    // Assert
    expect(result.locations[0].locationType).toBe("VENUE");
    expect(result.issues).toEqual([{ code: "location-type-rows-disagree", ogLocationId: 1 }]);
    expect(result.locations[0].references).toEqual([
      { provenance: "SNL", provenanceLocationId: "100", provenanceLocationType: "VENUE" },
      { provenance: "CP_CATH", provenanceLocationId: "B10JQ01", provenanceLocationType: "OWNING_HEARING_LOCATION" }
    ]);
  });

  it("should not warn when rows give the same location type in different forms", () => {
    // Act
    const result = normaliseOgLocations(
      [
        buildOgLocation({ locationType: "VENUE" }),
        buildOgLocation({
          locationType: "venue",
          locationReferenceList: [{ provenance: "PDDA", provenanceLocationId: "445", provenanceLocationType: "venue" }]
        })
      ],
      TAXONOMY
    );

    // Assert
    expect(result.issues).toEqual([]);
  });

  it("should warn about dropped references and block unknown provenance location types", () => {
    // Act
    const result = normaliseOgLocations(
      [
        buildOgLocation({
          locationReferenceList: [
            { provenance: "ListAssist", provenanceLocationId: "1", provenanceLocationType: "VENUE" },
            { provenance: "SNL", provenanceLocationId: "2", provenanceLocationType: "BUILDING" },
            { provenance: "SNL", provenanceLocationId: "3", provenanceLocationType: "VENUE" }
          ]
        })
      ],
      TAXONOMY
    );

    // Assert
    expect(result.issues).toEqual([
      { code: "reference-dropped", ogLocationId: 1 },
      { code: "unknown-provenance-type", ogLocationId: 1 }
    ]);
    expect(result.locations[0].references).toEqual([{ provenance: "SNL", provenanceLocationId: "3", provenanceLocationType: "VENUE" }]);
  });

  it("should keep a location with no region, sub-jurisdiction or reference, with a warning for each", () => {
    // Act
    const result = normaliseOgLocations([buildOgLocation({ region: [], jurisdiction: [], jurisdictionType: [], locationReferenceList: [] })], TAXONOMY);

    // Assert
    expect(result.locations).toHaveLength(1);
    expect(result.issues).toEqual([
      { code: "no-region", ogLocationId: 1 },
      { code: "no-sub-jurisdiction", ogLocationId: 1 },
      { code: "no-reference", ogLocationId: 1 }
    ]);
  });

  it("should block a reference shared by two OG locations", () => {
    // Act
    const result = normaliseOgLocations([buildOgLocation(), buildOgLocation({ locationId: 2, name: "Other", welshName: "Arall" })], TAXONOMY);

    // Assert
    expect(result.issues).toEqual([
      { code: "duplicate-reference", ogLocationId: 1 },
      { code: "duplicate-reference", ogLocationId: 2 }
    ]);
  });

  it("should block two OG locations sharing a name or Welsh name, ignoring case and spacing", () => {
    // Act
    const result = normaliseOgLocations(
      [
        buildOgLocation({ locationReferenceList: [] }),
        buildOgLocation({ locationId: 2, name: "test  COURT", welshName: "Arall", locationReferenceList: [] }),
        buildOgLocation({ locationId: 3, name: "Third", welshName: "llys prawf", locationReferenceList: [] })
      ],
      TAXONOMY
    );

    // Assert
    expect(result.issues).toEqual(
      expect.arrayContaining([
        { code: "duplicate-name", ogLocationId: 1 },
        { code: "duplicate-name", ogLocationId: 2 },
        { code: "duplicate-welsh-name", ogLocationId: 1 },
        { code: "duplicate-welsh-name", ogLocationId: 3 }
      ])
    );
  });
});
