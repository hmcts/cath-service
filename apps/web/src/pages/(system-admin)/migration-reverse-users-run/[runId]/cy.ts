import { migrationCy } from "@hmcts/migration";

export const cy = {
  ...migrationCy.runPage,
  tallies: { ...migrationCy.runPage.tallies, sourceTotal: migrationCy.reverseUsers.sourceTotal },
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Reverse migration run']",
  back: "Yn ôl",
  details: {
    type: "Math",
    recordsSelected: "[WELSH TRANSLATION REQUIRED: 'Records selected']",
    started: "[WELSH TRANSLATION REQUIRED: 'Started']",
    startedBy: "[WELSH TRANSLATION REQUIRED: 'Started by']",
    finished: "[WELSH TRANSLATION REQUIRED: 'Finished']",
    notFinished: "[WELSH TRANSLATION REQUIRED: 'Not finished yet']"
  },
  startMigrationHint:
    "[WELSH TRANSLATION REQUIRED: 'Migrate the same records as this dry run to OG CaTH. You can check the counts before the migration starts.']",
  startMigrationButton: "[WELSH TRANSLATION REQUIRED: 'Start migration']",
  usersHeading: "[WELSH TRANSLATION REQUIRED: 'Users in this run']",
  usersHint:
    "[WELSH TRANSLATION REQUIRED: 'The spreadsheet lists each AI CaTH user in this run and what happened to them in OG CaTH. New users, and anything added to an existing user, are highlighted. Nothing is removed from OG CaTH, and names, email and role are not changed for an existing user.']",
  dryRunUsersHint:
    "[WELSH TRANSLATION REQUIRED: 'The spreadsheet lists each AI CaTH user in this dry run and what the migration would do to them in OG CaTH. New users, and anything that would be added to an existing user, are highlighted. Nothing is removed from OG CaTH, and names, email and role are not changed for an existing user.']",
  downloadUsersExcel: "[WELSH TRANSLATION REQUIRED: 'Download users (Excel)']"
};
