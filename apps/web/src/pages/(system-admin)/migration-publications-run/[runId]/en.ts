export const en = {
  pageTitle: "Publications migration run",
  back: "Back",
  details: {
    type: "Type",
    publicationsSelected: "Publications selected",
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
    artefacts: "Artefacts",
    files: "Files"
  },
  bytesHeading: "Data",
  bytes: {
    checksumOnly: "Files checked by CRC-32 only, as OG CaTH gave no size for them",
    found: "Size of the selected files in OG CaTH",
    copied: "Copied to AI CaTH",
    wouldCopy: "Would be copied to AI CaTH",
    notCountedYet: "Not counted yet"
  },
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
