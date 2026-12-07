// The columns of OG data-management's location export (LocationCsv, one row per location reference) that AI CaTH reads
export const OG_LOCATION_CSV_HEADERS = [
  "P&I ID",
  "COURT DESC",
  "REGION",
  "JURISDICTION",
  "JURISDICTION TYPE",
  "PROVENANCE",
  "PROVENANCE LOCATION ID",
  "PROVENANCE LOCATION TYPE",
  "WELSH COURT DESC",
  "EMAIL",
  "CONTACT NO"
] as const;
const LIST_SEPARATOR = ";";

export function toOgLocationCsvHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, "")
    .trim()
    .toUpperCase();
}

// OG joins list columns with "; "
export function splitOgList(value: string | undefined): string[] {
  return (value ?? "")
    .split(LIST_SEPARATOR)
    .map((item) => item.trim())
    .filter(Boolean);
}

export type OgLocationCsvHeader = (typeof OG_LOCATION_CSV_HEADERS)[number];

export type OgLocationCsvRow = Record<OgLocationCsvHeader, string>;
