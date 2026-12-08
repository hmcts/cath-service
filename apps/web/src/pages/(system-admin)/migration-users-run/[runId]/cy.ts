export const cy = {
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
  inProgressHint: "[WELSH TRANSLATION REQUIRED: 'This run is still in progress. Refresh the page to see the latest counts.']",
  refreshLink: "[WELSH TRANSLATION REQUIRED: 'Refresh']",
  talliesHeading: "[WELSH TRANSLATION REQUIRED: 'Counts']",
  talliesCaption: "[WELSH TRANSLATION REQUIRED: 'Records migrated, skipped and failed in this run']",
  tallies: {
    recordType: "[WELSH TRANSLATION REQUIRED: 'Record type']",
    sourceTotal: "[WELSH TRANSLATION REQUIRED: 'In OG CaTH']",
    migrated: "[WELSH TRANSLATION REQUIRED: 'Migrated']",
    wouldMigrate: "[WELSH TRANSLATION REQUIRED: 'Would migrate']",
    skipped: "[WELSH TRANSLATION REQUIRED: 'Skipped']",
    failed: "[WELSH TRANSLATION REQUIRED: 'Failed']",
    notCountedYet: "[WELSH TRANSLATION REQUIRED: 'Not counted yet']"
  },
  skipReasonsCaption: "[WELSH TRANSLATION REQUIRED: 'Why records were skipped']",
  skipReasonHeadings: {
    reason: "Rheswm",
    users: "[WELSH TRANSLATION REQUIRED: 'Users']",
    subscriptions: "[WELSH TRANSLATION REQUIRED: 'Subscriptions']"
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
  downloadUsersExcel: "[WELSH TRANSLATION REQUIRED: 'Download users (Excel)']",
  failuresHeading: "[WELSH TRANSLATION REQUIRED: 'Failed records']",
  noFailures: "[WELSH TRANSLATION REQUIRED: 'No records failed.']",
  downloadAllCsv: "[WELSH TRANSLATION REQUIRED: 'Download all failures as CSV']",
  failuresCount: (count: number) => `[WELSH TRANSLATION REQUIRED: '${count} failed records']`,
  sectionSummary: (count: number) => (count === 1 ? "[WELSH TRANSLATION REQUIRED: '1 record']" : `[WELSH TRANSLATION REQUIRED: '${count} records']`),
  sectionCaption: (reason: string) => `[WELSH TRANSLATION REQUIRED: 'Failed records']: ${reason}`,
  downloadSectionCsv: "[WELSH TRANSLATION REQUIRED: 'Download these failures as CSV']",
  downloadSectionCsvHidden: (reason: string) => `: ${reason}`,
  sectionPaginationLabel: (reason: string) => `[WELSH TRANSLATION REQUIRED: 'Pages of failed records']: ${reason}`,
  accordion: {
    showAllSections: "[WELSH TRANSLATION REQUIRED: 'Show all sections']",
    hideAllSections: "[WELSH TRANSLATION REQUIRED: 'Hide all sections']",
    showSection: "[WELSH TRANSLATION REQUIRED: 'Show']",
    hideSection: "[WELSH TRANSLATION REQUIRED: 'Hide']",
    showSectionAriaLabel: "[WELSH TRANSLATION REQUIRED: 'Show this section']",
    hideSectionAriaLabel: "[WELSH TRANSLATION REQUIRED: 'Hide this section']"
  },
  paginationLabels: {
    previous: "Blaenorol",
    next: "Nesaf"
  }
};
