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
  publicationsHeading: "Publications",
  publicationsCount: (count: number, isDryRun: boolean) => (isDryRun ? `${count} publications would be migrated` : `${count} publications migrated`),
  noPublications: "No publications to list for this run.",
  downloadPublicationsExcel: "Download publications as Excel (with a count per location)",
  migrateHeading: "Migrate these publications",
  migrateHint:
    "This dry run finished without any failures. You can now migrate the same selection. You will see how many publications OG CaTH has for it before the migration starts.",
  migrateButton: "Migrate publications",
  errorSummaryTitle: "There is a problem",
  errorTitlePrefix: "Error:",
  lookupNotFound: "The publication is no longer in OG CaTH",
  failuresHeading: "Failed records",
  noFailures: "No records failed.",
  downloadAllCsv: "Download all failures as CSV",
  failuresCount: (count: number) => `${count} failed records`,
  sectionSummary: (count: number) => (count === 1 ? "1 record" : `${count} records`),
  sectionCaption: (reason: string) => `Failed records: ${reason}`,
  downloadSectionCsv: "Download these failures as CSV",
  downloadSectionCsvHidden: (reason: string) => `: ${reason}`,
  sectionPaginationLabel: (reason: string) => `Pages of failed records: ${reason}`,
  notMigrated: {
    heading: "Not migrated",
    intro: "These publications are left out on purpose, for example because they are OG CaTH test data. They do not count as failures.",
    count: (count: number) => (count === 1 ? "1 publication not migrated" : `${count} publications not migrated`),
    downloadAllCsv: "Download all publications not migrated as CSV",
    downloadSectionCsv: "Download these publications as CSV",
    sectionCaption: (reason: string) => `Not migrated: ${reason}`,
    sectionPaginationLabel: (reason: string) => `Pages of publications not migrated: ${reason}`
  },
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
