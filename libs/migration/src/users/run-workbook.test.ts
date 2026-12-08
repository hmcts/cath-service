import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { cy } from "../locales/cy.js";
import { en } from "../locales/en.js";
import type { RunUserRecord } from "../run/run-queries.js";
import { buildUserRunWorkbook } from "./run-workbook.js";

const GREEN = "FFC6EFCE";
const YELLOW = "FFFFEB9C";
const BLUE = "FFBDD7EE";
const RED = "FFFFC7CE";
const GREY = "FFD9D9D9";

const COLUMN = {
  status: 1,
  change: 2,
  ogUserId: 3,
  aiUserId: 4,
  userProvenance: 5,
  role: 6,
  reason: 7,
  detailsUpdated: 8,
  differingFields: 9,
  subscriptionsAdded: 10,
  subscriptionsRemoved: 11,
  subscriptionsInAi: 12,
  subscriptionsSkipped: 13,
  subscriptionsFailed: 14,
  listTypesAdded: 15,
  listTypesRemoved: 16,
  listLanguagesAdded: 17,
  listLanguagesRemoved: 18,
  listTypesFailed: 19
} as const;

function buildUser(overrides: Partial<RunUserRecord> = {}): RunUserRecord {
  return {
    ogUserId: "pip-1",
    aiUserId: "ai-1",
    userProvenance: "PI_AAD",
    role: "VERIFIED",
    outcome: "EXISTING",
    reason: null,
    differingFields: [],
    subscriptionsAdded: 0,
    subscriptionsInAi: 2,
    subscriptionsSkipped: 0,
    subscriptionsFailed: 0,
    subscriptionsRemoved: 0,
    listTypesAdded: [],
    listLanguagesAdded: [],
    listTypesRemoved: [],
    listLanguagesRemoved: [],
    listTypesFailed: 0,
    ...overrides
  };
}

async function readSheet(users: RunUserRecord[], { isDryRun = false, locale = en } = {}): Promise<ExcelJS.Worksheet> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await buildUserRunWorkbook(users, { isDryRun }, locale));
  return workbook.getWorksheet("Users") as ExcelJS.Worksheet;
}

function fillOf(sheet: ExcelJS.Worksheet, rowNumber: number, column: number): string | undefined {
  const fill = sheet.getRow(rowNumber).getCell(column).fill as ExcelJS.FillPattern | undefined;
  return fill?.fgColor?.argb;
}

function filledColumns(sheet: ExcelJS.Worksheet, rowNumber: number): number[] {
  return Object.values(COLUMN).filter((column) => fillOf(sheet, rowNumber, column) !== undefined);
}

describe("buildUserRunWorkbook", () => {
  it("should write one row per user under bold, frozen headings", async () => {
    const sheet = await readSheet([buildUser(), buildUser({ ogUserId: "pip-2" })]);

    expect(sheet.getRow(1).getCell(COLUMN.status).value).toBe(en.userWorkbook.headings.status);
    expect(sheet.getRow(1).getCell(COLUMN.differingFields).value).toBe(en.userWorkbook.headings.differingFields);
    expect(sheet.getRow(1).font.bold).toBe(true);
    expect(sheet.views[0]).toEqual(expect.objectContaining({ state: "frozen", ySplit: 1 }));
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getRow(3).getCell(COLUMN.ogUserId).value).toBe("pip-2");
  });

  it("should label the status, reason and differing details, and list added list types", async () => {
    const sheet = await readSheet([
      buildUser({ differingFields: ["EMAIL", "ROLE"], listTypesAdded: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"], listLanguagesAdded: ["WELSH"] }),
      buildUser({ outcome: "SKIPPED", reason: "THIRD_PARTY" }),
      buildUser({ outcome: "FAILED", reason: "UNMAPPED_ROLE" })
    ]);

    expect(sheet.getRow(2).getCell(COLUMN.status).value).toBe(en.userWorkbook.outcomes.EXISTING);
    expect(sheet.getRow(2).getCell(COLUMN.detailsUpdated).value).toBe("Role");
    expect(sheet.getRow(2).getCell(COLUMN.differingFields).value).toBe("Email");
    expect(sheet.getRow(2).getCell(COLUMN.listTypesAdded).value).toBe("CIVIL_DAILY_CAUSE_LIST; FAMILY_DAILY_CAUSE_LIST");
    expect(sheet.getRow(2).getCell(COLUMN.listLanguagesAdded).value).toBe("WELSH");
    expect(sheet.getRow(3).getCell(COLUMN.reason).value).toBe(en.skipReasons.THIRD_PARTY);
    expect(sheet.getRow(4).getCell(COLUMN.reason).value).toBe(en.failureReasons.UNMAPPED_ROLE);
  });

  it("should colour a new user's whole row green, a failed user's red and a skipped user's grey", async () => {
    const sheet = await readSheet([buildUser({ outcome: "NEW" }), buildUser({ outcome: "FAILED" }), buildUser({ outcome: "SKIPPED" })]);

    for (const [rowNumber, colour] of [
      [2, GREEN],
      [3, RED],
      [4, GREY]
    ] as const) {
      expect(filledColumns(sheet, rowNumber)).toEqual(Object.values(COLUMN));
      expect(fillOf(sheet, rowNumber, COLUMN.ogUserId)).toBe(colour);
    }
  });

  it("should colour only the status and the added cells yellow for an existing user gaining subscriptions and list types", async () => {
    const sheet = await readSheet([buildUser({ subscriptionsAdded: 1, listTypesAdded: ["CIVIL_DAILY_CAUSE_LIST"], listLanguagesAdded: ["WELSH"] })]);

    expect(filledColumns(sheet, 2)).toEqual([COLUMN.status, COLUMN.change, COLUMN.subscriptionsAdded, COLUMN.listTypesAdded, COLUMN.listLanguagesAdded]);
    expect(fillOf(sheet, 2, COLUMN.subscriptionsAdded)).toBe(YELLOW);
  });

  it("should colour removed cells red and the status yellow for an existing user losing subscriptions, list types and languages", async () => {
    const sheet = await readSheet([buildUser({ subscriptionsRemoved: 2, listTypesRemoved: ["FAMILY_DAILY_CAUSE_LIST"], listLanguagesRemoved: ["WELSH"] })]);

    expect(filledColumns(sheet, 2)).toEqual([COLUMN.status, COLUMN.change, COLUMN.subscriptionsRemoved, COLUMN.listTypesRemoved, COLUMN.listLanguagesRemoved]);
    expect(fillOf(sheet, 2, COLUMN.status)).toBe(YELLOW);
    expect(fillOf(sheet, 2, COLUMN.listTypesRemoved)).toBe(RED);
    expect(sheet.getRow(2).getCell(COLUMN.subscriptionsRemoved).value).toBe(2);
    expect(sheet.getRow(2).getCell(COLUMN.listTypesRemoved).value).toBe("FAMILY_DAILY_CAUSE_LIST");
  });

  it("should colour the status and the updated details yellow for an existing user whose names or role differ", async () => {
    const sheet = await readSheet([buildUser({ differingFields: ["FIRST_NAME", "SURNAME"] })]);

    expect(filledColumns(sheet, 2)).toEqual([COLUMN.status, COLUMN.change, COLUMN.detailsUpdated]);
    expect(fillOf(sheet, 2, COLUMN.detailsUpdated)).toBe(YELLOW);
    expect(sheet.getRow(2).getCell(COLUMN.detailsUpdated).value).toBe("First name; Surname");
    expect(sheet.getRow(2).getCell(COLUMN.differingFields).value).toBe("");
  });

  it("should colour only a differing email blue, as it is not updated", async () => {
    const sheet = await readSheet([buildUser({ differingFields: ["EMAIL"] })]);

    expect(filledColumns(sheet, 2)).toEqual([COLUMN.differingFields]);
    expect(fillOf(sheet, 2, COLUMN.differingFields)).toBe(BLUE);
  });

  it("should say whether each user is created, updated or not changed, so existing users can be filtered", async () => {
    const sheet = await readSheet([
      buildUser({ outcome: "NEW" }),
      buildUser({ subscriptionsRemoved: 1 }),
      buildUser({ differingFields: ["ROLE"] }),
      buildUser({ differingFields: ["EMAIL"] }),
      buildUser(),
      buildUser({ outcome: "SKIPPED", reason: "THIRD_PARTY" }),
      buildUser({ outcome: "FAILED", reason: "WRITE_FAILED" })
    ]);

    const changes = [2, 3, 4, 5, 6, 7, 8].map((rowNumber) => sheet.getRow(rowNumber).getCell(COLUMN.change).value);
    expect(changes).toEqual(["Created", "Updated", "Updated", "No change", "No change", "No change", "No change"]);
  });

  it("should say what is to be created or updated for a dry run, in Welsh for the Welsh locale", async () => {
    const dryRun = await readSheet([buildUser({ outcome: "NEW" }), buildUser({ listTypesAdded: ["CIVIL_DAILY_CAUSE_LIST"] })], { isDryRun: true });
    const welsh = await readSheet([buildUser({ subscriptionsAdded: 1 })], { locale: cy });

    expect(dryRun.getRow(1).getCell(COLUMN.change).value).toBe(en.userWorkbook.headings.change);
    expect(dryRun.getRow(2).getCell(COLUMN.change).value).toBe(en.userWorkbook.dryRunChanges.CREATED);
    expect(dryRun.getRow(3).getCell(COLUMN.change).value).toBe(en.userWorkbook.dryRunChanges.UPDATED);
    expect(welsh.getRow(2).getCell(COLUMN.change).value).toBe(cy.userWorkbook.changes.UPDATED);
  });

  it("should leave an existing user with nothing to add and the same details uncoloured", async () => {
    const sheet = await readSheet([buildUser()]);

    expect(filledColumns(sheet, 2)).toEqual([]);
  });

  it("should head the added columns as what would be added for a dry run", async () => {
    const dryRun = await readSheet([buildUser()], { isDryRun: true });
    const migration = await readSheet([buildUser()]);

    expect(dryRun.getRow(1).getCell(COLUMN.subscriptionsAdded).value).toBe(en.userWorkbook.dryRunHeadings.subscriptionsAdded);
    expect(dryRun.getRow(1).getCell(COLUMN.detailsUpdated).value).toBe(en.userWorkbook.dryRunHeadings.detailsUpdated);
    expect(dryRun.getRow(1).getCell(COLUMN.listTypesAdded).value).toBe(en.userWorkbook.dryRunHeadings.listTypesAdded);
    expect(dryRun.getRow(1).getCell(COLUMN.subscriptionsRemoved).value).toBe(en.userWorkbook.dryRunHeadings.subscriptionsRemoved);
    expect(migration.getRow(1).getCell(COLUMN.listTypesRemoved).value).toBe(en.userWorkbook.headings.listTypesRemoved);
    expect(migration.getRow(1).getCell(COLUMN.subscriptionsAdded).value).toBe(en.userWorkbook.headings.subscriptionsAdded);
  });

  it("should use Welsh headings and labels for the Welsh locale, keeping a valid sheet name", async () => {
    const sheet = await readSheet([buildUser({ outcome: "NEW" })], { locale: cy });

    expect(sheet.name).toBe("Users");
    expect(sheet.getRow(1).getCell(COLUMN.status).value).toBe(cy.userWorkbook.headings.status);
    expect(sheet.getRow(2).getCell(COLUMN.status).value).toBe(cy.userWorkbook.outcomes.NEW);
  });

  it("should show a code it has no label for as the code", async () => {
    const sheet = await readSheet([buildUser({ outcome: "SOMETHING_NEW", reason: "NEW_REASON", differingFields: ["PHONE"] })]);

    expect(sheet.getRow(2).getCell(COLUMN.status).value).toBe("SOMETHING_NEW");
    expect(sheet.getRow(2).getCell(COLUMN.reason).value).toBe("NEW_REASON");
    expect(sheet.getRow(2).getCell(COLUMN.differingFields).value).toBe("PHONE");
  });
});
