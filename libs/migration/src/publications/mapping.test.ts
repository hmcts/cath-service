import { describe, expect, it } from "vitest";
import { mapPublication, PUBLICATION_EXCLUSION_REASON, PUBLICATION_FAILURE_REASON, supersedeKey } from "./mapping.js";
import type { PublicationReferenceData } from "./reference-data.js";
import type { SourcePublication } from "./source.js";

const REFERENCE: PublicationReferenceData = {
  locationIds: new Set([1, 240]),
  listTypeIdByName: new Map([
    ["CIVIL_DAILY_CAUSE_LIST", 999],
    ["SJP_PUBLIC_LIST", 998],
    ["CROWN_ADVANCED_PDDA_LIST", 997],
    ["INTERIM_APPLICATIONS_DAILY_CAUSE_LIST", 996],
    ["BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST", 995]
  ]),
  listTypes: []
};

function publication(overrides: Partial<SourcePublication> = {}): SourcePublication {
  return {
    artefactId: "1B2C3D4E-0000-4000-8000-000000000001",
    provenance: "SNL",
    sourceArtefactId: "list.json",
    type: "LIST",
    sensitivity: "PUBLIC",
    language: "ENGLISH",
    displayFrom: "2026-06-09T00:00:00Z",
    displayTo: "2026-06-20T00:00:00Z",
    listType: "CIVIL_DAILY_CAUSE_LIST",
    locationId: "240",
    contentDate: "2026-06-10T00:00:00Z",
    isFlatFile: false,
    payload: "https://pipsa.blob.core.windows.net/artefact/1b2c3d4e",
    lastReceivedDate: "2026-06-09T10:00:00Z",
    supersededCount: 2,
    searchData: [{ caseNumber: "C1", caseName: "A v B" }, { caseNumber: null, caseName: null }, { caseNumber: "C2" }],
    ...overrides
  };
}

describe("mapPublication", () => {
  it("should map every field, keeping the OG CaTH ID, dates and superseded count", () => {
    // Act
    const result = mapPublication(publication(), REFERENCE);

    // Assert
    expect(result).toEqual({
      kind: "mapped",
      artefact: {
        artefactId: "1b2c3d4e-0000-4000-8000-000000000001",
        type: "LIST",
        locationId: "240",
        listTypeId: 999,
        listTypeName: "CIVIL_DAILY_CAUSE_LIST",
        contentDate: new Date("2026-06-10T00:00:00Z"),
        sensitivity: "PUBLIC",
        language: "ENGLISH",
        displayFrom: new Date("2026-06-09T00:00:00Z"),
        displayTo: new Date("2026-06-20T00:00:00Z"),
        lastReceivedDate: new Date("2026-06-09T10:00:00Z"),
        isFlatFile: false,
        provenance: "SNL",
        supersededCount: 2,
        sourceArtefactId: "list.json"
      },
      search: [
        { caseNumber: "C1", caseName: "A v B" },
        { caseNumber: "C2", caseName: null }
      ]
    });
  });

  it("should look the list type up by name, whatever its numeric ID", () => {
    // Act
    const result = mapPublication(publication({ listType: "SJP_PUBLIC_LIST" }), REFERENCE);

    // Assert
    expect(result.kind === "mapped" && result.artefact.listTypeId).toBe(998);
  });

  it.each([
    ["BI_LINGUAL", "BILINGUAL"],
    ["BILINGUAL", "BILINGUAL"],
    ["WELSH", "WELSH"]
  ])("should map the language %s to %s", (language, expected) => {
    const result = mapPublication(publication({ language }), REFERENCE);
    expect(result.kind === "mapped" && result.artefact.language).toBe(expected);
  });

  it.each(["LIST", "LCSU"])("should keep the type %s", (type) => {
    const result = mapPublication(publication({ type }), REFERENCE);
    expect(result.kind === "mapped" && result.artefact.type).toBe(type);
  });

  it.each(["PUBLIC", "PRIVATE", "CLASSIFIED"])("should keep the sensitivity %s", (sensitivity) => {
    const result = mapPublication(publication({ sensitivity }), REFERENCE);
    expect(result.kind === "mapped" && result.artefact.sensitivity).toBe(sensitivity);
  });

  it("should take the content date as its London calendar date", () => {
    // Act
    const result = mapPublication(publication({ contentDate: "2026-06-09T23:00:00Z" }), REFERENCE);

    // Assert
    expect(result.kind === "mapped" && result.artefact.contentDate).toEqual(new Date("2026-06-10T00:00:00Z"));
  });

  it("should allow display dates to be absent", () => {
    // Act
    const result = mapPublication(publication({ displayFrom: null, displayTo: undefined, supersededCount: null, searchData: null }), REFERENCE);

    // Assert
    expect(result).toMatchObject({ kind: "mapped", artefact: { displayFrom: null, displayTo: null, supersededCount: 0 }, search: [] });
  });

  it.each([
    ["the extension of the OG CaTH blob", "hearing-list", "https://pipsa.blob.core.windows.net/artefact/abc.pdf", "hearing-list.pdf"],
    ["an encoded blob name", "hearing-list", "https://pipsa.blob.core.windows.net/artefact/a%20b.docx", "hearing-list.docx"],
    ["a blob path that is not a URL", "hearing-list", "artefact/abc.xlsx", "hearing-list.xlsx"],
    ["its own extension", "hearing-list.csv", "https://pipsa.blob.core.windows.net/artefact/abc.pdf", "hearing-list.csv"],
    ["no extension when neither has one", "hearing-list", "https://pipsa.blob.core.windows.net/artefact/abc", "hearing-list"],
    ["no extension when there is no blob", "hearing-list", null, "hearing-list"]
  ])("should give a flat file's source artefact ID %s", (_name, sourceArtefactId, payload, expected) => {
    // Act
    const result = mapPublication(publication({ isFlatFile: true, sourceArtefactId, payload }), REFERENCE);

    // Assert
    expect(result.kind === "mapped" && result.artefact.sourceArtefactId).toBe(expected);
  });

  it("should not add an extension to a JSON publication's source artefact ID", () => {
    const result = mapPublication(publication({ sourceArtefactId: "list", payload: "https://x/artefact/a.json" }), REFERENCE);
    expect(result.kind === "mapped" && result.artefact.sourceArtefactId).toBe("list");
  });

  it.each([
    ["an unknown list type", { listType: "E2E_UNKNOWN_LIST" }, PUBLICATION_FAILURE_REASON.LIST_TYPE_NOT_FOUND, "list type E2E_UNKNOWN_LIST"],
    ["no list type", { listType: undefined }, PUBLICATION_FAILURE_REASON.LIST_TYPE_NOT_FOUND, "list type (none)"],
    ["a location that is not a number", { locationId: "ABC240" }, PUBLICATION_FAILURE_REASON.LOCATION_NOT_FOUND, "location ABC240"],
    ["an unknown location", { locationId: "999999" }, PUBLICATION_FAILURE_REASON.LOCATION_NOT_FOUND, "location 999999"],
    ["no location", { locationId: undefined }, PUBLICATION_FAILURE_REASON.LOCATION_NOT_FOUND, "location (none)"],
    ["a judgements and outcomes publication", { type: "JUDGEMENTS_AND_OUTCOMES" }, PUBLICATION_FAILURE_REASON.UNMAPPED_TYPE, "type JUDGEMENTS_AND_OUTCOMES"],
    ["a judgement", { type: "JUDGEMENTS_AND_OUTCOMES" }, PUBLICATION_FAILURE_REASON.UNMAPPED_TYPE, "type JUDGEMENTS_AND_OUTCOMES"],
    ["no type", { type: undefined }, PUBLICATION_FAILURE_REASON.UNMAPPED_TYPE, "type (none)"],
    ["INTERNAL sensitivity", { sensitivity: "INTERNAL" }, PUBLICATION_FAILURE_REASON.UNMAPPED_SENSITIVITY, "sensitivity INTERNAL"],
    ["no sensitivity", { sensitivity: undefined }, PUBLICATION_FAILURE_REASON.UNMAPPED_SENSITIVITY, "sensitivity (none)"],
    ["an unknown language", { language: "FRENCH" }, PUBLICATION_FAILURE_REASON.UNMAPPED_LANGUAGE, "language FRENCH"],
    ["no language", { language: undefined }, PUBLICATION_FAILURE_REASON.UNMAPPED_LANGUAGE, "language (none)"],
    ["no content date", { contentDate: undefined }, PUBLICATION_FAILURE_REASON.INVALID_DATES, undefined],
    ["an invalid display-from date", { displayFrom: "tomorrow" }, PUBLICATION_FAILURE_REASON.INVALID_DATES, undefined],
    ["an invalid display-to date", { displayTo: "later" }, PUBLICATION_FAILURE_REASON.INVALID_DATES, undefined],
    ["no last received date", { lastReceivedDate: undefined }, PUBLICATION_FAILURE_REASON.INVALID_DATES, undefined],
    ["display-from after display-to", { displayFrom: "2026-06-21T00:00:00Z" }, PUBLICATION_FAILURE_REASON.INVALID_DATES, undefined]
  ])("should fail %s", (_name, overrides, reason, detail) => {
    expect(mapPublication(publication(overrides), REFERENCE)).toEqual({ kind: "failed", reason, detail });
  });
});

describe("supersedeKey", () => {
  it("should join the fields AI CaTH supersedes on", () => {
    expect(supersedeKey({ locationId: "240", listTypeId: 999, contentDate: new Date("2026-06-10T00:00:00Z"), language: "ENGLISH", provenance: "SNL" })).toBe(
      "240|999|2026-06-10|ENGLISH|SNL"
    );
  });

  it.each(["e2e-not-a-uuid", "", "1b2c3d4e-0000-4000-8000-00000000000g"])(
    "should fail an artefact ID that is not a UUID (%j) before anything else",
    (artefactId) => {
      expect(mapPublication(publication({ artefactId, listType: "UNKNOWN" }), REFERENCE)).toEqual({
        kind: "failed",
        reason: "INVALID_ARTEFACT_ID",
        detail: undefined
      });
    }
  );
  it("should map a general publication to a list", () => {
    // Act
    const result = mapPublication(publication({ type: "GENERAL_PUBLICATION" }), REFERENCE);

    // Assert
    expect(result).toMatchObject({ kind: "mapped", artefact: { type: "LIST" } });
  });

  it.each([
    ["CROWN_ADVANCE_PDDA_LIST", "CROWN_ADVANCED_PDDA_LIST", 997],
    ["INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST", "INTERIM_APPLICATIONS_DAILY_CAUSE_LIST", 996]
  ])("should map the renamed OG list type %s to AI CaTH's %s", (listType, aiName, aiId) => {
    // Act
    const result = mapPublication(publication({ listType }), REFERENCE);

    // Assert
    expect(result).toMatchObject({ kind: "mapped", artefact: { listTypeName: aiName, listTypeId: aiId } });
  });

  it.each([
    ["test court 996", { locationId: "996" }, PUBLICATION_EXCLUSION_REASON.TEST_LOCATION, "location 996"],
    ["test court 999", { locationId: "999" }, PUBLICATION_EXCLUSION_REASON.TEST_LOCATION, "location 999"],
    ["test court 5555", { locationId: "5555" }, PUBLICATION_EXCLUSION_REASON.TEST_LOCATION, "location 5555"],
    ["a NoMatch location", { locationId: "NoMatchB01OB00" }, PUBLICATION_EXCLUSION_REASON.NO_MATCH_LOCATION, "location NoMatchB01OB00"],
    ...["4", "5", "6", "7", "8", "10", "12"].map(
      (locationId) =>
        [`OG location ${locationId}`, { locationId }, PUBLICATION_EXCLUSION_REASON.OG_LOCATION_NOT_IN_REFERENCE_DATA, `location ${locationId}`] as const
    ),
    ["the RandomProvenance test provenance", { provenance: "RandomProvenance" }, PUBLICATION_EXCLUSION_REASON.TEST_PROVENANCE, "provenance RandomProvenance"],
    ["the EMULATOR test provenance", { provenance: "EMULATOR" }, PUBLICATION_EXCLUSION_REASON.TEST_PROVENANCE, "provenance EMULATOR"],
    ...["CROWN_DAILY_LIST", "CROWN_FIRM_LIST", "SSCS_DAILY_LIST"].map(
      (listType) => [`the deprecated ${listType}`, { listType }, PUBLICATION_EXCLUSION_REASON.DEPRECATED_LIST_TYPE, `list type ${listType}`] as const
    ),
    [
      "a JSON list type AI CaTH has no page for",
      { listType: "BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST" },
      PUBLICATION_EXCLUSION_REASON.LIST_TYPE_NOT_VIEWABLE,
      "list type BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST"
    ]
  ])("should exclude %s", (_, overrides, reason, detail) => {
    // Act
    const result = mapPublication(publication(overrides), REFERENCE);

    // Assert
    expect(result).toEqual({ kind: "excluded", reason, detail });
  });

  it("should still migrate a flat file of a list type AI CaTH has no page for", () => {
    // Act
    const result = mapPublication(publication({ listType: "BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST", isFlatFile: true }), REFERENCE);

    // Assert
    expect(result).toMatchObject({ kind: "mapped", artefact: { listTypeName: "BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST", isFlatFile: true } });
  });

  it("should exclude before any failure check, so a test court with a bad artefact ID and list type is excluded", () => {
    // Act
    const result = mapPublication(publication({ locationId: "999", artefactId: "not-a-uuid", listType: "UNKNOWN" }), REFERENCE);

    // Assert
    expect(result).toEqual({ kind: "excluded", reason: PUBLICATION_EXCLUSION_REASON.TEST_LOCATION, detail: "location 999" });
  });
});
