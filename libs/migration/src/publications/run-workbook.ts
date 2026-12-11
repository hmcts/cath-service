import ExcelJS from "exceljs";
import { findRunPublications, type RunPublication } from "./run-publication-queries.js";
import type { PublicationMigrationLocale } from "./run-report.js";
import { findPublicationRun } from "./run-report.js";

const COLUMN_WIDTH = 24;
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true };

// Every publication the run migrated (would migrate, in a dry run), and a count per location, so an admin can check
// which courts' publications move before starting a migration. A run that is not a publications run is not found.
export async function buildPublicationRunWorkbook(runId: string, t: PublicationMigrationLocale): Promise<Buffer | undefined> {
  if (!(await findPublicationRun(runId))) return undefined;
  const publications = await findRunPublications(runId);

  const workbook = new ExcelJS.Workbook();
  addPublicationsSheet(workbook, publications, t);
  addLocationsSheet(workbook, publications, t);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function addPublicationsSheet(workbook: ExcelJS.Workbook, publications: RunPublication[], t: PublicationMigrationLocale): void {
  const h = t.workbookHeadings;
  const sheet = addSheet(workbook, h.sheetPublications, [
    t.csvHeadings.artefactId,
    h.locationId,
    h.locationName,
    h.listType,
    h.listTypeName,
    h.provenance,
    h.type,
    h.sensitivity,
    h.language,
    h.flatFile,
    h.contentDate,
    h.displayFrom,
    h.displayTo
  ]);
  const dateTime = (date: Date | null) => (date ? t.formatDateTime(date) : "");

  for (const publication of publications) {
    sheet.addRow([
      publication.artefactId,
      publication.locationId,
      publication.locationName,
      publication.listTypeFriendlyName,
      publication.listTypeName,
      publication.provenance,
      publication.type,
      publication.sensitivity,
      publication.language,
      publication.isFlatFile ? h.yes : h.no,
      t.formatDate(publication.contentDate.toISOString().slice(0, 10)),
      dateTime(publication.displayFrom),
      dateTime(publication.displayTo)
    ]);
  }
}

// Publications arrive ordered by location, so each location's rows are consecutive
function addLocationsSheet(workbook: ExcelJS.Workbook, publications: RunPublication[], t: PublicationMigrationLocale): void {
  const h = t.workbookHeadings;
  const sheet = addSheet(workbook, h.sheetLocations, [h.locationId, h.locationName, h.publications, h.listTypes]);
  const byLocation = Map.groupBy(publications, ({ locationId }) => locationId);

  for (const [locationId, rows] of byLocation) {
    const listTypes = [...new Set(rows.map((row) => row.listTypeFriendlyName || row.listTypeName))].sort((a, b) => a.localeCompare(b));
    sheet.addRow([locationId, rows[0].locationName, rows.length, listTypes.join("; ")]);
  }
}

function addSheet(workbook: ExcelJS.Workbook, name: string, headers: string[]): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = headers.map((header) => ({ header, width: COLUMN_WIDTH }));
  sheet.getRow(1).font = HEADER_FONT;
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  return sheet;
}
