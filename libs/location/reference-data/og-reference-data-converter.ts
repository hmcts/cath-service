import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import { type OgLocationCsvRow, splitOgList, toOgLocationCsvHeader } from "../src/og-reference-data/og-location-csv.js";
import {
  EMPLOYMENT_TRIBUNAL_SUB_JURISDICTION,
  findDisagreements,
  findDuplicateReferences,
  normaliseRegionNames,
  normaliseSubJurisdictionNames,
  type ResolvedReference,
  referenceKey,
  resolveReferences,
  toOgLocationId,
  withEmploymentTribunal
} from "../src/og-reference-data/og-location-rules.js";

// Converts an OG CaTH (pip) location reference data export into the CSV format that
// System Admin > Reference data upload accepts, keeping OG's location IDs.
// Run it through convert-og-reference-data.ts.

// Taken from one row per location, so every row for that location must agree on them
const LOCATION_FIELDS: (keyof OgLocationCsvRow)[] = ["COURT DESC", "WELSH COURT DESC", "EMAIL", "CONTACT NO"];
const OUTPUT_HEADERS = [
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

export function convertOgReferenceData({ inputPath, outputPath, reportPath }: ConversionPaths): string {
  const conversion = convert(readOgExport(inputPath));
  writeFileSync(outputPath, `${Papa.unparse({ fields: OUTPUT_HEADERS, data: conversion.rows }, { quotes: true, newline: "\n" })}\n`);
  writeFileSync(reportPath, buildReport(path.basename(inputPath), path.basename(outputPath), conversion));
  return `${conversion.ogLocationCount} OG locations -> ${conversion.rows.length} written to ${outputPath}, ${conversion.excluded.length} excluded`;
}

function readOgExport(filePath: string): OgLocationCsvRow[] {
  return Papa.parse<OgLocationCsvRow>(readFileSync(filePath, "utf8"), { header: true, skipEmptyLines: true, transformHeader: toOgLocationCsvHeader }).data;
}

function convert(ogRows: OgLocationCsvRow[]): Conversion {
  const rowsById = new Map<number, OgLocationCsvRow[]>();
  for (const row of ogRows) {
    const id = toOgLocationId(row["P&I ID"]);
    rowsById.set(id, [...(rowsById.get(id) ?? []), row]);
  }
  for (const [id, locationRows] of rowsById) assertRowsAgree(id, locationRows);

  const conversion: Conversion = { ogLocationCount: rowsById.size, rows: [], excluded: [], droppedReferences: [], employmentTribunalAdded: [] };
  const kept: { locationId: number; references: ResolvedReference[] }[] = [];
  const sortedIds = [...rowsById.keys()].sort((a, b) => a - b);

  for (const id of sortedIds) {
    const locationRows = rowsById.get(id) ?? [];
    const name = locationRows[0]["COURT DESC"].trim();
    const label = `${id} — ${name}`;
    const { references, dropped } = toReferences(id, label, locationRows);
    const regions = normaliseRegionNames(locationRows.flatMap((row) => splitOgList(row.REGION)));
    const ogSubJurisdictions = normaliseSubJurisdictionNames(locationRows.flatMap((row) => splitOgList(row["JURISDICTION TYPE"])));

    const reasons = [
      references.length === 0 && "no valid reference",
      ogSubJurisdictions.length === 0 && "no sub-jurisdiction",
      regions.length === 0 && "no region"
    ].filter((reason): reason is string => Boolean(reason));
    if (reasons.length > 0) {
      conversion.excluded.push(`${label} (${reasons.join(", ")})`);
      continue;
    }

    conversion.droppedReferences.push(...dropped);
    const { subJurisdictions, isAdded } = withEmploymentTribunal(name, ogSubJurisdictions);
    if (isAdded) {
      conversion.employmentTribunalAdded.push(`${label} (OG: ${ogSubJurisdictions.join("; ")})`);
    }

    kept.push({ locationId: id, references });
    conversion.rows.push([
      String(id),
      name,
      locationRows[0]["WELSH COURT DESC"].trim(),
      locationRows[0].EMAIL.trim(),
      locationRows[0]["CONTACT NO"].trim(),
      subJurisdictions.join(";"),
      regions.join(";"),
      references.map((reference) => reference.provenance).join(";"),
      references.map((reference) => reference.provenanceLocationId).join(";"),
      references.map((reference) => reference.provenanceLocationType).join(";")
    ]);
  }

  assertUniqueReferences(kept);
  return conversion;
}

function assertRowsAgree(id: number, locationRows: OgLocationCsvRow[]): void {
  const [disagreement] = findDisagreements(locationRows, LOCATION_FIELDS);
  if (disagreement) {
    throw new Error(`OG location ${id}: rows disagree on ${disagreement.field}: ${disagreement.values.map(quote).join(", ")}`);
  }
}

function quote(value: string): string {
  return `"${value}"`;
}

function toReferences(id: number, label: string, locationRows: OgLocationCsvRow[]): { references: ResolvedReference[]; dropped: string[] } {
  const resolved = resolveReferences(
    id,
    locationRows.map((row) => ({
      provenance: row.PROVENANCE,
      provenanceLocationId: row["PROVENANCE LOCATION ID"],
      provenanceLocationType: row["PROVENANCE LOCATION TYPE"]
    }))
  );
  if (resolved.unknownTypes.length > 0) {
    throw new Error(`${label}: unknown provenance location type "${resolved.unknownTypes[0]}"`);
  }
  const dropped = resolved.dropped.map((reference) =>
    reference.reason === "invalid"
      ? `${label}: ${reference.provenance || "(blank)"} "${reference.provenanceLocationId}" (invalid provenance or blank ID)`
      : `${label}: ${referenceKey(reference)} (duplicate — kept on ${reference.ownerLocationId})`
  );
  return { references: resolved.references, dropped };
}

// A reference shared by two kept locations would fail the upload; name them so an owner can be
// added to REFERENCE_OWNER rather than producing a CSV that cannot be loaded.
function assertUniqueReferences(kept: { locationId: number; references: ResolvedReference[] }[]): void {
  const clashes = findDuplicateReferences(kept).map(
    ({ key, firstLocationId, secondLocationId }) => `${key} is on locations ${firstLocationId} and ${secondLocationId}`
  );
  if (clashes.length > 0) {
    throw new Error(`Duplicate provenance references, add an owner to REFERENCE_OWNER:\n${clashes.join("\n")}`);
  }
}

function buildReport(inputName: string, outputName: string, conversion: Conversion): string {
  return [
    `# OG CaTH to AI CaTH reference data conversion: ${outputName}`,
    "",
    `Source: ${inputName}. ${conversion.ogLocationCount} OG locations, ${conversion.rows.length} written, ${conversion.excluded.length} excluded.`,
    "",
    "Normalised: Nothern Ireland to Northern Ireland; Wales and South West to Wales;South West; West Yorkshire to Yorkshire; " +
      "Lands Registration to Land Registration; Residential Property Tribunal to First-tier Tribunal (Property Chamber) - Residential Property Division; " +
      "provenance location types upper-cased.",
    "",
    `## Deliberate deviations from OG: ${EMPLOYMENT_TRIBUNAL_SUB_JURISDICTION} sub-jurisdiction added (${conversion.employmentTribunalAdded.length})`,
    "",
    ...listOrNone(conversion.employmentTribunalAdded),
    "",
    `## Excluded locations (${conversion.excluded.length})`,
    "",
    ...listOrNone(conversion.excluded),
    "",
    `## Dropped references on kept locations (${conversion.droppedReferences.length})`,
    "",
    ...listOrNone(conversion.droppedReferences),
    ""
  ].join("\n");
}

function listOrNone(items: string[]): string[] {
  return items.length > 0 ? items.map((item) => `- ${item}`) : ["None."];
}

interface ConversionPaths {
  inputPath: string;
  outputPath: string;
  reportPath: string;
}

interface Conversion {
  ogLocationCount: number;
  rows: string[][];
  excluded: string[];
  droppedReferences: string[];
  employmentTribunalAdded: string[];
}
