import ExcelJS from "exceljs";
import type { MigrationLocale } from "../run/failure-csv.js";
import type { RunUserRecord } from "../run/run-queries.js";
import { isExistingUserChanged, RUN_USER_OUTCOME, UPDATED_DETAIL_FIELDS } from "./run-user-report.js";

const SHEET_NAME = "Users";
const COLUMN_WIDTH = 24;
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true };

// The same colours as the locations comparison workbook
const FILLS = {
  added: "FFC6EFCE",
  changed: "FFFFEB9C",
  differs: "FFBDD7EE",
  failed: "FFFFC7CE",
  removed: "FFFFC7CE",
  skipped: "FFD9D9D9"
} as const;

const COLUMNS = [
  "status",
  "change",
  "ogUserId",
  "aiUserId",
  "userProvenance",
  "role",
  "reason",
  "detailsUpdated",
  "differingFields",
  "subscriptionsAdded",
  "subscriptionsRemoved",
  "subscriptionsInAi",
  "subscriptionsSkipped",
  "subscriptionsFailed",
  "listTypesAdded",
  "listTypesRemoved",
  "listLanguagesAdded",
  "listLanguagesRemoved",
  "listTypesFailed"
] as const;

const ROW_FILL: Partial<Record<string, string>> = {
  [RUN_USER_OUTCOME.NEW]: FILLS.added,
  [RUN_USER_OUTCOME.FAILED]: FILLS.failed,
  [RUN_USER_OUTCOME.SKIPPED]: FILLS.skipped
};

export async function buildUserRunWorkbook(users: RunUserRecord[], { isDryRun }: { isDryRun: boolean }, t: MigrationLocale): Promise<Buffer> {
  const text = t.userWorkbook;
  const headings: Record<Column, string> = { ...text.headings, ...(isDryRun ? text.dryRunHeadings : {}) };
  const reasons: Record<string, string> = { ...t.failureReasons, ...t.skipReasons };
  const changes = isDryRun ? text.dryRunChanges : text.changes;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(SHEET_NAME, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = COLUMNS.map((column) => ({ header: headings[column], width: COLUMN_WIDTH }));
  sheet.getRow(1).font = HEADER_FONT;

  for (const user of users) {
    const values: Record<Column, string | number> = {
      status: label(text.outcomes, user.outcome),
      change: changes[findChange(user)],
      ogUserId: user.ogUserId,
      aiUserId: user.aiUserId ?? "",
      userProvenance: user.userProvenance ?? "",
      role: user.role ?? "",
      reason: user.reason ? (reasons[user.reason] ?? user.reason) : "",
      detailsUpdated: labels(text.differingFields, updatedDetails(user)),
      differingFields: labels(text.differingFields, notUpdatedDetails(user)),
      subscriptionsAdded: user.subscriptionsAdded,
      subscriptionsRemoved: user.subscriptionsRemoved,
      subscriptionsInAi: user.subscriptionsInAi,
      subscriptionsSkipped: user.subscriptionsSkipped,
      subscriptionsFailed: user.subscriptionsFailed,
      listTypesAdded: user.listTypesAdded.join("; "),
      listTypesRemoved: user.listTypesRemoved.join("; "),
      listLanguagesAdded: user.listLanguagesAdded.join("; "),
      listLanguagesRemoved: user.listLanguagesRemoved.join("; "),
      listTypesFailed: user.listTypesFailed
    };
    colourRow(sheet.addRow(COLUMNS.map((column) => values[column])), user);
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

// A new, failed or skipped user is coloured across the row. An existing user is coloured only where something is updated,
// added or removed to match OG CaTH, or where AI CaTH holds a different detail that the migration leaves as it is
function colourRow(row: ExcelJS.Row, user: RunUserRecord): void {
  const rowFill = ROW_FILL[user.outcome];
  if (rowFill) {
    fillCells(row, COLUMNS, rowFill);
    return;
  }

  const added: Column[] = [
    ...(updatedDetails(user).length > 0 ? (["detailsUpdated"] as const) : []),
    ...(user.subscriptionsAdded > 0 ? (["subscriptionsAdded"] as const) : []),
    ...(user.listTypesAdded.length > 0 ? (["listTypesAdded"] as const) : []),
    ...(user.listLanguagesAdded.length > 0 ? (["listLanguagesAdded"] as const) : [])
  ];
  const removed: Column[] = [
    ...(user.subscriptionsRemoved > 0 ? (["subscriptionsRemoved"] as const) : []),
    ...(user.listTypesRemoved.length > 0 ? (["listTypesRemoved"] as const) : []),
    ...(user.listLanguagesRemoved.length > 0 ? (["listLanguagesRemoved"] as const) : [])
  ];
  if (added.length > 0 || removed.length > 0) fillCells(row, ["status", "change", ...added], FILLS.changed);
  if (removed.length > 0) fillCells(row, removed, FILLS.removed);
  if (notUpdatedDetails(user).length > 0) fillCells(row, ["differingFields"], FILLS.differs);
}

function fillCells(row: ExcelJS.Row, columns: readonly Column[], argb: string): void {
  for (const column of columns) {
    row.getCell(COLUMNS.indexOf(column) + 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
  }
}

// One value per user that can be filtered on, so existing users that change can be told from those that do not
function findChange(user: RunUserRecord): Change {
  if (user.outcome === RUN_USER_OUTCOME.NEW) return "CREATED";
  if (user.outcome === RUN_USER_OUTCOME.EXISTING && isExistingUserChanged(user)) return "UPDATED";
  return "NO_CHANGE";
}

function updatedDetails(user: RunUserRecord): string[] {
  return user.differingFields.filter((field) => UPDATED_DETAIL_FIELDS.includes(field));
}

function notUpdatedDetails(user: RunUserRecord): string[] {
  return user.differingFields.filter((field) => !UPDATED_DETAIL_FIELDS.includes(field));
}

function labels(fieldLabels: Record<string, string>, codes: string[]): string {
  return codes.map((code) => label(fieldLabels, code)).join("; ");
}

function label(labels: Record<string, string>, code: string): string {
  return labels[code] ?? code;
}

type Column = (typeof COLUMNS)[number];
type Change = "CREATED" | "UPDATED" | "NO_CHANGE";
