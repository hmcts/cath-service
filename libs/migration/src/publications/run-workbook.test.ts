import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "../locales/publications/cy.js";
import { en } from "../locales/publications/en.js";
import { findRunPublications, type RunPublication } from "./run-publication-queries.js";
import { findPublicationRun } from "./run-report.js";
import { buildPublicationRunWorkbook } from "./run-workbook.js";

vi.mock("./run-report.js", () => ({ findPublicationRun: vi.fn() }));
vi.mock("./run-publication-queries.js", () => ({ findRunPublications: vi.fn() }));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";

function buildPublication(overrides: Partial<RunPublication> = {}): RunPublication {
  return {
    artefactId: "a-1",
    locationId: 240,
    locationName: "Oxford Combined Court Centre",
    listTypeName: "CIVIL_DAILY_CAUSE_LIST",
    listTypeFriendlyName: "Civil Daily Cause List",
    provenance: "MANUAL_UPLOAD",
    type: "LIST",
    sensitivity: "PUBLIC",
    language: "ENGLISH",
    isFlatFile: false,
    contentDate: new Date("2026-11-30T00:00:00Z"),
    displayFrom: new Date("2026-11-30T09:00:00Z"),
    displayTo: null,
    ...overrides
  };
}

async function readWorkbook(buffer: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as never);
  const valuesOf = (sheet: ExcelJS.Worksheet) =>
    sheet
      .getSheetValues()
      .slice(1)
      .map((row) => (row as unknown[]).slice(1));
  return Object.fromEntries(workbook.worksheets.map((sheet) => [sheet.name, valuesOf(sheet)]));
}

describe("buildPublicationRunWorkbook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findPublicationRun).mockResolvedValue({ runId: RUN_ID } as never);
  });

  it("should list every publication and count them per location", async () => {
    // Arrange
    vi.mocked(findRunPublications).mockResolvedValue([
      buildPublication(),
      buildPublication({ artefactId: "a-2", listTypeName: "FAMILY_DAILY_CAUSE_LIST", listTypeFriendlyName: "", isFlatFile: true }),
      buildPublication({ artefactId: "a-3", locationId: 9001, locationName: "" })
    ]);

    // Act
    const buffer = await buildPublicationRunWorkbook(RUN_ID, en);

    // Assert
    const sheets = await readWorkbook(buffer as Buffer);
    expect(Object.keys(sheets)).toEqual(["Publications", "Locations"]);
    expect(sheets.Publications[0]).toEqual([
      "OG CaTH artefact ID",
      "Location ID",
      "Location name",
      "List type",
      "List type name",
      "Source system",
      "Publication type",
      "Sensitivity",
      "Language",
      "Flat file",
      "Content date",
      "Display from",
      "Display to"
    ]);
    expect(sheets.Publications[1]).toEqual([
      "a-1",
      240,
      "Oxford Combined Court Centre",
      "Civil Daily Cause List",
      "CIVIL_DAILY_CAUSE_LIST",
      "MANUAL_UPLOAD",
      "LIST",
      "PUBLIC",
      "ENGLISH",
      "No",
      "30 November 2026",
      "30 November 2026 at 09:00",
      ""
    ]);
    expect(sheets.Publications).toHaveLength(4);
    expect(sheets.Locations).toEqual([
      ["Location ID", "Location name", "Publications", "List types"],
      [240, "Oxford Combined Court Centre", 2, "Civil Daily Cause List; FAMILY_DAILY_CAUSE_LIST"],
      [9001, "", 1, "Civil Daily Cause List"]
    ]);
  });

  it("should give the sheets and headings in Welsh", async () => {
    // Arrange
    vi.mocked(findRunPublications).mockResolvedValue([]);

    // Act
    const buffer = await buildPublicationRunWorkbook(RUN_ID, cy);

    // Assert
    const sheets = await readWorkbook(buffer as Buffer);
    expect(Object.keys(sheets)).toEqual([cy.workbookHeadings.sheetPublications, cy.workbookHeadings.sheetLocations]);
    expect(sheets[cy.workbookHeadings.sheetLocations][0]).toEqual([
      cy.workbookHeadings.locationId,
      cy.workbookHeadings.locationName,
      cy.workbookHeadings.publications,
      cy.workbookHeadings.listTypes
    ]);
  });

  it("should not build a workbook for a run that is not a publications run", async () => {
    // Arrange
    vi.mocked(findPublicationRun).mockResolvedValue(undefined);

    // Act
    const buffer = await buildPublicationRunWorkbook(RUN_ID, en);

    // Assert
    expect(buffer).toBeUndefined();
    expect(findRunPublications).not.toHaveBeenCalled();
  });
});
