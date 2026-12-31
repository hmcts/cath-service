import { describe, expect, it } from "vitest";
import { normaliseText, parseCourtDetailsForm, parseProvenanceForm, selectOwnReferenceIds, toFormText, toIdArray } from "./form-input.js";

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

  describe("toFormText", () => {
    it("should keep a posted string as it is", () => {
      // Act & Assert
      expect(toFormText(" ref-1 ")).toBe(" ref-1 ");
    });

    it("should join a repeated field with commas", () => {
      // Act & Assert
      expect(toFormText(["1", "2"])).toBe("1,2");
    });

    it("should stringify numbers and booleans", () => {
      // Act & Assert
      expect(toFormText(3)).toBe("3");
      expect(toFormText(false)).toBe("false");
    });

    it("should treat a missing or nested object value as empty", () => {
      // Act & Assert
      expect(toFormText(undefined)).toBe("");
      expect(toFormText(null)).toBe("");
      expect(toFormText({ id: "1" })).toBe("");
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
    it("should trim the reference fields", () => {
      // Act
      const result = parseProvenanceForm({ provenance: "SNL", provenanceLocationId: " 123 ", provenanceLocationType: "VENUE" });

      // Assert
      expect(result).toEqual({ provenance: "SNL", provenanceLocationId: "123", provenanceLocationType: "VENUE" });
    });

    it("should return empty fields when nothing is posted", () => {
      // Act
      const result = parseProvenanceForm({});

      // Assert
      expect(result).toEqual({ provenance: "", provenanceLocationId: "", provenanceLocationType: "" });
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
