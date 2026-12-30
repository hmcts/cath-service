import Papa from "papaparse";
import type { CsvRow, LocationReferenceEntry, ParsedLocationData } from "../model.js";

const REQUIRED_HEADERS = [
  "LOCATION_ID",
  "LOCATION_NAME",
  "WELSH_LOCATION_NAME",
  "EMAIL",
  "CONTACT_NO",
  "SUB_JURISDICTION_NAME",
  "REGION_NAME",
  "PROVENANCE",
  "PROVENANCE_LOCATION_ID",
  "PROVENANCE_LOCATION_TYPE"
];

export interface ParseResult {
  success: boolean;
  data: ParsedLocationData[];
  errors: string[];
}

export function parseCsv(fileBuffer: Buffer): ParseResult {
  let csvText = fileBuffer.toString("utf-8");
  const errors: string[] = [];

  // Remove BOM if present
  if (csvText.charCodeAt(0) === 0xfeff) {
    csvText = csvText.substring(1);
  }

  console.log("First 200 chars of CSV:", csvText.substring(0, 200));
  console.log("File size:", fileBuffer.length, "bytes");

  const parseResult = Papa.parse<CsvRow>(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header: string) => header.trim(),
    transform: (value: string) => value.trim()
  });

  // Filter out delimiter auto-detection warnings - these are not real errors
  const realErrors = parseResult.errors.filter((err: any) => !err.message.includes("Unable to auto-detect delimiting character"));

  if (realErrors.length > 0) {
    return {
      success: false,
      data: [],
      errors: realErrors.map((err: any) => `CSV parsing error at row ${err.row}: ${err.message}`)
    };
  }

  const headers = parseResult.meta.fields || [];
  console.log("Detected headers:", headers);
  console.log("Required headers:", REQUIRED_HEADERS);

  const missingHeaders = REQUIRED_HEADERS.filter((required) => !headers.includes(required));

  if (missingHeaders.length > 0) {
    console.log("Missing headers:", missingHeaders);
    errors.push(`Missing required columns: ${missingHeaders.join(", ")}`);
    return { success: false, data: [], errors };
  }

  const parsedData: ParsedLocationData[] = [];

  parseResult.data.forEach((row, index) => {
    const result = parseRow(row, index + 2);
    if (typeof result === "string") {
      errors.push(result);
    } else {
      parsedData.push(result);
    }
  });

  if (errors.length > 0) {
    return { success: false, data: [], errors };
  }

  return { success: true, data: parsedData, errors: [] };
}

function parseRow(row: CsvRow, rowNumber: number): ParsedLocationData | string {
  if (!row.LOCATION_ID?.trim()) {
    return `Row ${rowNumber}: LOCATION_ID is required`;
  }

  const locationId = Number.parseInt(row.LOCATION_ID.trim(), 10);
  if (Number.isNaN(locationId)) {
    return `Row ${rowNumber}: LOCATION_ID must be a valid integer`;
  }

  return {
    locationId,
    locationName: trimOrEmpty(row.LOCATION_NAME),
    welshLocationName: trimOrEmpty(row.WELSH_LOCATION_NAME),
    email: trimOrEmpty(row.EMAIL),
    contactNo: trimOrEmpty(row.CONTACT_NO),
    subJurisdictionNames: splitNonEmpty(row.SUB_JURISDICTION_NAME),
    regionNames: splitNonEmpty(row.REGION_NAME),
    locationReferences: parseLocationReferences(row)
  };
}

function trimOrEmpty(value: string | undefined): string {
  return value ? value.trim() : "";
}

function splitTrimmed(value: string | undefined): string[] {
  return value ? value.split(";").map((part) => part.trim()) : [];
}

function splitNonEmpty(value: string | undefined): string[] {
  return splitTrimmed(value).filter((part) => part.length > 0);
}

function parseLocationReferences(row: CsvRow): LocationReferenceEntry[] {
  const provenances = splitTrimmed(row.PROVENANCE);
  const provenanceLocationIds = splitTrimmed(row.PROVENANCE_LOCATION_ID);
  const provenanceLocationTypes = splitTrimmed(row.PROVENANCE_LOCATION_TYPE);
  const refCount = Math.max(provenances.length, provenanceLocationIds.length, provenanceLocationTypes.length);

  return Array.from({ length: refCount }, (_, i) => ({
    provenance: provenances[i] ?? "",
    provenanceLocationId: provenanceLocationIds[i] ?? "",
    provenanceLocationType: provenanceLocationTypes[i] ?? ""
  })).filter((ref) => ref.provenance || ref.provenanceLocationId || ref.provenanceLocationType);
}
