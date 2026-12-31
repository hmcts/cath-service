import { describe, expect, it } from "vitest";
import type { CourtDetailsInput, ProvenanceFormInput } from "./form-input.js";
import { parseLocationId, validateCourtDetails, validateProvenanceReference, validateRegionSelection, validateSubJurisdictionSelection } from "./validation.js";

const VALID_DETAILS: CourtDetailsInput = {
  locationIdInput: "390",
  name: "Newport Magistrates' Court",
  welshName: "Llys Ynadon Casnewydd",
  email: "",
  contactNo: ""
};

const VALID_REFERENCE: ProvenanceFormInput = {
  provenance: "SNL",
  provenanceLocationId: "123",
  provenanceLocationType: "VENUE"
};

function keysFor(errors: { key: string }[]) {
  return errors.map((error) => error.key);
}

describe("court validation", () => {
  describe("validateCourtDetails", () => {
    it("should accept valid details", () => {
      // Act & Assert
      expect(validateCourtDetails(VALID_DETAILS, "add")).toEqual([]);
    });

    it("should require the location ID and both names", () => {
      // Act
      const errors = validateCourtDetails({ locationIdInput: "", name: "", welshName: "", email: "", contactNo: "" }, "add");

      // Assert
      expect(errors).toEqual([
        { field: "locationId", key: "locationIdRequired" },
        { field: "name", key: "nameRequired" },
        { field: "welshName", key: "welshNameRequired" }
      ]);
    });

    it.each(["12a", "1.5", "-3", "1e3", "+4"])("should reject the non-whole-number location ID %s", (locationIdInput) => {
      // Act
      const errors = validateCourtDetails({ ...VALID_DETAILS, locationIdInput }, "add");

      // Assert
      expect(keysFor(errors)).toEqual(["locationIdNotWholeNumber"]);
    });

    it.each([
      ["0", ["locationIdOutOfRange"]],
      ["1", []],
      ["2147483647", []],
      ["2147483648", ["locationIdOutOfRange"]]
    ])("should check the range boundary for location ID %s", (locationIdInput, expected) => {
      // Act
      const errors = validateCourtDetails({ ...VALID_DETAILS, locationIdInput }, "add");

      // Assert
      expect(keysFor(errors)).toEqual(expected);
    });

    it("should not check the location ID in update mode", () => {
      // Act
      const errors = validateCourtDetails({ ...VALID_DETAILS, locationIdInput: "" }, "update");

      // Assert
      expect(errors).toEqual([]);
    });

    it("should reject HTML in every text field", () => {
      // Act
      const errors = validateCourtDetails(
        { ...VALID_DETAILS, name: "<script>alert(1)</script>", welshName: "<b>Llys</b>", email: "<i>a@b.com</i>", contactNo: "<p>0123</p>" },
        "add"
      );

      // Assert
      expect(keysFor(errors)).toEqual(["nameHtml", "welshNameHtml", "emailHtml", "contactNoHtml"]);
    });

    it("should check the email format only when an email is given", () => {
      // Act
      const invalid = validateCourtDetails({ ...VALID_DETAILS, email: "not-an-email" }, "add");
      const valid = validateCourtDetails({ ...VALID_DETAILS, email: "court@justice.gov.uk" }, "add");

      // Assert
      expect(invalid).toEqual([{ field: "email", key: "emailInvalid" }]);
      expect(valid).toEqual([]);
    });

    it.each(["clerk@justice.gov.uk", "a@b.c", "user.name+tag@example.com", "first.last@sub.example.co.uk"])("should accept the email %j", (email) => {
      // Act
      const errors = validateCourtDetails({ ...VALID_DETAILS, email }, "add");

      // Assert
      expect(errors).toEqual([]);
    });

    it.each(["a@b..c", "a@.b.c", "a@b.c."])("should reject the email %j, which has an empty domain label", (email) => {
      // Act
      const errors = validateCourtDetails({ ...VALID_DETAILS, email }, "add");

      // Assert
      expect(errors).toEqual([{ field: "email", key: "emailInvalid" }]);
    });

    it.each([
      "clerk@justice",
      "a@.b",
      "a@b.",
      "a@.",
      "@b.c",
      "a@",
      "a@@b.c",
      "a@b@c.d",
      "clerk @justice.gov.uk",
      "clerk@justice.gov.uk ",
      "a@b.c\n",
      "clerk.justice.gov.uk"
    ])("should reject the email %j", (email) => {
      // Act
      const errors = validateCourtDetails({ ...VALID_DETAILS, email }, "add");

      // Assert
      expect(errors).toEqual([{ field: "email", key: "emailInvalid" }]);
    });

    it("should reject a long run of dots in the email without backtracking", () => {
      // Arrange
      const email = `a@${".".repeat(50_000)}@`;
      const start = performance.now();

      // Act
      const errors = validateCourtDetails({ ...VALID_DETAILS, email }, "add");

      // Assert
      expect(errors).toEqual([{ field: "email", key: "emailInvalid" }]);
      expect(performance.now() - start).toBeLessThan(500);
    });
  });

  describe("parseLocationId", () => {
    it("should return the number for a valid ID and null otherwise", () => {
      // Act & Assert
      expect(parseLocationId("390")).toBe(390);
      expect(parseLocationId("0")).toBeNull();
      expect(parseLocationId("abc")).toBeNull();
    });
  });

  describe("validateRegionSelection", () => {
    it("should require at least one region", () => {
      // Act & Assert
      expect(validateRegionSelection([], [1, 2])).toEqual([{ field: "regionIds", key: "regionsRequired" }]);
    });

    it("should reject an unknown or non-numeric region ID", () => {
      // Act & Assert
      expect(validateRegionSelection([1, 99], [1, 2])).toEqual([{ field: "regionIds", key: "regionUnknown" }]);
      expect(validateRegionSelection([Number.NaN], [1, 2])).toEqual([{ field: "regionIds", key: "regionUnknown" }]);
    });

    it("should accept known region IDs", () => {
      // Act & Assert
      expect(validateRegionSelection([1, 2], [1, 2])).toEqual([]);
    });
  });

  describe("validateSubJurisdictionSelection", () => {
    it("should require at least one sub-jurisdiction", () => {
      // Act & Assert
      expect(validateSubJurisdictionSelection([], [1])).toEqual([{ field: "subJurisdictionIds", key: "subJurisdictionsRequired" }]);
    });

    it("should reject an unknown sub-jurisdiction ID", () => {
      // Act & Assert
      expect(validateSubJurisdictionSelection([5], [1])).toEqual([{ field: "subJurisdictionIds", key: "subJurisdictionUnknown" }]);
    });

    it("should accept known sub-jurisdiction IDs", () => {
      // Act & Assert
      expect(validateSubJurisdictionSelection([1], [1])).toEqual([]);
    });
  });

  describe("validateProvenanceReference", () => {
    it("should accept a complete reference", () => {
      // Act & Assert
      expect(validateProvenanceReference(VALID_REFERENCE)).toEqual([]);
    });

    it("should give an error for each missing reference field", () => {
      // Act
      const errors = validateProvenanceReference({ provenance: "", provenanceLocationId: "", provenanceLocationType: "" });

      // Assert
      expect(keysFor(errors)).toEqual(["provenanceRequired", "provenanceLocationIdRequired", "provenanceLocationTypeRequired"]);
    });

    it("should give errors on both radios when only the provenance location ID is filled", () => {
      // Act
      const errors = validateProvenanceReference({ provenance: "", provenanceLocationId: "123", provenanceLocationType: "" });

      // Assert
      expect(errors).toEqual([
        { field: "provenance", key: "provenanceRequired" },
        { field: "provenanceLocationType", key: "provenanceLocationTypeRequired" }
      ]);
    });

    it("should reject values outside the allowed lists", () => {
      // Act
      const errors = validateProvenanceReference({ ...VALID_REFERENCE, provenance: "MADE_UP", provenanceLocationType: "COUNTY" });

      // Assert
      expect(keysFor(errors)).toEqual(["provenanceInvalid", "provenanceLocationTypeInvalid"]);
    });

    it("should reject HTML and an over-long provenance location ID", () => {
      // Act
      const html = validateProvenanceReference({ ...VALID_REFERENCE, provenanceLocationId: "<script>" });
      const long = validateProvenanceReference({ ...VALID_REFERENCE, provenanceLocationId: "x".repeat(256) });

      // Assert
      expect(keysFor(html)).toEqual(["provenanceLocationIdHtml"]);
      expect(keysFor(long)).toEqual(["provenanceLocationIdTooLong"]);
    });
  });
});
