import { describe, expect, it } from "vitest";
import type { CourtJourneyState } from "./journey.js";
import { cy } from "./locales/cy.js";
import { en } from "./locales/en.js";
import {
  buildCheckAnswerRows,
  buildCourtRegionItems,
  buildCourtSubJurisdictionGroups,
  buildErrorSummary,
  buildLocationTypeRadios,
  buildProvenanceRadios,
  getLocationTypeName,
  getProvenanceName
} from "./view-models.js";

const REGIONS = [
  { regionId: 1, name: "Wales", welshName: "Cymru" },
  { regionId: 2, name: "London", welshName: "Llundain" }
];

const JURISDICTIONS = [
  {
    jurisdictionId: 1,
    name: "Civil",
    welshName: "Sifil",
    subJurisdictions: [
      { subJurisdictionId: 1, name: "Civil Court", welshName: "Llys Sifil" },
      { subJurisdictionId: 2, name: "County Court", welshName: "Llys Sirol" }
    ]
  },
  { jurisdictionId: 2, name: "Crime", welshName: "Trosedd", subJurisdictions: [{ subJurisdictionId: 3, name: "Crown Court", welshName: "Llys y Goron" }] },
  { jurisdictionId: 3, name: "Empty", welshName: "Gwag", subJurisdictions: [] }
];

const STATE: CourtJourneyState = {
  locationId: 390,
  name: "Newport Court",
  welshName: "Llys Casnewydd",
  email: "",
  contactNo: "0123",
  regionIds: [2],
  subJurisdictionIds: [1, 3],
  removeReferenceIds: ["ref-1"],
  completedSteps: ["details", "regions", "subJurisdictions", "provenance"]
};

const EXISTING_REFERENCES = [
  { locationReferenceId: "ref-1", provenance: "SNL", provenanceLocationId: "1", provenanceLocationType: "VENUE" },
  { locationReferenceId: "ref-2", provenance: "PDDA", provenanceLocationId: "2", provenanceLocationType: "REGION" }
];

const LOOKUPS = { regions: REGIONS, jurisdictions: JURISDICTIONS, existingReferences: EXISTING_REFERENCES, locale: "en" };

describe("court maintenance view models", () => {
  describe("buildCourtRegionItems", () => {
    it("should build checked items in English", () => {
      // Act
      const items = buildCourtRegionItems(REGIONS, [2], "en");

      // Assert
      expect(items).toEqual([
        { value: "1", text: "Wales", checked: false },
        { value: "2", text: "London", checked: true }
      ]);
    });

    it("should use Welsh names for cy", () => {
      // Act
      const items = buildCourtRegionItems(REGIONS, [], "cy");

      // Assert
      expect(items.map((item) => item.text)).toEqual(["Cymru", "Llundain"]);
    });
  });

  describe("buildCourtSubJurisdictionGroups", () => {
    it("should give each jurisdiction a unique idPrefix and skip empty jurisdictions", () => {
      // Act
      const groups = buildCourtSubJurisdictionGroups(JURISDICTIONS, [3], "en");

      // Assert
      expect(groups.map((group) => group.idPrefix)).toEqual(["subJurisdictionIds-1", "subJurisdictionIds-2"]);
      expect(groups[1]).toEqual({
        jurisdictionId: 2,
        legend: "Crime",
        idPrefix: "subJurisdictionIds-2",
        items: [{ value: "3", text: "Crown Court", checked: true }]
      });
    });

    it("should use Welsh legends and labels for cy", () => {
      // Act
      const groups = buildCourtSubJurisdictionGroups(JURISDICTIONS, [], "cy");

      // Assert
      expect(groups[0].legend).toBe("Sifil");
      expect(groups[0].items.map((item) => item.text)).toEqual(["Llys Sifil", "Llys Sirol"]);
    });
  });

  describe("buildProvenanceRadios and buildLocationTypeRadios", () => {
    it("should list every allowed value and check the selected one", () => {
      // Act
      const provenances = buildProvenanceRadios("CP_CATH", en);
      const types = buildLocationTypeRadios("", en);

      // Assert
      expect(provenances.map((item) => item.value)).toEqual(["SNL", "COMMON_PLATFORM", "CP_CATH", "PDDA"]);
      expect(provenances.filter((item) => item.checked).map((item) => item.value)).toEqual(["CP_CATH"]);
      expect(types.map((item) => item.value)).toEqual(["VENUE", "REGION", "OWNING_HEARING_LOCATION", "NATIONAL"]);
      expect(types.some((item) => item.checked)).toBe(false);
    });

    it("should label each option with its name and give no hint", () => {
      // Act
      const provenances = buildProvenanceRadios("", en);
      const types = buildLocationTypeRadios("", en);

      // Assert
      expect(provenances.find((item) => item.value === "COMMON_PLATFORM")).toEqual({ value: "COMMON_PLATFORM", text: "Common Platform", checked: false });
      expect(types.find((item) => item.value === "OWNING_HEARING_LOCATION")).toEqual({
        value: "OWNING_HEARING_LOCATION",
        text: "Owning hearing location",
        checked: false
      });
    });

    it("should use the Welsh names for cy", () => {
      // Act
      const types = buildLocationTypeRadios("", cy);

      // Assert
      expect(types.find((item) => item.value === "VENUE")).toMatchObject({ text: cy.provenance.locationTypeNames.VENUE });
    });
  });

  describe("getProvenanceName and getLocationTypeName", () => {
    it("should return the name for a known code and the code itself for an unknown one", () => {
      // Act & Assert
      expect(getProvenanceName("CP_CATH", en)).toBe("CP-CaTH");
      expect(getProvenanceName("LEGACY", en)).toBe("LEGACY");
      expect(getLocationTypeName("NATIONAL", en)).toBe("National");
      expect(getLocationTypeName("OTHER", en)).toBe("OTHER");
    });
  });

  describe("buildCheckAnswerRows", () => {
    it("should list every add answer with a Change link and None for empty values", () => {
      // Act
      const rows = buildCheckAnswerRows(STATE, "add", LOOKUPS, en);

      // Assert
      expect(rows.map((row) => row.key.text)).toEqual([
        "Location ID",
        "Court or tribunal name",
        "Welsh court or tribunal name",
        "Email address",
        "Contact number",
        "Regions",
        "Sub-jurisdictions",
        "Provenance reference"
      ]);
      expect(rows.map((row) => row.value.text)).toEqual([
        "390",
        "Newport Court",
        "Llys Casnewydd",
        "None",
        "0123",
        "London",
        "Civil Court, Crown Court",
        "None"
      ]);
      expect(rows.map((row) => row.actions?.items[0].href)).toEqual([
        "/add-court-details?change=true",
        "/add-court-details?change=true",
        "/add-court-details?change=true",
        "/add-court-details?change=true",
        "/add-court-details?change=true",
        "/add-court-regions?change=true",
        "/add-court-sub-jurisdictions?change=true",
        "/add-court-provenance?change=true"
      ]);
      expect(rows[1].actions?.items[0]).toEqual({ href: "/add-court-details?change=true", text: "Change", visuallyHiddenText: "Court or tribunal name" });
    });

    it("should show the new reference", () => {
      // Act
      const rows = buildCheckAnswerRows(
        { ...STATE, newReferences: [{ provenance: "SNL", provenanceLocationId: "123", provenanceLocationType: "VENUE" }] },
        "add",
        LOOKUPS,
        en
      );

      // Assert
      expect(rows[7].value.text).toBe("SNL, 123, Venue");
    });

    it("should list every new reference in the update journey", () => {
      // Act
      const rows = buildCheckAnswerRows(
        {
          ...STATE,
          newReferences: [
            { provenance: "SNL", provenanceLocationId: "123", provenanceLocationType: "VENUE" },
            { provenance: "PDDA", provenanceLocationId: "456", provenanceLocationType: "REGION" }
          ]
        },
        "update",
        LOOKUPS,
        en
      );

      // Assert
      expect(rows[7]).toMatchObject({
        key: { text: "New provenance references" },
        value: { text: "SNL, 123, Venue; PDDA, 456, Region" },
        actions: { items: [{ href: "/update-court-provenance?change=true" }] }
      });
    });

    it("should have no Change link on the update location ID and add the removal row", () => {
      // Act
      const rows = buildCheckAnswerRows(STATE, "update", LOOKUPS, en);

      // Assert
      expect(rows[0].actions).toBeUndefined();
      expect(rows[7]).toMatchObject({ key: { text: "New provenance references" }, value: { text: "None" } });
      expect(rows[8]).toMatchObject({
        key: { text: "Provenance references to remove" },
        value: { text: "SNL, 1, Venue" },
        actions: { items: [{ href: "/update-court-provenance?change=true" }] }
      });
    });

    it("should leave out the removal row when no reference is being removed", () => {
      // Act
      const rows = buildCheckAnswerRows({ ...STATE, removeReferenceIds: [] }, "update", LOOKUPS, en);

      // Assert
      expect(rows).toHaveLength(8);
      expect(rows.map((row) => row.key.text)).not.toContain("Provenance references to remove");
    });

    it("should use Welsh content and names for cy", () => {
      // Act
      const rows = buildCheckAnswerRows(STATE, "add", { ...LOOKUPS, locale: "cy" }, cy);

      // Assert
      expect(rows[5].value.text).toBe("Llundain");
      expect(rows[3].value.text).toBe(cy.check.none);
    });
  });

  describe("buildErrorSummary", () => {
    it("should link each error to its field and resolve parameterised messages", () => {
      // Act
      const summary = buildErrorSummary(
        [
          { field: "locationId", key: "locationIdInUse", params: { locationId: 1, courtName: "Cardiff Court" } },
          { field: "regionIds", key: "regionsRequired" },
          { field: "provenanceLocationId", key: "referenceInUse", params: { courtName: "Cardiff Court" } }
        ],
        en
      );

      // Assert
      expect(summary.errorList).toEqual([
        { text: "Location ID 1 is already used by Cardiff Court", href: "#locationId" },
        { text: "Select at least one region", href: "#regionIds" },
        { text: "This provenance reference is already used by Cardiff Court", href: "#provenanceLocationId" }
      ]);
      expect(summary.fieldErrors.locationId).toEqual({ text: "Location ID 1 is already used by Cardiff Court" });
    });

    it("should link the sub-jurisdiction error to the first group's first checkbox", () => {
      // Act
      const summary = buildErrorSummary([{ field: "subJurisdictionIds", key: "subJurisdictionsRequired" }], en, 4);

      // Assert
      expect(summary.errorList).toEqual([{ text: "Select at least one sub-jurisdiction", href: "#subJurisdictionIds-4" }]);
    });

    it("should leave the save failure without a link and keep the first error per field", () => {
      // Act
      const summary = buildErrorSummary(
        [
          { field: "save", key: "saveFailed" },
          { field: "name", key: "nameRequired" },
          { field: "name", key: "nameInUse" }
        ],
        cy
      );

      // Assert
      expect(summary.errorList[0]).toEqual({ text: cy.errorMessages.saveFailed });
      expect(summary.fieldErrors.name).toEqual({ text: cy.errorMessages.nameRequired });
    });
  });
});
