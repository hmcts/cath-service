import { describe, expect, it } from "vitest";
import { normaliseText, parseCourtDetailsForm, parseProvenanceForm, parseRemoveReferenceIds, selectOwnReferenceIds, toIdArray } from "./form-input.js";

describe("court form input", () => {
  describe("normaliseText", () => {
    it("should trim and collapse whitespace", () => {
      // Act & Assert
      expect(normaliseText("  Newport   Magistrates'\t Court \n")).toBe("Newport Magistrates' Court");
    });

    it("should turn a missing value into an empty string", () => {
      // Act & Assert
      expect(normaliseText(undefined)).toBe("");
      expect(normaliseText(null)).toBe("");
    });
  });

  describe("toIdArray", () => {
    it("should return an empty list when nothing is posted", () => {
      // Act & Assert
      expect(toIdArray(undefined)).toEqual([]);
      expect(toIdArray("")).toEqual([]);
    });

    it("should turn a single ticked box into a list", () => {
      // Act & Assert
      expect(toIdArray("3")).toEqual([3]);
    });

    it("should de-duplicate a list of IDs", () => {
      // Act & Assert
      expect(toIdArray(["1", "2", "1"])).toEqual([1, 2]);
    });

    it("should keep an ID outside the int4 range as NaN so it is rejected rather than overflowing the query", () => {
      // Act
      const result = toIdArray(["2147483647", "2147483648", "0"]);

      // Assert
      expect(result[0]).toBe(2147483647);
      expect(result.slice(1).every(Number.isNaN)).toBe(true);
    });

    it("should keep a non-numeric value as NaN so it can be rejected", () => {
      // Act
      const result = toIdArray(["1", "abc", "1.5"]);

      // Assert
      expect(result[0]).toBe(1);
      expect(result.slice(1).every(Number.isNaN)).toBe(true);
    });
  });

  describe("parseCourtDetailsForm", () => {
    it("should normalise every field in add mode", () => {
      // Act
      const result = parseCourtDetailsForm(
        { locationId: " 390 ", name: " Newport  Court ", welshName: "Llys  Casnewydd", email: " a@b.com ", contactNo: " 0123 " },
        "add"
      );

      // Assert
      expect(result).toEqual({ locationIdInput: "390", name: "Newport Court", welshName: "Llys Casnewydd", email: "a@b.com", contactNo: "0123" });
    });

    it("should ignore a posted location ID in update mode", () => {
      // Act
      const result = parseCourtDetailsForm({ locationId: "999", name: "Court", welshName: "Llys" }, "update");

      // Assert
      expect(result.locationIdInput).toBe("");
      expect(result.email).toBe("");
    });
  });

  describe("parseProvenanceForm", () => {
    it("should keep the reference fields when the answer is yes", () => {
      // Act
      const result = parseProvenanceForm({ addReference: "yes", provenance: "SNL", provenanceLocationId: " 123 ", provenanceLocationType: "VENUE" });

      // Assert
      expect(result).toEqual({ addReference: "yes", provenance: "SNL", provenanceLocationId: "123", provenanceLocationType: "VENUE" });
    });

    it("should discard the reference fields when the answer is no", () => {
      // Act
      const result = parseProvenanceForm({ addReference: "no", provenance: "SNL", provenanceLocationId: "123", provenanceLocationType: "VENUE" });

      // Assert
      expect(result).toEqual({ addReference: "no", provenance: "", provenanceLocationId: "", provenanceLocationType: "" });
    });

    it("should return an empty answer when nothing is posted", () => {
      // Act
      const result = parseProvenanceForm({});

      // Assert
      expect(result.addReference).toBe("");
    });
  });

  describe("parseRemoveReferenceIds", () => {
    it("should accept a single value or a list and drop blanks and duplicates", () => {
      // Act & Assert
      expect(parseRemoveReferenceIds({ removeReferenceIds: "ref-1" })).toEqual(["ref-1"]);
      expect(parseRemoveReferenceIds({ removeReferenceIds: ["ref-1", "", "ref-2", "ref-1"] })).toEqual(["ref-1", "ref-2"]);
      expect(parseRemoveReferenceIds({})).toEqual([]);
    });
  });

  describe("selectOwnReferenceIds", () => {
    it("should keep only IDs of the court's own references", () => {
      // Act
      const result = selectOwnReferenceIds(["ref-1", "other-court-ref"], [{ locationReferenceId: "ref-1" }, { locationReferenceId: "ref-2" }]);

      // Assert
      expect(result).toEqual(["ref-1"]);
    });
  });
});
