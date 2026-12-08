import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { NormalisedOgLocation } from "../og-locations/og-location-normaliser.js";
import type { DependentIndex, LocationRecord, Taxonomy } from "../plan/ai-location-queries.js";
import { buildMigrationPlan, type MigrationPlan } from "../plan/migration-plan.js";
import { buildComparisonWorkbook } from "./comparison-workbook.js";

const FILLS = { added: "FFC6EFCE", changed: "FFFFEB9C", idChanged: "FFBDD7EE", removed: "FFFFC7CE" };

const TAXONOMY: Taxonomy = {
  regions: [
    { id: 1, name: "London" },
    { id: 2, name: "Midlands" }
  ],
  subJurisdictions: [{ id: 1, name: "Civil Court", jurisdictionName: "Civil" }]
};
const COLUMN = { status: 1, ogId: 2, aiId: 3, ogName: 4, aiName: 5, ogEmail: 10, aiEmail: 11, ogRegions: 14, aiRegions: 15, notes: 20 };

function aiLocation(locationId: number, name: string, overrides: Partial<LocationRecord> = {}): LocationRecord {
  return {
    locationId,
    name,
    welshName: `${name} (cy)`,
    email: null,
    contactNo: null,
    locationType: "VENUE",
    regionIds: [1],
    subJurisdictionIds: [1],
    references: [{ provenance: "SNL", provenanceLocationId: `snl-${locationId}`, provenanceLocationType: "VENUE" }],
    ...overrides
  };
}

function ogLocation(locationId: number, name: string, overrides: Partial<NormalisedOgLocation> = {}): NormalisedOgLocation {
  return { ...aiLocation(locationId, name), regionNames: ["London"], subJurisdictionNames: ["Civil Court"], ...overrides };
}

function buildPlan(): MigrationPlan {
  const dependents: DependentIndex = {
    artefacts: new Map([
      ["1", 3],
      ["7", 1]
    ]),
    archivedArtefacts: new Map(),
    subscriptions: new Map(),
    locationMetadata: new Set([8])
  };
  return buildMigrationPlan({
    og: {
      locations: [
        ogLocation(2, "New Court", { welshName: "Llys Newydd" }),
        ogLocation(3, "Same Court"),
        ogLocation(4, "Changed Court", { email: "new@example.com", regionIds: [2], regionNames: ["Midlands"] }),
        ogLocation(300, "Oxford", { email: "oxford@example.com" })
      ],
      issues: [{ code: "welsh-name-blank", ogLocationId: 2 }]
    },
    ai: [
      aiLocation(1, "Oxford"),
      aiLocation(3, "Same Court"),
      aiLocation(4, "Changed Court"),
      aiLocation(7, "In Use"),
      aiLocation(8, "Unused"),
      aiLocation(9001, "E2E_1_Court")
    ],
    dependents
  });
}

async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  return workbook;
}

function fillOf(row: ExcelJS.Row, column: number): string | undefined {
  const fill = row.getCell(column).fill as ExcelJS.FillPattern | undefined;
  return fill?.fgColor?.argb;
}

function rowFor(sheet: ExcelJS.Worksheet, status: string): ExcelJS.Row {
  const rows: ExcelJS.Row[] = [];
  sheet.eachRow((row, index) => {
    if (index > 1 && row.getCell(COLUMN.status).value === status) rows.push(row);
  });
  expect(rows).toHaveLength(1);
  return rows[0];
}

describe("buildComparisonWorkbook", () => {
  it("should write the Locations, Dependent records and Problems sheets", async () => {
    // Act
    const workbook = await loadWorkbook(await buildComparisonWorkbook(buildPlan(), TAXONOMY));

    // Assert
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Locations", "Dependent records", "Problems"]);
    const locations = workbook.getWorksheet("Locations") as ExcelJS.Worksheet;
    expect(locations.getRow(1).getCell(COLUMN.status).value).toBe("Status");
    expect(locations.getRow(1).getCell(COLUMN.notes).value).toBe("Notes");
    expect(locations.rowCount).toBe(8);
  });

  it("should colour a whole added row green", async () => {
    // Act
    const sheet = (await loadWorkbook(await buildComparisonWorkbook(buildPlan(), TAXONOMY))).getWorksheet("Locations") as ExcelJS.Worksheet;

    // Assert
    const row = rowFor(sheet, "Added");
    expect(fillOf(row, COLUMN.status)).toBe(FILLS.added);
    expect(fillOf(row, COLUMN.notes)).toBe(FILLS.added);
    expect(row.getCell(COLUMN.ogName).value).toBe("New Court");
    expect(row.getCell(COLUMN.notes).value).toContain("Welsh name is blank");
  });

  it("should colour the status and each changed OG and AI cell amber, and leave the rest uncoloured", async () => {
    // Act
    const sheet = (await loadWorkbook(await buildComparisonWorkbook(buildPlan(), TAXONOMY))).getWorksheet("Locations") as ExcelJS.Worksheet;

    // Assert
    const row = rowFor(sheet, "Changed");
    expect(fillOf(row, COLUMN.status)).toBe(FILLS.changed);
    expect(fillOf(row, COLUMN.ogEmail)).toBe(FILLS.changed);
    expect(fillOf(row, COLUMN.aiEmail)).toBe(FILLS.changed);
    expect(fillOf(row, COLUMN.ogRegions)).toBe(FILLS.changed);
    expect(fillOf(row, COLUMN.aiRegions)).toBe(FILLS.changed);
    expect(fillOf(row, COLUMN.ogName)).toBeUndefined();
    expect(row.getCell(COLUMN.ogRegions).value).toBe("Midlands");
    expect(row.getCell(COLUMN.aiRegions).value).toBe("London");
  });

  it("should colour the status and both ID cells blue for an ID change, with changed fields amber", async () => {
    // Act
    const sheet = (await loadWorkbook(await buildComparisonWorkbook(buildPlan(), TAXONOMY))).getWorksheet("Locations") as ExcelJS.Worksheet;

    // Assert
    const row = rowFor(sheet, "ID changed");
    expect(row.getCell(COLUMN.ogId).value).toBe(300);
    expect(row.getCell(COLUMN.aiId).value).toBe(1);
    expect(fillOf(row, COLUMN.status)).toBe(FILLS.idChanged);
    expect(fillOf(row, COLUMN.ogId)).toBe(FILLS.idChanged);
    expect(fillOf(row, COLUMN.aiId)).toBe(FILLS.idChanged);
    expect(fillOf(row, COLUMN.ogEmail)).toBe(FILLS.changed);
  });

  it("should colour removed and not removed rows red and leave unchanged and test rows uncoloured", async () => {
    // Act
    const sheet = (await loadWorkbook(await buildComparisonWorkbook(buildPlan(), TAXONOMY))).getWorksheet("Locations") as ExcelJS.Worksheet;

    // Assert
    expect(fillOf(rowFor(sheet, "Removed"), COLUMN.notes)).toBe(FILLS.removed);
    expect(fillOf(rowFor(sheet, "Not removed (in use)"), COLUMN.status)).toBe(FILLS.removed);
    const unchanged = rowFor(sheet, "Unchanged");
    const skipped = rowFor(sheet, "Skipped (test location)");
    for (let column = 1; column <= COLUMN.notes; column++) {
      expect(fillOf(unchanged, column)).toBeUndefined();
      expect(fillOf(skipped, column)).toBeUndefined();
    }
  });

  it("should list each ID change and removal with its dependent records on the Dependent records sheet", async () => {
    // Act
    const sheet = (await loadWorkbook(await buildComparisonWorkbook(buildPlan(), TAXONOMY))).getWorksheet("Dependent records") as ExcelJS.Worksheet;

    // Assert
    const rows: unknown[][] = [];
    sheet.eachRow((row, index) => {
      if (index > 1) rows.push((row.values as unknown[]).slice(1));
    });
    expect(rows).toEqual([
      [7, "Removed", "In Use", 1, 0, 0, 0, "Not removed (in use)"],
      [8, "Removed", "Unused", 0, 0, 0, 1, "Deleted with location"],
      [1, 300, "Oxford", 3, 0, 0, 0, "Moved"]
    ]);
  });

  it("should list blocking issues and warnings with a description and IDs on the Problems sheet", async () => {
    // Arrange
    const plan = buildPlan();
    const withBlocking = { ...plan, blockingIssues: [{ code: "ambiguous-match" as const, ogLocationId: 2, aiLocationId: 8 }] };

    // Act
    const workbook = await loadWorkbook(await buildComparisonWorkbook(withBlocking, TAXONOMY));

    // Assert
    const problems = workbook.getWorksheet("Problems") as ExcelJS.Worksheet;
    expect((problems.getRow(2).values as unknown[]).slice(1)).toEqual([
      "Blocking",
      "ambiguous-match",
      "This location matches more than one location in the other service, so it was not matched",
      2,
      8,
      ""
    ]);
    expect(problems.getRow(3).getCell(1).value).toBe("Warning");
    const locations = workbook.getWorksheet("Locations") as ExcelJS.Worksheet;
    expect(rowFor(locations, "Added").getCell(COLUMN.notes).value).toMatch(/^Not matched; /);
  });
});
