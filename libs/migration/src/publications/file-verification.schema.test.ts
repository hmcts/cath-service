import { describe, expect, it } from "vitest";
import { validatePayload } from "./file-verification.js";
import type { PublicationReferenceData } from "./reference-data.js";

// The real list type validators, so the detail is checked against what they actually report
const LIST_TYPES = [
  { id: 1, name: "SJP_PUBLIC_LIST", friendlyName: "SJP public list" },
  { id: 2, name: "IAC_DAILY_LIST", friendlyName: "IAC daily list" }
];
const REFERENCE: PublicationReferenceData = { locationIds: new Set(), listTypeIdByName: new Map(), listTypes: LIST_TYPES };
const SENTINEL = "SENTINEL-PARTY-NAME";

describe("validatePayload with the real list type validators", () => {
  it.each([
    ["an object-error validator (SJP public)", 1],
    ["a string-error validator (IAC daily)", 2]
  ])("should name a path and rule but never a payload value, for %s", async (_, listTypeId) => {
    // Arrange
    const payload = { document: { publicationDate: SENTINEL }, courtLists: [{ courtHouse: { courtHouseName: SENTINEL, courtRoom: SENTINEL } }] };

    // Act
    const result = await validatePayload(payload, listTypeId, REFERENCE);

    // Assert
    expect(result.kind).toBe("invalid");
    expect(result).toMatchObject({ detail: expect.stringMatching(/^schema: \/\S* .+/) });
    expect(JSON.stringify(result)).not.toContain(SENTINEL);
  });
});
