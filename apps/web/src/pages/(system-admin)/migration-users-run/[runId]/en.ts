export const en = {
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
  inProgressHint: "This run is still in progress. Refresh the page to see the latest counts.",
  refreshLink: "Refresh",
  talliesHeading: "Counts",
  talliesCaption: "Records migrated, skipped and failed in this run",
  tallies: {
    recordType: "Record type",
    sourceTotal: "In OG CaTH",
    migrated: "Migrated",
    wouldMigrate: "Would migrate",
    skipped: "Skipped",
    failed: "Failed",
    notCountedYet: "Not counted yet"
  },
  skipReasonsCaption: "Why records were skipped",
  skipReasonHeadings: {
    reason: "Reason",
    users: "Users",
    subscriptions: "Subscriptions"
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
  downloadUsersExcel: "Download users (Excel)",
  failuresHeading: "Failed records",
  noFailures: "No records failed.",
  downloadAllCsv: "Download all failures as CSV",
  failuresCount: (count: number) => `${count} failed records`,
  sectionSummary: (count: number) => (count === 1 ? "1 record" : `${count} records`),
  sectionCaption: (reason: string) => `Failed records: ${reason}`,
  downloadSectionCsv: "Download these failures as CSV",
  downloadSectionCsvHidden: (reason: string) => `: ${reason}`,
  sectionPaginationLabel: (reason: string) => `Pages of failed records: ${reason}`,
  accordion: {
    showAllSections: "Show all sections",
    hideAllSections: "Hide all sections",
    showSection: "Show",
    hideSection: "Hide",
    showSectionAriaLabel: "Show this section",
    hideSectionAriaLabel: "Hide this section"
  },
  paginationLabels: {
    previous: "Previous",
    next: "Next"
  }
};
