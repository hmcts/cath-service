import ExcelJS from "exceljs";
import type { LocationRecord, Taxonomy } from "../plan/ai-location-queries.js";
import type { ChangedField, EntryStatus, MigrationPlan, PlanEntry } from "../plan/migration-plan.js";
import { describeIssue, type PlanIssue } from "../plan/plan-issue.js";

const FILLS = {
  added: "FFC6EFCE",
  changed: "FFFFEB9C",
  idChanged: "FFBDD7EE",
  removed: "FFFFC7CE"
} as const;

const COLUMN_WIDTH = 24;
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true };
const STATUS_TEXT: Record<EntryStatus, string> = {
  added: "Added",
  changed: "Changed",
  idChanged: "ID changed",
  removed: "Removed",
  notRemoved: "Not removed (in use)",
  unchanged: "Unchanged",
  skippedTest: "Skipped (test location)"
};
const ACTION_TEXT = { moved: "Moved", deleted: "Deleted with location", notRemoved: "Not removed (in use)" } as const;
const LOCATION_HEADERS = [
  "Status",
  "OG location ID",
  "AI location ID",
  "OG name",
  "AI name",
  "OG Welsh name",
  "AI Welsh name",
  "OG location type",
  "AI location type",
  "OG email",
  "AI email",
  "OG contact number",
  "AI contact number",
  "OG regions",
  "AI regions",
  "OG sub-jurisdictions",
  "AI sub-jurisdictions",
  "OG provenance references",
  "AI provenance references",
  "Notes"
];
const STATUS_COLUMN = 1;
const ID_COLUMNS = [2, 3];
// The OG column of each compared field; its AI column is the next one
const FIELD_COLUMN: Record<ChangedField, number> = {
  name: 4,
  welshName: 6,
  locationType: 8,
  email: 10,
  contactNo: 12,
  regions: 14,
  subJurisdictions: 16,
  references: 18
};

export async function buildComparisonWorkbook(plan: MigrationPlan, taxonomy: Taxonomy): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  addLocationsSheet(workbook, plan, taxonomy);
  addDependentsSheet(workbook, plan);
  addProblemsSheet(workbook, plan);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function addLocationsSheet(workbook: ExcelJS.Workbook, plan: MigrationPlan, taxonomy: Taxonomy): void {
  const issues = [...plan.blockingIssues, ...plan.warnings];
  const names: TaxonomyNames = {
    regions: new Map(taxonomy.regions.map((region) => [region.id, region.name])),
    subJurisdictions: new Map(taxonomy.subJurisdictions.map((subJurisdiction) => [subJurisdiction.id, subJurisdiction.name]))
  };
  const locations = addSheet(workbook, "Locations", LOCATION_HEADERS);
  for (const entry of plan.entries) {
    colourRow(locations.addRow(toLocationRow(entry, issues, names)), entry);
  }
}

function toLocationRow(entry: PlanEntry, issues: PlanIssue[], names: TaxonomyNames): (string | number)[] {
  const { og, ai } = entry;
  return [
    STATUS_TEXT[entry.status],
    og?.locationId ?? "",
    ai?.locationId ?? "",
    og?.name ?? "",
    ai?.name ?? "",
    og?.welshName ?? "",
    ai?.welshName ?? "",
    og?.locationType ?? "",
    ai?.locationType ?? "",
    og?.email ?? "",
    ai?.email ?? "",
    og?.contactNo ?? "",
    ai?.contactNo ?? "",
    og ? og.regionNames.join("; ") : "",
    ai ? namesOf(ai.regionIds, names.regions) : "",
    og ? og.subJurisdictionNames.join("; ") : "",
    ai ? namesOf(ai.subJurisdictionIds, names.subJurisdictions) : "",
    og ? describeReferences(og) : "",
    ai ? describeReferences(ai) : "",
    notesFor(entry, issues)
  ];
}

function addDependentsSheet(workbook: ExcelJS.Workbook, plan: MigrationPlan): void {
  const dependents = addSheet(workbook, "Dependent records", [
    "Old location ID",
    "New location ID",
    "Name",
    "Artefacts",
    "Archived artefacts",
    "Subscriptions",
    "Location metadata",
    "Action"
  ]);
  for (const row of plan.dependents) {
    dependents.addRow([
      row.fromId,
      row.toId ?? "Removed",
      row.name,
      row.artefacts,
      row.archivedArtefacts,
      row.subscriptions,
      row.locationMetadata,
      ACTION_TEXT[row.action]
    ]);
  }
}

function addProblemsSheet(workbook: ExcelJS.Workbook, plan: MigrationPlan): void {
  const problems = addSheet(workbook, "Problems", ["Severity", "Code", "Description", "OG location ID", "AI location ID", "Count"]);
  const bySeverity = [...plan.blockingIssues.map((issue) => ["Blocking", issue] as const), ...plan.warnings.map((issue) => ["Warning", issue] as const)];
  for (const [severity, issue] of bySeverity) {
    problems.addRow([severity, issue.code, describeIssue(issue.code), issue.ogLocationId ?? "", issue.aiLocationId ?? "", issue.count ?? ""]);
  }
}

function addSheet(workbook: ExcelJS.Workbook, name: string, headers: string[]): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = headers.map((header) => ({ header, width: COLUMN_WIDTH }));
  sheet.getRow(1).font = HEADER_FONT;
  return sheet;
}

function colourRow(row: ExcelJS.Row, entry: PlanEntry): void {
  if (entry.status === "added") {
    fillCells(row, allColumns(), FILLS.added);
    return;
  }
  if (entry.status === "removed" || entry.status === "notRemoved") {
    fillCells(row, allColumns(), FILLS.removed);
    return;
  }
  if (entry.changedFields.length > 0) {
    fillCells(row, [STATUS_COLUMN, ...entry.changedFields.flatMap((field) => [FIELD_COLUMN[field], FIELD_COLUMN[field] + 1])], FILLS.changed);
  }
  if (entry.status === "idChanged") {
    fillCells(row, [STATUS_COLUMN, ...ID_COLUMNS], FILLS.idChanged);
  }
}

function fillCells(row: ExcelJS.Row, columns: number[], argb: string): void {
  for (const column of columns) {
    row.getCell(column).fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
  }
}

function allColumns(): number[] {
  return LOCATION_HEADERS.map((_, index) => index + 1);
}

function namesOf(ids: number[], names: Map<number, string>): string {
  return ids.map((id) => names.get(id) ?? String(id)).join("; ");
}

function describeReferences(location: Pick<LocationRecord, "references">): string {
  return location.references.map((reference) => `${reference.provenance} ${reference.provenanceLocationId} (${reference.provenanceLocationType})`).join("; ");
}

function notesFor(entry: PlanEntry, issues: PlanIssue[]): string {
  const relevant = issues.filter(
    (issue) => (entry.og !== null && issue.ogLocationId === entry.og.locationId) || (entry.ai !== null && issue.aiLocationId === entry.ai.locationId)
  );
  const notMatched = (entry.og === null || entry.ai === null) && relevant.some((issue) => issue.code === "ambiguous-match");
  const notes = [...new Set(relevant.map((issue) => describeIssue(issue.code)))];
  return [...(notMatched ? ["Not matched"] : []), ...notes].join("; ");
}

interface TaxonomyNames {
  regions: Map<number, string>;
  subJurisdictions: Map<number, string>;
}
