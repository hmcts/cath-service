import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import Papa from "papaparse";

// Converts an OG CaTH (pip) location reference data export into the CSV format that
// System Admin > Reference data upload accepts, keeping OG's location IDs.
//
// Usage: tsx convert-og-reference-data.ts <og-export.csv> <output.csv> <report.md>
//
// The raw OG exports must never be committed: pass them in from outside the repo.

const VALID_PROVENANCES = ["SNL", "COMMON_PLATFORM", "CP_CATH", "PDDA"];
const TYPE_MAP: Record<string, string> = {
  venue: "VENUE",
  "owning hearing location": "OWNING_HEARING_LOCATION",
  national: "NATIONAL",
  region: "REGION"
};
const REGION_MAP: Record<string, string[]> = {
  "Nothern Ireland": ["Northern Ireland"],
  "Wales and South West": ["Wales", "South West"],
  "West Yorkshire": ["Yorkshire"]
};
const SUB_JURISDICTION_MAP: Record<string, string> = {
  "First-Tier Tribunal (Lands Registration Tribunal)": "First-Tier Tribunal (Land Registration Tribunal)",
  "Residential Property Tribunal": "First-tier Tribunal (Property Chamber) - Residential Property Division"
};
// OG gives some provenance references to more than one location, which AI CaTH's unique
// (provenance, provenance_location_id) constraint rejects. The listed location keeps the
// reference; every other location carrying it loses that reference.
const REFERENCE_OWNER: Record<string, string> = {
  "COMMON_PLATFORM::0": "9",
  "CP_CATH::B16BG00": "178",
  "CP_CATH::B10JQ00": "36"
};
// OG files courts such as Manchester Employment Tribunal under Civil and Family only, so the
// AI CaTH employment tribunal list types (linked to this sub-jurisdiction) could not be
// published to them. Adding it is a deliberate deviation from OG, listed in the report.
const EMPLOYMENT_TRIBUNAL_SUB_JURISDICTION = "Employment Tribunal";
const EMPLOYMENT_TRIBUNAL_NAME = /employment tribunal/i;
// Taken from one row per location, so every row for that location must agree on them
const LOCATION_FIELDS: (keyof OgRow)[] = ["COURT DESC", "WELSH COURT DESC", "EMAIL", "CONTACT NO"];
const INTEGER_ID = /^\d+$/;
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

const [inputPath, outputPath, reportPath] = process.argv.slice(2);
if (!inputPath || !outputPath || !reportPath) {
  console.error("Usage: tsx convert-og-reference-data.ts <og-export.csv> <output.csv> <report.md>");
  process.exit(1);
}

try {
  const conversion = convert(readOgExport(inputPath));
  writeFileSync(outputPath, `${Papa.unparse({ fields: OUTPUT_HEADERS, data: conversion.rows }, { quotes: true, newline: "\n" })}\n`);
  writeFileSync(reportPath, buildReport(path.basename(inputPath), path.basename(outputPath), conversion));
  console.log(`${conversion.ogLocationCount} OG locations -> ${conversion.rows.length} written to ${outputPath}, ${conversion.excluded.length} excluded`);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

function readOgExport(filePath: string): OgRow[] {
  const text = readFileSync(filePath, "utf8").replace(/^﻿/, "");
  return Papa.parse<OgRow>(text, { header: true, skipEmptyLines: true }).data;
}

function convert(ogRows: OgRow[]): Conversion {
  const rowsById = new Map<string, OgRow[]>();
  for (const row of ogRows) {
    const id = toLocationId(row["P&I ID"]);
    rowsById.set(id, [...(rowsById.get(id) ?? []), row]);
  }
  for (const [id, locationRows] of rowsById) assertRowsAgree(id, locationRows);

  const conversion: Conversion = { ogLocationCount: rowsById.size, rows: [], excluded: [], droppedReferences: [], employmentTribunalAdded: [] };
  const sortedIds = [...rowsById.keys()].sort((a, b) => Number(a) - Number(b));

  for (const id of sortedIds) {
    const locationRows = rowsById.get(id) ?? [];
    const name = locationRows[0]["COURT DESC"].trim();
    const label = `${id} — ${name}`;
    const { references, dropped } = toReferences(id, label, locationRows);
    const regions = unique(locationRows.flatMap((row) => splitList(row.REGION)).flatMap((region) => REGION_MAP[region] ?? [region]));
    const ogSubJurisdictions = unique(locationRows.flatMap((row) => splitList(row["JURISDICTION TYPE"])).map((sub) => SUB_JURISDICTION_MAP[sub] ?? sub));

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
    const needsEmploymentTribunal = EMPLOYMENT_TRIBUNAL_NAME.test(name) && !ogSubJurisdictions.includes(EMPLOYMENT_TRIBUNAL_SUB_JURISDICTION);
    const subJurisdictions = needsEmploymentTribunal ? [...ogSubJurisdictions, EMPLOYMENT_TRIBUNAL_SUB_JURISDICTION] : ogSubJurisdictions;
    if (needsEmploymentTribunal) {
      conversion.employmentTribunalAdded.push(`${label} (OG: ${ogSubJurisdictions.join("; ")})`);
    }

    conversion.rows.push([
      id,
      name,
      locationRows[0]["WELSH COURT DESC"].trim(),
      locationRows[0].EMAIL.trim(),
      locationRows[0]["CONTACT NO"].trim(),
      subJurisdictions.join(";"),
      regions.join(";"),
      references.map((reference) => reference.provenance).join(";"),
      references.map((reference) => reference.provenanceLocationId).join(";"),
      references.map((reference) => reference.type).join(";")
    ]);
  }

  assertUniqueReferences(conversion.rows);
  return conversion;
}

function toLocationId(rawId: string): string {
  const id = rawId.trim();
  if (!INTEGER_ID.test(id)) {
    throw new Error(`OG location ID "${rawId}" is not an integer`);
  }
  return String(Number(id));
}

function assertRowsAgree(id: string, locationRows: OgRow[]): void {
  for (const field of LOCATION_FIELDS) {
    const values = unique(locationRows.map((row) => row[field].trim()));
    if (values.length > 1) {
      throw new Error(`OG location ${id}: rows disagree on ${field}: ${values.map((value) => `"${value}"`).join(", ")}`);
    }
  }
}

function toReferences(id: string, label: string, locationRows: OgRow[]): { references: Reference[]; dropped: string[] } {
  const dropped: string[] = [];
  const references = locationRows.flatMap((row) => {
    const provenance = row.PROVENANCE.trim();
    const provenanceLocationId = row["PROVENANCE LOCATION ID"].trim();
    const rawType = row["PROVENANCE LOCATION TYPE"].trim();
    const key = `${provenance}::${provenanceLocationId}`;

    if (!VALID_PROVENANCES.includes(provenance) || !provenanceLocationId) {
      dropped.push(`${label}: ${provenance || "(blank)"} "${provenanceLocationId}" (invalid provenance or blank ID)`);
      return [];
    }
    if (REFERENCE_OWNER[key] && REFERENCE_OWNER[key] !== id) {
      dropped.push(`${label}: ${key} (duplicate — kept on ${REFERENCE_OWNER[key]})`);
      return [];
    }
    const type = TYPE_MAP[rawType.toLowerCase()];
    if (!type) {
      throw new Error(`${label}: unknown provenance location type "${rawType}"`);
    }
    return [{ provenance, provenanceLocationId, type }];
  });
  return { references, dropped };
}

// A reference shared by two kept locations would fail the upload; name them so an owner can be
// added to REFERENCE_OWNER rather than producing a CSV that cannot be loaded.
function assertUniqueReferences(rows: string[][]): void {
  const owners = new Map<string, string>();
  const clashes: string[] = [];
  for (const row of rows) {
    const provenances = row[7].split(";");
    const provenanceLocationIds = row[8].split(";");
    for (const [index, provenance] of provenances.entries()) {
      const key = `${provenance}::${provenanceLocationIds[index]}`;
      const owner = owners.get(key);
      if (owner) {
        clashes.push(`${key} is on locations ${owner} and ${row[0]}`);
      } else {
        owners.set(key, row[0]);
      }
    }
  }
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

function splitList(value: string | undefined): string[] {
  return (value ?? "")
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

type OgRow = Record<
  | "CONTACT NO"
  | "COURT DESC"
  | "EMAIL"
  | "JURISDICTION TYPE"
  | "P&I ID"
  | "PROVENANCE"
  | "PROVENANCE LOCATION ID"
  | "PROVENANCE LOCATION TYPE"
  | "REGION"
  | "WELSH COURT DESC",
  string
>;

interface Reference {
  provenance: string;
  provenanceLocationId: string;
  type: string;
}

interface Conversion {
  ogLocationCount: number;
  rows: string[][];
  excluded: string[];
  droppedReferences: string[];
  employmentTribunalAdded: string[];
}
