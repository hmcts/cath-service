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
  failuresHeading: "Failed records",
  failuresCaption: "Records that could not be migrated",
  noFailures: "No records failed.",
  downloadCsv: "Download failed records (CSV)",
  failuresCount: (count: number) => `${count} failed records`,
  paginationLabels: {
    previous: "Previous",
    next: "Next"
  }
};
