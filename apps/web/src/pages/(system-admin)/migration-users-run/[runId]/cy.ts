import { migrationCy } from "@hmcts/migration";

// The run page sections are shared with the reverse users run page
export const cy = {
  ...migrationCy.runPage,
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Migration run']",
  back: "Yn ôl",
  details: {
    type: "Math",
    usersSelected: "[WELSH TRANSLATION REQUIRED: 'Users selected']",
    status: "Statws",
    started: "[WELSH TRANSLATION REQUIRED: 'Started']",
    startedBy: "[WELSH TRANSLATION REQUIRED: 'Started by']",
    finished: "[WELSH TRANSLATION REQUIRED: 'Finished']",
    notFinished: "[WELSH TRANSLATION REQUIRED: 'Not finished yet']"
  },
  userChanges: {
    heading: "[WELSH TRANSLATION REQUIRED: 'Changes made to existing users']",
    dryRunHeading: "[WELSH TRANSLATION REQUIRED: 'Changes the migration would make to existing users']",
    hint: "[WELSH TRANSLATION REQUIRED: 'Users already in AI CaTH are counted as skipped above, but are updated to match OG CaTH. Their email is not changed.']",
    change: "[WELSH TRANSLATION REQUIRED: 'Change']",
    count: "[WELSH TRANSLATION REQUIRED: 'Count']",
    usersChanged: "[WELSH TRANSLATION REQUIRED: 'Users with any change']",
    detailsUpdated: "[WELSH TRANSLATION REQUIRED: 'Users whose name or role is updated']",
    subscriptionsAdded: "[WELSH TRANSLATION REQUIRED: 'Subscriptions added']",
    subscriptionsRemoved: "[WELSH TRANSLATION REQUIRED: 'Subscriptions removed']",
    listPreferencesChanged: "[WELSH TRANSLATION REQUIRED: 'Users whose list types or languages change']"
  },
  startMigrationHint: "[WELSH TRANSLATION REQUIRED: 'Migrate the same users as this dry run. You can check the users and counts before the migration starts.']",
  startMigrationButton: "[WELSH TRANSLATION REQUIRED: 'Start migration']",
  usersHeading: "[WELSH TRANSLATION REQUIRED: 'Users in this run']",
  usersHint:
    "[WELSH TRANSLATION REQUIRED: 'The spreadsheet lists each OG CaTH user in this run and what happens to them. Names, roles, subscriptions, list types and languages are updated, added or removed to match OG CaTH, and are highlighted. An email that differs in AI CaTH is highlighted but is not updated.']",
  downloadUsersExcel: "[WELSH TRANSLATION REQUIRED: 'Download users (Excel)']"
};
