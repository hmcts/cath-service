import { migrationEn } from "@hmcts/migration";

// The run page sections are shared with the reverse users run page
export const en = {
  ...migrationEn.runPage,
  pageTitle: "Migration run",
  back: "Back",
  details: {
    type: "Type",
    usersSelected: "Users selected",
    status: "Status",
    started: "Started",
    startedBy: "Started by",
    finished: "Finished",
    notFinished: "Not finished yet"
  },
  userChanges: {
    heading: "Changes made to existing users",
    dryRunHeading: "Changes the migration would make to existing users",
    hint: "Users already in AI CaTH are counted as skipped above, but are updated to match OG CaTH. Their email is not changed.",
    change: "Change",
    count: "Count",
    usersChanged: "Users with any change",
    detailsUpdated: "Users whose name or role is updated",
    subscriptionsAdded: "Subscriptions added",
    subscriptionsRemoved: "Subscriptions removed",
    listPreferencesChanged: "Users whose list types or languages change"
  },
  startMigrationHint: "Migrate the same users as this dry run. You can check the users and counts before the migration starts.",
  startMigrationButton: "Start migration",
  usersHeading: "Users in this run",
  usersHint:
    "The spreadsheet lists each OG CaTH user in this run and what happens to them. Names, roles, subscriptions, list types and languages are updated, added or removed to match OG CaTH, and are highlighted. An email that differs in AI CaTH is highlighted but is not updated.",
  downloadUsersExcel: "Download users (Excel)"
};
