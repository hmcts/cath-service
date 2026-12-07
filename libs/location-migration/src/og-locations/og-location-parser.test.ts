import { describe, expect, it } from "vitest";
import { parseOgLocations } from "./og-location-parser.js";

const SECRET_VALUE = "Secret Court Name";
// The columns OG's LocationCsv writes, in its declaration order
const OG_HEADERS = [
  "P&I ID",
  "COURT DESC",
  "REGION",
  "JURISDICTION",
  "JURISDICTION TYPE",
  "PROVENANCE",
  "PROVENANCE LOCATION ID",
  "PROVENANCE LOCATION TYPE",
  "WELSH COURT DESC",
  "WELSH REGION",
  "WELSH JURISDICTION",
  "WELSH JURISDICTION TYPE",
  "EMAIL",
  "CONTACT NO"
] as const;

function buildRow(overrides: Partial<Record<(typeof OG_HEADERS)[number], string>> = {}): Record<string, string> {
  return {
    "P&I ID": "1",
    "COURT DESC": " Oxford Combined Court Centre ",
    REGION: "South East",
    JURISDICTION: "Civil; Family",
    "JURISDICTION TYPE": "Civil Court; Family Court; ",
    PROVENANCE: "SNL",
    "PROVENANCE LOCATION ID": "100",
    "PROVENANCE LOCATION TYPE": "venue",
    "WELSH COURT DESC": "Canolfan Llysoedd Cyfun Rhydychen",
    "WELSH REGION": "De-ddwyrain Lloegr",
    "WELSH JURISDICTION": "Sifil; Teulu",
    "WELSH JURISDICTION TYPE": "Llys Sifil; Llys Teulu",
    EMAIL: "court@example.com",
    "CONTACT NO": " ",
    ...overrides
  };
}

// OpenCSV quotes every field and ends lines with \n
function toCsv(rows: Record<string, string>[], headers: readonly string[] = OG_HEADERS): string {
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  return [headers.map(quote).join(","), ...rows.map((row) => headers.map((header) => quote(row[header] ?? "")).join(","))].map((line) => `${line}\n`).join("");
}

describe("parseOgLocations", () => {
  it("should parse a row into one location with a single reference, trimming text and splitting lists", () => {
    // Act
    const result = parseOgLocations(toCsv([buildRow()]));

    // Assert
    expect(result).toEqual({
      kind: "valid",
      locations: [
        {
          locationId: 1,
          name: "Oxford Combined Court Centre",
          welshName: "Canolfan Llysoedd Cyfun Rhydychen",
          locationType: "venue",
          email: "court@example.com",
          contactNo: null,
          region: ["South East"],
          jurisdiction: ["Civil", "Family"],
          jurisdictionType: ["Civil Court", "Family Court"],
          locationReferenceList: [{ provenance: "SNL", provenanceLocationId: "100", provenanceLocationType: "venue" }]
        }
      ]
    });
  });

  it("should return one record per row when a location has two references", () => {
    // Arrange
    const csv = toCsv([
      buildRow(),
      buildRow({ PROVENANCE: "CP_CATH", "PROVENANCE LOCATION ID": "B10JQ00", "PROVENANCE LOCATION TYPE": "owning hearing location" })
    ]);

    // Act
    const result = parseOgLocations(csv);

    // Assert
    expect(result.kind).toBe("valid");
    const locations = result.kind === "valid" ? result.locations : [];
    expect(locations.map((location) => location.locationId)).toEqual([1, 1]);
    expect(locations.map((location) => location.locationReferenceList)).toEqual([
      [{ provenance: "SNL", provenanceLocationId: "100", provenanceLocationType: "venue" }],
      [{ provenance: "CP_CATH", provenanceLocationId: "B10JQ00", provenanceLocationType: "owning hearing location" }]
    ]);
    expect(locations.map((location) => location.locationType)).toEqual(["venue", "owning hearing location"]);
  });

  it("should match headers by name whatever their case, order or a leading byte order mark", () => {
    // Arrange
    const headers = ["\uFEFFp&i id", ...[...OG_HEADERS.slice(1)].reverse().map((header) => header.toLowerCase())];
    const row = Object.fromEntries(Object.entries(buildRow()).map(([header, value]) => [header === "P&I ID" ? "\uFEFFp&i id" : header.toLowerCase(), value]));

    // Act
    const result = parseOgLocations(toCsv([row], headers));

    // Assert
    expect(result).toEqual(parseOgLocations(toCsv([buildRow()])));
  });

  it("should keep commas, quotes and line breaks inside quoted cells", () => {
    // Act
    const result = parseOgLocations(toCsv([buildRow({ "COURT DESC": 'Court, "Annexe"\nBuilding' })]));

    // Assert
    expect(result.kind === "valid" && result.locations[0].name).toBe('Court, "Annexe"\nBuilding');
  });

  it("should keep blank provenance cells as empty strings so the reference rules can drop them", () => {
    // Act
    const result = parseOgLocations(toCsv([buildRow({ PROVENANCE: " ", "PROVENANCE LOCATION ID": "", "PROVENANCE LOCATION TYPE": "" })]));

    // Assert
    expect(result.kind === "valid" && result.locations[0]).toMatchObject({
      locationType: null,
      locationReferenceList: [{ provenance: "", provenanceLocationId: "", provenanceLocationType: "" }]
    });
  });

  it("should return no locations for a header row with no data rows", () => {
    // Act & Assert
    expect(parseOgLocations(toCsv([]))).toEqual({ kind: "valid", locations: [] });
  });

  it.each([
    ["an empty body", "", "body is empty"],
    ["a blank body", " \n ", "body is empty"],
    [
      "a non-CSV body",
      `<html>${SECRET_VALUE}</html>`,
      `missing columns: ${OG_HEADERS.filter((header) => !header.startsWith("WELSH ") || header === "WELSH COURT DESC").join(", ")}`
    ],
    [
      "a missing column",
      toCsv(
        [buildRow()],
        OG_HEADERS.filter((header) => header !== "EMAIL")
      ),
      "missing columns: EMAIL"
    ],
    ["a non-integer P&I ID", toCsv([buildRow(), buildRow({ "P&I ID": SECRET_VALUE })]), "data row 2: P&I ID is not an integer"],
    ["a decimal P&I ID", toCsv([buildRow({ "P&I ID": "1.5" })]), "data row 1: P&I ID is not an integer"],
    ["a blank COURT DESC", toCsv([buildRow({ "COURT DESC": "  " })]), "data row 1: COURT DESC is blank"],
    ["a row with too few cells", `${toCsv([buildRow()])}"2","${SECRET_VALUE}"\n`, "data row 2: TooFewFields"],
    ["an unterminated quote", `${toCsv([buildRow()])}"3","${SECRET_VALUE}`, "MissingQuotes"]
  ])("should reject %s, naming the row and column but not the value", (_label, csv, reason) => {
    // Act
    const result = parseOgLocations(csv);

    // Assert
    expect(result).toEqual({ kind: "invalid", reason });
    expect(JSON.stringify(result)).not.toContain(SECRET_VALUE);
  });
});
