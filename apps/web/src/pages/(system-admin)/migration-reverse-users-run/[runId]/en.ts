import { migrationEn } from "@hmcts/migration";

// The run page sections are shared with the users run page; the source here is AI CaTH
export const en = {
  ...migrationEn.runPage,
  tallies: { ...migrationEn.runPage.tallies, sourceTotal: migrationEn.reverseUsers.sourceTotal },
  pageTitle: "Reverse migration run",
  back: "Back",
  details: {
    type: "Type",
    recordsSelected: "Records selected",
    started: "Started",
    startedBy: "Started by",
    finished: "Finished",
    notFinished: "Not finished yet"
  },
  startMigrationHint: "Migrate the same records as this dry run to OG CaTH. You can check the counts before the migration starts.",
  startMigrationButton: "Start migration",
  usersHeading: "Users in this run",
  usersHint:
    "The spreadsheet lists each AI CaTH user in this run and what happened to them in OG CaTH. New users, and anything added to an existing user, are highlighted. Nothing is removed from OG CaTH, and names, email and role are not changed for an existing user.",
  dryRunUsersHint:
    "The spreadsheet lists each AI CaTH user in this dry run and what the migration would do to them in OG CaTH. New users, and anything that would be added to an existing user, are highlighted. Nothing is removed from OG CaTH, and names, email and role are not changed for an existing user.",
  downloadUsersExcel: "Download users (Excel)"
};
