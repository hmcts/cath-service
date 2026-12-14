import ExcelJS from "exceljs";
import type { MigrationLocale } from "../run/failure-csv.js";
import type { RunUserRecord } from "../run/run-queries.js";
import { fillCells, WORKBOOK_FILLS } from "../run/workbook-fills.js";
import { RUN_USER_OUTCOME } from "../users/run-user-report.js";

const SHEET_NAME = "Users";
const COLUMN_WIDTH = 24;
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true };

const COLUMNS = [
  "status",
  "change",
  "aiUserId",
  "ogUserId",
  "userProvenance",
  "role",
  "reason",
  "datesUpdated",
  "subscriptionsAdded",
  "subscriptionsInOg",
  "subscriptionsSkipped",
  "subscriptionsFailed",
  "listTypesAdded",
  "listLanguagesAdded",
  "listLanguagesRemoved",
  "listTypesFailed"
] as const;

const ROW_FILL: Partial<Record<string, string>> = {
  [RUN_USER_OUTCOME.NEW]: WORKBOOK_FILLS.added,
  [RUN_USER_OUTCOME.FAILED]: WORKBOOK_FILLS.failed,
  [RUN_USER_OUTCOME.SKIPPED]: WORKBOOK_FILLS.skipped
};

// One row per AI CaTH user in the run and what happens to them in OG CaTH. Like the stored rows, it holds IDs and codes,
// never an email or name (Decision U3)
export async function buildReverseUserRunWorkbook(users: RunUserRecord[], { isDryRun }: { isDryRun: boolean }, t: MigrationLocale): Promise<Buffer> {
  const text = t.reverseUsers.workbook;
  const headings: Record<Column, string> = { ...text.headings, ...(isDryRun ? text.dryRunHeadings : {}) };
  const reasons: Record<string, string> = { ...t.reverseUsers.failureReasons, ...t.reverseUsers.skipReasons };
  const changes = isDryRun ? t.userWorkbook.dryRunChanges : t.userWorkbook.changes;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(SHEET_NAME, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = COLUMNS.map((column) => ({ header: headings[column], width: COLUMN_WIDTH }));
  sheet.getRow(1).font = HEADER_FONT;

  for (const user of users) {
    const values: Record<Column, string | number> = {
      status: label(t.userWorkbook.outcomes, user.outcome),
      change: changes[findChange(user)],
      aiUserId: user.aiUserId ?? "",
      ogUserId: user.ogUserId ?? "",
      userProvenance: user.userProvenance ?? "",
      role: user.role ?? "",
      reason: user.reason ? label(reasons, user.reason) : "",
      datesUpdated: user.differingFields.map((field) => label(text.dateFields, field)).join("; "),
      subscriptionsAdded: user.subscriptionsAdded,
      subscriptionsInOg: user.subscriptionsInAi,
      subscriptionsSkipped: user.subscriptionsSkipped,
      subscriptionsFailed: user.subscriptionsFailed,
      listTypesAdded: user.listTypesAdded.join("; "),
      listLanguagesAdded: user.listLanguagesAdded.join("; "),
      listLanguagesRemoved: user.listLanguagesRemoved.join("; "),
      listTypesFailed: user.listTypesFailed
    };
    colourRow(sheet.addRow(COLUMNS.map((column) => values[column])), user);
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

// A new, failed or skipped user is coloured across the row. An existing user is coloured only where OG CaTH gets
// something added or a language replaced. A subscription or list type that cannot be sent is red on any row
function colourRow(row: ExcelJS.Row, user: RunUserRecord): void {
  const rowFill = ROW_FILL[user.outcome];
  if (rowFill) {
    fillCells(row, COLUMNS, COLUMNS, rowFill);
  } else {
    const added = addedColumns(user);
    if (added.length > 0) fillCells(row, COLUMNS, ["status", "change", ...added], WORKBOOK_FILLS.changed);
  }

  if (user.outcome === RUN_USER_OUTCOME.SKIPPED) return;
  const failed: Column[] = [
    ...(user.subscriptionsFailed > 0 ? (["subscriptionsFailed"] as const) : []),
    ...(user.listTypesFailed > 0 ? (["listTypesFailed"] as const) : [])
  ];
  fillCells(row, COLUMNS, failed, WORKBOOK_FILLS.failed);
}

function addedColumns(user: RunUserRecord): Column[] {
  return [
    ...(user.differingFields.length > 0 ? (["datesUpdated"] as const) : []),
    ...(user.subscriptionsAdded > 0 ? (["subscriptionsAdded"] as const) : []),
    ...(user.listTypesAdded.length > 0 ? (["listTypesAdded"] as const) : []),
    ...(user.listLanguagesAdded.length > 0 ? (["listLanguagesAdded"] as const) : []),
    ...(user.listLanguagesRemoved.length > 0 ? (["listLanguagesRemoved"] as const) : [])
  ];
}

// One value per user that can be filtered on, so existing users that change can be told from those that do not
function findChange(user: RunUserRecord): Change {
  if (user.outcome === RUN_USER_OUTCOME.NEW) return "CREATED";
  if (user.outcome === RUN_USER_OUTCOME.EXISTING && addedColumns(user).length > 0) return "UPDATED";
  return "NO_CHANGE";
}

function label(labels: Record<string, string>, code: string): string {
  return labels[code] ?? code;
}

type Column = (typeof COLUMNS)[number];
type Change = "CREATED" | "UPDATED" | "NO_CHANGE";
