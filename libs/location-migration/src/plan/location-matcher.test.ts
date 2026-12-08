import { describe, expect, it } from "vitest";
import { isTestLocation, type MatchableLocation, matchLocations, toNameKey } from "./location-matcher.js";

function location(locationId: number, name: string, overrides: Partial<MatchableLocation> = {}): MatchableLocation {
  return { locationId, name, welshName: `W ${name}`, references: [], ...overrides };
}

function pairIds(result: ReturnType<typeof matchLocations>) {
  return result.pairs.map(({ og, ai, pass }) => ({ og: og.locationId, ai: ai.locationId, pass }));
}

describe("location-matcher", () => {
  describe("toNameKey", () => {
    it("should trim, collapse internal whitespace and ignore case", () => {
      // Act & Assert
      expect(toNameKey("  Oxford   Combined\tCourt ")).toBe("oxford combined court");
    });
  });

  describe("isTestLocation", () => {
    it.each(["E2E_1700000000_Court", "SMOKE_TEST_LOCATION_1", "uicsm9x2kab Oxford Combined Court Centre"])("should exempt %j", (name) => {
      // Act & Assert
      expect(isTestLocation(name)).toBe(true);
    });

    it.each(["Oxford Combined Court Centre", "uic Court", "e2e_court", "uicshort Court"])("should not exempt %j", (name) => {
      // Act & Assert
      expect(isTestLocation(name)).toBe(false);
    });
  });

  describe("matchLocations", () => {
    it("should match the same ID with a corroborating name in pass 1", () => {
      // Act
      const result = matchLocations([location(1, "Court A")], [location(1, "court a")]);

      // Assert
      expect(pairIds(result)).toEqual([{ og: 1, ai: 1, pass: 1 }]);
      expect(result.issues).toEqual([]);
    });

    it("should match the same ID corroborated by the Welsh name or a reference in pass 1", () => {
      // Act
      const result = matchLocations(
        [location(1, "Renamed", { welshName: "Llys" }), location(2, "Renamed Two", { references: [{ provenance: "SNL", provenanceLocationId: "9" }] })],
        [location(1, "Old", { welshName: "llys" }), location(2, "Old Two", { references: [{ provenance: "SNL", provenanceLocationId: "9" }] })]
      );

      // Assert
      expect(pairIds(result)).toEqual([
        { og: 1, ai: 1, pass: 1 },
        { og: 2, ai: 2, pass: 1 }
      ]);
    });

    it("should match by name or reference among unmatched locations in pass 2, which is an ID change", () => {
      // Act
      const result = matchLocations(
        [location(300, "Oxford"), location(301, "Leeds", { references: [{ provenance: "PDDA", provenanceLocationId: "1" }] })],
        [location(1, "Oxford"), location(6, "Leeds Old", { references: [{ provenance: "PDDA", provenanceLocationId: "1" }] })]
      );

      // Assert
      expect(pairIds(result)).toEqual([
        { og: 300, ai: 1, pass: 2 },
        { og: 301, ai: 6, pass: 2 }
      ]);
    });

    it("should prefer a name match under another ID to an ID-only match", () => {
      // Act
      const result = matchLocations([location(1, "Birmingham"), location(7, "Oxford")], [location(1, "Oxford")]);

      // Assert
      expect(pairIds(result)).toEqual([{ og: 7, ai: 1, pass: 2 }]);
      expect(result.unmatchedOg.map((og) => og.locationId)).toEqual([1]);
    });

    it("should match by ID only in pass 3 with a warning", () => {
      // Act
      const result = matchLocations([location(4, "New Name")], [location(4, "Old Name")]);

      // Assert
      expect(pairIds(result)).toEqual([{ og: 4, ai: 4, pass: 3 }]);
      expect(result.issues).toEqual([{ code: "matched-by-id-only", ogLocationId: 4, aiLocationId: 4 }]);
    });

    it("should warn when a pass 2 match agrees on a reference but on neither name", () => {
      // Act
      const result = matchLocations(
        [location(301, "Leeds", { references: [{ provenance: "PDDA", provenanceLocationId: "1" }] })],
        [location(6, "Leeds Old", { references: [{ provenance: "PDDA", provenanceLocationId: "1" }] })]
      );

      // Assert
      expect(pairIds(result)).toEqual([{ og: 301, ai: 6, pass: 2 }]);
      expect(result.issues).toEqual([{ code: "matched-by-reference-only", ogLocationId: 301, aiLocationId: 6 }]);
    });

    it("should not treat the reference the old seed made up for an AI location as evidence of a match", () => {
      // Act
      const result = matchLocations(
        [location(40, "Real Court", { references: [{ provenance: "SNL", provenanceLocationId: "107" }] })],
        [location(7, "Seeded Court", { references: [{ provenance: "SNL", provenanceLocationId: "107" }] })]
      );

      // Assert
      expect(result.pairs).toEqual([]);
      expect(result.unmatchedOg.map((og) => og.locationId)).toEqual([40]);
      expect(result.unmatchedAi.map((ai) => ai.locationId)).toEqual([7]);
    });

    it("should still match on a real SNL reference that does not follow the seed pattern", () => {
      // Act
      const result = matchLocations(
        [location(40, "Real Court", { references: [{ provenance: "SNL", provenanceLocationId: "108" }] })],
        [location(7, "Old Court", { references: [{ provenance: "SNL", provenanceLocationId: "108" }] })]
      );

      // Assert
      expect(pairIds(result)).toEqual([{ og: 40, ai: 7, pass: 2 }]);
    });

    it("should leave unmatched locations on each side", () => {
      // Act
      const result = matchLocations([location(1, "Only OG")], [location(2, "Only AI")]);

      // Assert
      expect(result.pairs).toEqual([]);
      expect(result.unmatchedOg.map((og) => og.locationId)).toEqual([1]);
      expect(result.unmatchedAi.map((ai) => ai.locationId)).toEqual([2]);
    });

    it("should block an OG location that matches more than one AI location", () => {
      // Act
      const result = matchLocations(
        [location(10, "Court", { welshName: "Llys B" })],
        [location(1, "Court", { welshName: "Other" }), location(2, "Different", { welshName: "Llys B" })]
      );

      // Assert
      expect(result.pairs).toEqual([]);
      expect(result.issues).toEqual([
        { code: "ambiguous-match", ogLocationId: 10, aiLocationId: 1 },
        { code: "ambiguous-match", ogLocationId: 10, aiLocationId: 2 }
      ]);
    });

    it("should block an AI location matched by more than one OG location, and not fall back to an ID match", () => {
      // Act
      const result = matchLocations(
        [location(5, "Court", { welshName: "Llys A" }), location(8, "Other", { welshName: "W Court" }), location(6, "Unrelated")],
        [location(6, "Court", { welshName: "W Court" })]
      );

      // Assert
      expect(result.pairs).toEqual([]);
      expect(result.issues).toEqual([
        { code: "ambiguous-match", ogLocationId: 5, aiLocationId: 6 },
        { code: "ambiguous-match", ogLocationId: 8, aiLocationId: 6 }
      ]);
    });
  });
});
