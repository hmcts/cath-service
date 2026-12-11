export const cy = {
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Publications migration run']",
  back: "Yn ôl",
  details: {
    type: "Math",
    publicationsSelected: "[WELSH TRANSLATION REQUIRED: 'Publications selected']",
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
    artefacts: "[WELSH TRANSLATION REQUIRED: 'Artefacts']",
    files: "[WELSH TRANSLATION REQUIRED: 'Files']"
  },
  bytesHeading: "[WELSH TRANSLATION REQUIRED: 'Data']",
  bytes: {
    checksumOnly: "[WELSH TRANSLATION REQUIRED: 'Files checked by CRC-32 only, as OG CaTH gave no size for them']",
    found: "[WELSH TRANSLATION REQUIRED: 'Size of the selected files in OG CaTH']",
    copied: "[WELSH TRANSLATION REQUIRED: 'Copied to AI CaTH']",
    wouldCopy: "[WELSH TRANSLATION REQUIRED: 'Would be copied to AI CaTH']",
    notCountedYet: "[WELSH TRANSLATION REQUIRED: 'Not counted yet']"
  },
  publicationsHeading: "[WELSH TRANSLATION REQUIRED: 'Publications']",
  publicationsCount: (count: number, isDryRun: boolean) =>
    isDryRun ? `${count} [WELSH TRANSLATION REQUIRED: 'publications would be migrated']` : `${count} [WELSH TRANSLATION REQUIRED: 'publications migrated']`,
  noPublications: "[WELSH TRANSLATION REQUIRED: 'No publications to list for this run.']",
  downloadPublicationsExcel: "[WELSH TRANSLATION REQUIRED: 'Download publications as Excel (with a count per location)']",
  migrateHeading: "[WELSH TRANSLATION REQUIRED: 'Migrate these publications']",
  migrateHint:
    "[WELSH TRANSLATION REQUIRED: 'This dry run finished without any failures. You can now migrate the same selection. You will see how many publications OG CaTH has for it before the migration starts.']",
  migrateButton: "[WELSH TRANSLATION REQUIRED: 'Migrate publications']",
  errorSummaryTitle: "Mae yna broblem",
  errorTitlePrefix: "Gwall:",
  lookupNotFound: "[WELSH TRANSLATION REQUIRED: 'The publication is no longer in OG CaTH']",
  failuresHeading: "[WELSH TRANSLATION REQUIRED: 'Failed records']",
  noFailures: "[WELSH TRANSLATION REQUIRED: 'No records failed.']",
  downloadAllCsv: "[WELSH TRANSLATION REQUIRED: 'Download all failures as CSV']",
  failuresCount: (count: number) => `[WELSH TRANSLATION REQUIRED: '${count} failed records']`,
  sectionSummary: (count: number) => (count === 1 ? "[WELSH TRANSLATION REQUIRED: '1 record']" : `[WELSH TRANSLATION REQUIRED: '${count} records']`),
  sectionCaption: (reason: string) => `[WELSH TRANSLATION REQUIRED: 'Failed records']: ${reason}`,
  downloadSectionCsv: "[WELSH TRANSLATION REQUIRED: 'Download these failures as CSV']",
  downloadSectionCsvHidden: (reason: string) => `: ${reason}`,
  sectionPaginationLabel: (reason: string) => `[WELSH TRANSLATION REQUIRED: 'Pages of failed records']: ${reason}`,
  notMigrated: {
    heading: "[WELSH TRANSLATION REQUIRED: 'Not migrated']",
    intro:
      "[WELSH TRANSLATION REQUIRED: 'These publications are left out on purpose, for example because they are OG CaTH test data. They do not count as failures.']",
    count: (count: number) =>
      count === 1 ? "[WELSH TRANSLATION REQUIRED: '1 publication not migrated']" : `[WELSH TRANSLATION REQUIRED: '${count} publications not migrated']`,
    downloadAllCsv: "[WELSH TRANSLATION REQUIRED: 'Download all publications not migrated as CSV']",
    downloadSectionCsv: "[WELSH TRANSLATION REQUIRED: 'Download these publications as CSV']",
    sectionCaption: (reason: string) => `[WELSH TRANSLATION REQUIRED: 'Not migrated']: ${reason}`,
    sectionPaginationLabel: (reason: string) => `[WELSH TRANSLATION REQUIRED: 'Pages of publications not migrated']: ${reason}`
  },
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
