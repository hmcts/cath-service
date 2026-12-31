import { LOCATION_REFERENCE_PROVENANCES, LOCATION_REFERENCE_TYPES } from "@hmcts/location";
import { prisma } from "@hmcts/postgres-prisma";
import type { LocationReferenceEntry, ParsedLocationData, ValidationError } from "../model.js";

const HTML_TAG_REGEX = /<[^<>]*>/;

export async function validateLocationData(data: ParsedLocationData[]): Promise<ValidationError[]> {
  const rowErrors = data.flatMap((row, index) => validateRow(row, index + 1));
  const inFile = findInFileDuplicates(data);
  const databaseErrors = await findDatabaseDuplicates(data, inFile.duplicateNames, inFile.duplicateWelshNames);
  const subJurisdictionErrors = await findMissingSubJurisdictions(data);
  const regionErrors = await findMissingRegions(data);

  return [...rowErrors, ...inFile.errors, ...databaseErrors, ...subJurisdictionErrors, ...regionErrors];
}

function validateRow(row: ParsedLocationData, rowNumber: number): ValidationError[] {
  return [
    ...validateRequiredText(row.locationName, "LOCATION_NAME", rowNumber),
    ...validateRequiredText(row.welshLocationName, "WELSH_LOCATION_NAME", rowNumber),
    ...validateNoHtml(row.email, "EMAIL", rowNumber),
    ...validateNoHtml(row.contactNo, "CONTACT_NO", rowNumber),
    ...validateNotEmpty(row.subJurisdictionNames, `Row ${rowNumber}: SUB_JURISDICTION_NAME is required`),
    ...validateNotEmpty(row.regionNames, `Row ${rowNumber}: REGION_NAME is required`),
    ...validateNotEmpty(row.locationReferences, `Row ${rowNumber}: PROVENANCE, PROVENANCE_LOCATION_ID and PROVENANCE_LOCATION_TYPE are required`),
    ...row.locationReferences.flatMap((ref) => validateLocationReference(ref, rowNumber))
  ];
}

function validateRequiredText(value: string, field: string, rowNumber: number): ValidationError[] {
  if (!value) return [fileError(`Row ${rowNumber}: ${field} is required`)];
  return validateNoHtml(value, field, rowNumber);
}

function validateNoHtml(value: string, field: string, rowNumber: number): ValidationError[] {
  return value && HTML_TAG_REGEX.test(value) ? [fileError(`Row ${rowNumber}: ${field} contains HTML tags which are not allowed`)] : [];
}

function validateNotEmpty(values: unknown[], message: string): ValidationError[] {
  return values.length === 0 ? [fileError(message)] : [];
}

function validateLocationReference(ref: LocationReferenceEntry, rowNumber: number): ValidationError[] {
  return [
    ...validateAllowedValue(ref.provenance, "PROVENANCE", LOCATION_REFERENCE_PROVENANCES, rowNumber),
    ...(ref.provenanceLocationId ? [] : [fileError(`Row ${rowNumber}: PROVENANCE_LOCATION_ID is required`)]),
    ...validateAllowedValue(ref.provenanceLocationType, "PROVENANCE_LOCATION_TYPE", LOCATION_REFERENCE_TYPES, rowNumber)
  ];
}

function validateAllowedValue(value: string, field: string, allowed: readonly string[], rowNumber: number): ValidationError[] {
  if (!value) return [fileError(`Row ${rowNumber}: ${field} is required`)];
  if (!allowed.includes(value)) {
    return [fileError(`Row ${rowNumber}: ${field} "${value}" is invalid. Allowed values: ${allowed.join(", ")}`)];
  }
  return [];
}

function findInFileDuplicates(data: ParsedLocationData[]): InFileDuplicates {
  const locationNameToIds = new Map<string, Set<number>>();
  const welshLocationNameToIds = new Map<string, Set<number>>();
  const provenanceKeys = new Map<string, number>();
  const provenanceErrors: ValidationError[] = [];

  data.forEach((row, index) => {
    const rowNumber = index + 1;
    addNameId(locationNameToIds, row.locationName, row.locationId);
    addNameId(welshLocationNameToIds, row.welshLocationName, row.locationId);

    for (const ref of row.locationReferences) {
      if (!ref.provenance || !ref.provenanceLocationId) continue;

      const provenanceKey = `${ref.provenance}::${ref.provenanceLocationId}`;
      const firstRow = provenanceKeys.get(provenanceKey);
      if (firstRow === undefined) {
        provenanceKeys.set(provenanceKey, rowNumber);
      } else {
        provenanceErrors.push(
          fileError(
            `Duplicate (PROVENANCE, PROVENANCE_LOCATION_ID) combination "${ref.provenance}, ${ref.provenanceLocationId}" in the file (rows ${firstRow} and ${rowNumber})`
          )
        );
      }
    }
  });

  const duplicateNames = namesWithMultipleIds(locationNameToIds);
  const duplicateWelshNames = namesWithMultipleIds(welshLocationNameToIds);

  const nameErrors = [...duplicateNames].map((lowerName) => {
    const originalName = data.find((r) => r.locationName.toLowerCase() === lowerName)?.locationName;
    return fileError(`Location name "${originalName}" appears for multiple location IDs in the file`);
  });
  const welshNameErrors = [...duplicateWelshNames].map((lowerName) => {
    const originalName = data.find((r) => r.welshLocationName.toLowerCase() === lowerName)?.welshLocationName;
    return fileError(`Welsh location name "${originalName}" appears for multiple location IDs in the file`);
  });

  return { errors: [...provenanceErrors, ...nameErrors, ...welshNameErrors], duplicateNames, duplicateWelshNames };
}

function addNameId(nameToIds: Map<string, Set<number>>, name: string, locationId: number): void {
  if (!name) return;
  const lowerName = name.toLowerCase();
  const ids = nameToIds.get(lowerName) ?? new Set<number>();
  ids.add(locationId);
  nameToIds.set(lowerName, ids);
}

function namesWithMultipleIds(nameToIds: Map<string, Set<number>>): Set<string> {
  return new Set([...nameToIds].filter(([, ids]) => ids.size > 1).map(([name]) => name));
}

// Checks each unique name once, skipping names already flagged as in-file duplicates. The
// lookups run one at a time, in row order, so the error order matches the file.
async function findDatabaseDuplicates(data: ParsedLocationData[], duplicateNames: Set<string>, duplicateWelshNames: Set<string>): Promise<ValidationError[]> {
  const errors: ValidationError[] = [];
  const checkedNames = new Set<string>();
  const checkedWelshNames = new Set<string>();

  for (const [index, row] of data.entries()) {
    const rowNumber = index + 1;

    if (shouldCheckName(row.locationName, duplicateNames, checkedNames)) {
      const existingLocation = await prisma.location.findFirst({
        where: {
          name: { equals: row.locationName, mode: "insensitive" },
          locationId: { not: row.locationId }
        }
      });
      if (existingLocation) {
        errors.push(fileError(`Row ${rowNumber}: Location name "${row.locationName}" already exists in the database with a different location ID`));
      }
    }

    if (shouldCheckName(row.welshLocationName, duplicateWelshNames, checkedWelshNames)) {
      const existingLocation = await prisma.location.findFirst({
        where: {
          welshName: { equals: row.welshLocationName, mode: "insensitive" },
          locationId: { not: row.locationId }
        }
      });
      if (existingLocation) {
        errors.push(fileError(`Row ${rowNumber}: Welsh location name "${row.welshLocationName}" already exists in the database with a different location ID`));
      }
    }
  }

  return errors;
}

function shouldCheckName(name: string, inFileDuplicates: Set<string>, checked: Set<string>): boolean {
  if (!name) return false;
  const lowerName = name.toLowerCase();
  if (inFileDuplicates.has(lowerName) || checked.has(lowerName)) return false;
  checked.add(lowerName);
  return true;
}

async function findMissingSubJurisdictions(data: ParsedLocationData[]): Promise<ValidationError[]> {
  const names = uniqueNames(data, (row) => row.subJurisdictionNames);
  if (names.length === 0) return [];

  const existing = await prisma.subJurisdiction.findMany({ where: { name: { in: names } }, select: { name: true } });

  return missingNames(names, existing).map((missing) => {
    const rows = rowsContaining(data, (row) => row.subJurisdictionNames, missing);
    const text = `Sub-jurisdiction "${missing}" not found in reference data (rows: ${rows})`;
    return { text, html: `${text}. <a href="/jurisdiction-data" class="govuk-link">Manage jurisdiction data</a>`, href: "#file" };
  });
}

async function findMissingRegions(data: ParsedLocationData[]): Promise<ValidationError[]> {
  const names = uniqueNames(data, (row) => row.regionNames);
  if (names.length === 0) return [];

  const existing = await prisma.region.findMany({ where: { name: { in: names } }, select: { name: true } });

  return missingNames(names, existing).map((missing) => {
    const rows = rowsContaining(data, (row) => row.regionNames, missing);
    const text = `Region "${missing}" not found in reference data (rows: ${rows})`;
    return { text, html: `${text}. <a href="/region-data-create" class="govuk-link">Click here to add the region</a>`, href: "#file" };
  });
}

function uniqueNames(data: ParsedLocationData[], getNames: (row: ParsedLocationData) => string[]): string[] {
  return [...new Set(data.flatMap(getNames))];
}

function missingNames(names: string[], existing: { name: string }[]): string[] {
  const existingNames = new Set(existing.map((record) => record.name));
  return names.filter((name) => !existingNames.has(name));
}

function rowsContaining(data: ParsedLocationData[], getNames: (row: ParsedLocationData) => string[], name: string): string {
  return data
    .map((row, index) => ({ row, rowNumber: index + 1 }))
    .filter(({ row }) => getNames(row).includes(name))
    .map(({ rowNumber }) => rowNumber)
    .join(", ");
}

function fileError(text: string): ValidationError {
  return { text, href: "#file" };
}

interface InFileDuplicates {
  errors: ValidationError[];
  duplicateNames: Set<string>;
  duplicateWelshNames: Set<string>;
}
