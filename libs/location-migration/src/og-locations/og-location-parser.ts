import { OG_LOCATION_CSV_HEADERS, type OgLocationCsvRow, splitOgList, toOgLocationCsvHeader, toOgLocationId } from "@hmcts/location";
import Papa from "papaparse";

// Reasons are logged, so they name rows and columns only, never cell values
export function parseOgLocations(csv: string): OgLocationParseResult {
  if (csv.trim() === "") {
    return { kind: "invalid", reason: "body is empty" };
  }

  const parsed = Papa.parse<OgLocationCsvRow>(csv, { header: true, delimiter: ",", skipEmptyLines: true, transformHeader: toOgLocationCsvHeader });
  const fields = parsed.meta.fields ?? [];
  const missing = OG_LOCATION_CSV_HEADERS.filter((header) => !fields.includes(header));
  if (missing.length > 0) {
    return { kind: "invalid", reason: `missing columns: ${missing.join(", ")}` };
  }

  const [error] = parsed.errors;
  if (error) {
    // Papa counts the header row in a quote error's row, but not in a field mismatch's
    const row = error.type === "FieldMismatch" && error.row !== undefined ? `data row ${error.row + 1}: ` : "";
    return { kind: "invalid", reason: `${row}${error.code}` };
  }

  const locations: OgLocation[] = [];
  for (const [index, row] of parsed.data.entries()) {
    const location = parseRow(row);
    if (typeof location === "string") {
      return { kind: "invalid", reason: `data row ${index + 1}: ${location}` };
    }
    locations.push(location);
  }
  return { kind: "valid", locations };
}

function parseRow(row: OgLocationCsvRow): OgLocation | string {
  const locationId = parseLocationId(row["P&I ID"]);
  if (locationId === undefined) {
    return "P&I ID is not an integer";
  }
  const name = toText(row["COURT DESC"]);
  if (!name) {
    return "COURT DESC is blank";
  }

  return {
    locationId,
    name,
    welshName: toText(row["WELSH COURT DESC"]),
    // OG sets a location's type from the provenance location type of its reference
    locationType: toText(row["PROVENANCE LOCATION TYPE"]),
    email: toText(row.EMAIL),
    contactNo: toText(row["CONTACT NO"]),
    region: splitOgList(row.REGION),
    jurisdiction: splitOgList(row.JURISDICTION),
    jurisdictionType: splitOgList(row["JURISDICTION TYPE"]),
    locationReferenceList: [
      {
        provenance: toText(row.PROVENANCE) ?? "",
        provenanceLocationId: toText(row["PROVENANCE LOCATION ID"]) ?? "",
        provenanceLocationType: toText(row["PROVENANCE LOCATION TYPE"]) ?? ""
      }
    ]
  };
}

function parseLocationId(value: string): number | undefined {
  try {
    return toOgLocationId(value);
  } catch {
    return undefined;
  }
}

function toText(value: string | undefined): string | null {
  const text = (value ?? "").trim();
  return text === "" ? null : text;
}

export interface OgLocationReference {
  provenance: string;
  provenanceLocationId: string;
  provenanceLocationType: string;
}

export interface OgLocation {
  locationId: number;
  name: string;
  welshName: string | null;
  locationType: string | null;
  email: string | null;
  contactNo: string | null;
  region: string[];
  jurisdiction: string[];
  jurisdictionType: string[];
  locationReferenceList: OgLocationReference[];
}

export type OgLocationParseResult = { kind: "valid"; locations: OgLocation[] } | { kind: "invalid"; reason: string };
