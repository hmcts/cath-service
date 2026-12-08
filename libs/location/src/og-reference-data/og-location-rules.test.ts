import { describe, expect, it } from "vitest";
import {
  findDisagreements,
  findDuplicateReferences,
  normaliseRegionNames,
  normaliseSubJurisdictionNames,
  referenceKey,
  resolveReferences,
  toOgLocationId,
  withEmploymentTribunal
} from "./og-location-rules.js";

describe("og-location-rules", () => {
  describe("normaliseRegionNames", () => {
    it("should map OG region names to AI CaTH region names and remove duplicates", () => {
      // Act
      const result = normaliseRegionNames(["Wales and South West", "Nothern Ireland", "West Yorkshire", "Wales", "London"]);

      // Assert
      expect(result).toEqual(["Wales", "South West", "Northern Ireland", "Yorkshire", "London"]);
    });
  });

  describe("normaliseSubJurisdictionNames", () => {
    it("should map OG jurisdiction type names to AI CaTH sub-jurisdiction names", () => {
      // Act
      const result = normaliseSubJurisdictionNames(["Residential Property Tribunal", "First-Tier Tribunal (Lands Registration Tribunal)", "Crown Court"]);

      // Assert
      expect(result).toEqual([
        "First-tier Tribunal (Property Chamber) - Residential Property Division",
        "First-Tier Tribunal (Land Registration Tribunal)",
        "Crown Court"
      ]);
    });
  });

  describe("withEmploymentTribunal", () => {
    it("should add Employment Tribunal to a court named Employment Tribunal that lacks it", () => {
      // Act
      const result = withEmploymentTribunal("Manchester Employment Tribunal", ["Civil Court", "Family Court"]);

      // Assert
      expect(result).toEqual({ subJurisdictions: ["Civil Court", "Family Court", "Employment Tribunal"], isAdded: true });
    });

    it("should not add it twice or to other courts", () => {
      // Act & Assert
      expect(withEmploymentTribunal("Leeds Employment Tribunal", ["Employment Tribunal"])).toEqual({
        subJurisdictions: ["Employment Tribunal"],
        isAdded: false
      });
      expect(withEmploymentTribunal("Leeds Crown Court", ["Crown Court"])).toEqual({ subJurisdictions: ["Crown Court"], isAdded: false });
    });
  });

  describe("resolveReferences", () => {
    it("should keep valid references, trimmed, with the location type upper-cased", () => {
      // Act
      const result = resolveReferences(3, [
        { provenance: " SNL ", provenanceLocationId: " 100 ", provenanceLocationType: "venue" },
        { provenance: "PDDA", provenanceLocationId: "445", provenanceLocationType: "owning hearing location" }
      ]);

      // Assert
      expect(result).toEqual({
        references: [
          { provenance: "SNL", provenanceLocationId: "100", provenanceLocationType: "VENUE" },
          { provenance: "PDDA", provenanceLocationId: "445", provenanceLocationType: "OWNING_HEARING_LOCATION" }
        ],
        dropped: [],
        unknownTypes: []
      });
    });

    it("should drop a reference with an invalid provenance or a blank provenance ID", () => {
      // Act
      const result = resolveReferences(10, [
        { provenance: "ListAssist", provenanceLocationId: "10", provenanceLocationType: "venue" },
        { provenance: "SNL", provenanceLocationId: " ", provenanceLocationType: "venue" }
      ]);

      // Assert
      expect(result.references).toEqual([]);
      expect(result.dropped).toEqual([
        { provenance: "ListAssist", provenanceLocationId: "10", reason: "invalid" },
        { provenance: "SNL", provenanceLocationId: "", reason: "invalid" }
      ]);
    });

    it("should keep a shared reference only on its owner", () => {
      // Arrange
      const shared = { provenance: "COMMON_PLATFORM", provenanceLocationId: "0", provenanceLocationType: "venue" };

      // Act
      const owner = resolveReferences(9, [shared]);
      const other = resolveReferences(195, [shared]);

      // Assert
      expect(owner.references).toHaveLength(1);
      expect(other.references).toEqual([]);
      expect(other.dropped).toEqual([{ provenance: "COMMON_PLATFORM", provenanceLocationId: "0", reason: "duplicate", ownerLocationId: 9 }]);
    });

    it("should report an unknown provenance location type without keeping the reference", () => {
      // Act
      const result = resolveReferences(1, [{ provenance: "SNL", provenanceLocationId: "1", provenanceLocationType: " building " }]);

      // Assert
      expect(result.references).toEqual([]);
      expect(result.unknownTypes).toEqual(["building"]);
    });
  });

  describe("findDuplicateReferences", () => {
    it("should return each reference held by more than one location", () => {
      // Act
      const result = findDuplicateReferences([
        { locationId: 1, references: [{ provenance: "SNL", provenanceLocationId: "100" }] },
        { locationId: 2, references: [{ provenance: "SNL", provenanceLocationId: "100" }] },
        { locationId: 3, references: [{ provenance: "PDDA", provenanceLocationId: "100" }] }
      ]);

      // Assert
      expect(result).toEqual([{ key: "SNL::100", firstLocationId: 1, secondLocationId: 2 }]);
    });

    it("should return nothing when every reference is unique", () => {
      // Act & Assert
      expect(findDuplicateReferences([{ locationId: 1, references: [{ provenance: "SNL", provenanceLocationId: "1" }] }])).toEqual([]);
    });
  });

  describe("findDisagreements", () => {
    it("should return each field whose trimmed values differ", () => {
      // Act
      const result = findDisagreements(
        [
          { name: "Court", email: "a@example.com", phone: null },
          { name: " Court ", email: "b@example.com", phone: "" }
        ],
        ["name", "email", "phone"]
      );

      // Assert
      expect(result).toEqual([{ field: "email", values: ["a@example.com", "b@example.com"] }]);
    });
  });

  describe("toOgLocationId", () => {
    it("should parse an integer ID with surrounding spaces and leading zeros", () => {
      // Act & Assert
      expect(toOgLocationId(" 007 ")).toBe(7);
    });

    it.each(["9a", "NaN", "", "3.5", "-1"])("should throw for %j", (rawId) => {
      // Act & Assert
      expect(() => toOgLocationId(rawId)).toThrow(`OG location ID "${rawId}" is not an integer`);
    });
  });

  describe("referenceKey", () => {
    it("should join provenance and provenance location ID", () => {
      // Act & Assert
      expect(referenceKey({ provenance: "SNL", provenanceLocationId: "1" })).toBe("SNL::1");
    });
  });
});
