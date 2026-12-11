import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { cy } from "../locales/cy.js";
import { en } from "../locales/en.js";
import type { RunUserRecord } from "../run/run-queries.js";
import { buildReverseUserRunWorkbook } from "./run-workbook.js";

const GREEN = "FFC6EFCE";
const YELLOW = "FFFFEB9C";
const RED = "FFFFC7CE";
const GREY = "FFD9D9D9";

const COLUMN = {
  status: 1,
  change: 2,
  aiUserId: 3,
  ogUserId: 4,
  userProvenance: 5,
  role: 6,
  reason: 7,
  datesUpdated: 8,
  subscriptionsAdded: 9,
  subscriptionsInOg: 10,
  subscriptionsSkipped: 11,
  subscriptionsFailed: 12,
  listTypesAdded: 13,
  listLanguagesAdded: 14,
  listLanguagesRemoved: 15,
  listTypesFailed: 16
} as const;

function buildUser(overrides: Partial<RunUserRecord> = {}): RunUserRecord {
  return {
    ogUserId: "og-1",
    aiUserId: "ai-1",
    userProvenance: "CFT_IDAM",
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
  await workbook.xlsx.load(await buildReverseUserRunWorkbook(users, { isDryRun }, locale));
  return workbook.getWorksheet("Users") as ExcelJS.Worksheet;
}

function cell(sheet: ExcelJS.Worksheet, rowNumber: number, column: number): ExcelJS.CellValue {
  return sheet.getRow(rowNumber).getCell(column).value;
}

function fillOf(sheet: ExcelJS.Worksheet, rowNumber: number, column: number): string | undefined {
  const fill = sheet.getRow(rowNumber).getCell(column).fill as ExcelJS.FillPattern | undefined;
  return fill?.fgColor?.argb;
}

function filledColumns(sheet: ExcelJS.Worksheet, rowNumber: number): number[] {
  return Object.values(COLUMN).filter((column) => fillOf(sheet, rowNumber, column) !== undefined);
}

describe("buildReverseUserRunWorkbook", () => {
  it("should write one row per AI CaTH user under bold, frozen headings", async () => {
    const sheet = await readSheet([buildUser(), buildUser({ aiUserId: "ai-2", ogUserId: null, outcome: "NEW" })]);

    expect(cell(sheet, 1, COLUMN.aiUserId)).toBe(en.reverseUsers.workbook.headings.aiUserId);
    expect(cell(sheet, 1, COLUMN.subscriptionsInOg)).toBe(en.reverseUsers.workbook.headings.subscriptionsInOg);
    expect(sheet.getRow(1).font.bold).toBe(true);
    expect(sheet.views[0]).toEqual(expect.objectContaining({ state: "frozen", ySplit: 1 }));
    expect(sheet.rowCount).toBe(3);
    expect(cell(sheet, 3, COLUMN.aiUserId)).toBe("ai-2");
    expect(cell(sheet, 3, COLUMN.ogUserId)).toBe("");
  });

  it("should label the status, reverse reasons and dates sent, and list added list types and languages", async () => {
    const sheet = await readSheet([
      buildUser({
        differingFields: ["LAST_SIGNED_IN_DATE", "LAST_VERIFIED_DATE"],
        listTypesAdded: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"],
        listLanguagesAdded: ["WELSH"]
      }),
      buildUser({ outcome: "SKIPPED", reason: "ADMIN_ACCOUNT" }),
      buildUser({ outcome: "FAILED", reason: "OG_ACCOUNT_DUPLICATED" })
    ]);

    expect(cell(sheet, 2, COLUMN.status)).toBe(en.userWorkbook.outcomes.EXISTING);
    expect(cell(sheet, 2, COLUMN.datesUpdated)).toBe("Last signed in; Last verified");
    expect(cell(sheet, 2, COLUMN.subscriptionsInOg)).toBe(2);
    expect(cell(sheet, 2, COLUMN.listTypesAdded)).toBe("CIVIL_DAILY_CAUSE_LIST; FAMILY_DAILY_CAUSE_LIST");
    expect(cell(sheet, 2, COLUMN.listLanguagesAdded)).toBe("WELSH");
    expect(cell(sheet, 3, COLUMN.reason)).toBe(en.reverseUsers.skipReasons.ADMIN_ACCOUNT);
    expect(cell(sheet, 4, COLUMN.reason)).toBe(en.reverseUsers.failureReasons.OG_ACCOUNT_DUPLICATED);
  });

  it("should colour a new user's whole row green, a failed user's red and a skipped user's grey", async () => {
    const sheet = await readSheet([buildUser({ outcome: "NEW" }), buildUser({ outcome: "FAILED" }), buildUser({ outcome: "SKIPPED" })]);

    for (const [rowNumber, colour] of [
      [2, GREEN],
      [3, RED],
      [4, GREY]
    ] as const) {
      expect(filledColumns(sheet, rowNumber)).toEqual(Object.values(COLUMN));
      expect(fillOf(sheet, rowNumber, COLUMN.aiUserId)).toBe(colour);
    }
  });

  it("should colour only the status and the added cells yellow for an existing user gaining dates, subscriptions and list types", async () => {
    const sheet = await readSheet([
      buildUser({ differingFields: ["LAST_SIGNED_IN_DATE"], subscriptionsAdded: 1, listTypesAdded: ["CIVIL_DAILY_CAUSE_LIST"], listLanguagesAdded: ["WELSH"] })
    ]);

    expect(filledColumns(sheet, 2)).toEqual([
      COLUMN.status,
      COLUMN.change,
      COLUMN.datesUpdated,
      COLUMN.subscriptionsAdded,
      COLUMN.listTypesAdded,
      COLUMN.listLanguagesAdded
    ]);
    expect(fillOf(sheet, 2, COLUMN.subscriptionsAdded)).toBe(YELLOW);
  });

  it("should list and colour a language removed by AI CaTH's choice, marking the user updated", async () => {
    const sheet = await readSheet([buildUser({ listLanguagesAdded: ["WELSH"], listLanguagesRemoved: ["ENGLISH"] })]);

    expect(cell(sheet, 1, COLUMN.listLanguagesRemoved)).toBe(en.reverseUsers.workbook.headings.listLanguagesRemoved);
    expect(cell(sheet, 2, COLUMN.listLanguagesRemoved)).toBe("ENGLISH");
    expect(cell(sheet, 2, COLUMN.change)).toBe(en.userWorkbook.changes.UPDATED);
    expect(filledColumns(sheet, 2)).toEqual([COLUMN.status, COLUMN.change, COLUMN.listLanguagesAdded, COLUMN.listLanguagesRemoved]);
  });

  it("should leave an unchanged existing user uncoloured", async () => {
    const sheet = await readSheet([buildUser()]);

    expect(filledColumns(sheet, 2)).toEqual([]);
  });

  it("should colour subscriptions and list types that cannot be sent red, on a new user's green row too", async () => {
    const sheet = await readSheet([buildUser({ subscriptionsFailed: 1, listTypesFailed: 1 }), buildUser({ outcome: "NEW", subscriptionsFailed: 1 })]);

    expect(filledColumns(sheet, 2)).toEqual([COLUMN.subscriptionsFailed, COLUMN.listTypesFailed]);
    expect(fillOf(sheet, 2, COLUMN.subscriptionsFailed)).toBe(RED);
    expect(fillOf(sheet, 3, COLUMN.subscriptionsFailed)).toBe(RED);
    expect(fillOf(sheet, 3, COLUMN.subscriptionsAdded)).toBe(GREEN);
  });

  it("should say whether each user is created, updated or not changed, so existing users can be filtered", async () => {
    const sheet = await readSheet([
      buildUser({ outcome: "NEW" }),
      buildUser({ subscriptionsAdded: 1 }),
      buildUser({ differingFields: ["LAST_VERIFIED_DATE"] }),
      buildUser(),
      buildUser({ outcome: "SKIPPED", reason: "ADMIN_ACCOUNT" }),
      buildUser({ outcome: "FAILED", reason: "WRITE_FAILED" })
    ]);

    const changes = [2, 3, 4, 5, 6, 7].map((rowNumber) => cell(sheet, rowNumber, COLUMN.change));
    expect(changes).toEqual(["Created", "Updated", "Updated", "No change", "No change", "No change"]);
  });

  it("should say what is to be created or added for a dry run, in Welsh for the Welsh locale", async () => {
    const dryRun = await readSheet([buildUser({ outcome: "NEW" }), buildUser({ subscriptionsAdded: 1 })], { isDryRun: true });
    const welsh = await readSheet([buildUser({ subscriptionsAdded: 1 })], { locale: cy });

    expect(cell(dryRun, 1, COLUMN.subscriptionsAdded)).toBe(en.reverseUsers.workbook.dryRunHeadings.subscriptionsAdded);
    expect(cell(dryRun, 2, COLUMN.change)).toBe(en.userWorkbook.dryRunChanges.CREATED);
    expect(cell(dryRun, 3, COLUMN.change)).toBe(en.userWorkbook.dryRunChanges.UPDATED);
    expect(cell(welsh, 1, COLUMN.subscriptionsAdded)).toBe(cy.reverseUsers.workbook.headings.subscriptionsAdded);
    expect(cell(welsh, 2, COLUMN.change)).toBe(cy.userWorkbook.changes.UPDATED);
  });
});
