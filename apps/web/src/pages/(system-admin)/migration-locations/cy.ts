export const cy = {
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Locations']",
  back: "[WELSH TRANSLATION REQUIRED: 'Back']",
  intro:
    "[WELSH TRANSLATION REQUIRED: 'Replace the AI CaTH locations with the OG CaTH locations, so that migrated publications and subscriptions find the same courts.']",
  errorPrefix: "[WELSH TRANSLATION REQUIRED: 'Error:']",
  errorSummaryTitle: "[WELSH TRANSLATION REQUIRED: 'There is a problem']",
  summary: {
    aiLocations: "[WELSH TRANSLATION REQUIRED: 'Locations in AI CaTH']",
    ogLocations: "[WELSH TRANSLATION REQUIRED: 'Locations in OG CaTH at the last run']",
    lastRun: "[WELSH TRANSLATION REQUIRED: 'Last run']",
    noRuns: "[WELSH TRANSLATION REQUIRED: 'No runs yet']",
    notKnown: "[WELSH TRANSLATION REQUIRED: 'Not known yet']",
    by: "[WELSH TRANSLATION REQUIRED: 'by']"
  },
  outcome: {
    dryRunCompleteTitle: "[WELSH TRANSLATION REQUIRED: 'Dry run complete']",
    migrationCompleteTitle: "[WELSH TRANSLATION REQUIRED: 'Location migration complete']",
    failedTitle: "[WELSH TRANSLATION REQUIRED: 'The last run failed']",
    inProgressTitle: "[WELSH TRANSLATION REQUIRED: 'A run is in progress']",
    inProgressText: "[WELSH TRANSLATION REQUIRED: 'Refresh this page to see when it has finished.']",
    nothingWritten: "[WELSH TRANSLATION REQUIRED: 'A dry run does not change any data.']",
    download: "[WELSH TRANSLATION REQUIRED: 'Download comparison (Excel)']",
    blocked: "[WELSH TRANSLATION REQUIRED: 'The migration cannot start because the dry run found problems. The Problems sheet in the Excel file lists them.']"
  },
  counts: {
    added: "[WELSH TRANSLATION REQUIRED: 'Added']",
    changed: "[WELSH TRANSLATION REQUIRED: 'Changed']",
    idChanged: "[WELSH TRANSLATION REQUIRED: 'ID changed']",
    removed: "[WELSH TRANSLATION REQUIRED: 'Removed']",
    unchanged: "[WELSH TRANSLATION REQUIRED: 'Unchanged']",
    notRemoved: "[WELSH TRANSLATION REQUIRED: 'Not removed']"
  },
  dryRunButton: "[WELSH TRANSLATION REQUIRED: 'Dry run']",
  startMigrationButton: "[WELSH TRANSLATION REQUIRED: 'Start migration']",
  dryRunFirst: "[WELSH TRANSLATION REQUIRED: 'Do a dry run with no problems before you start the migration.']",
  history: {
    caption: "[WELSH TRANSLATION REQUIRED: 'Run history']",
    noRuns: "[WELSH TRANSLATION REQUIRED: 'There are no runs yet.']",
    started: "[WELSH TRANSLATION REQUIRED: 'Started']",
    runBy: "[WELSH TRANSLATION REQUIRED: 'Run by']",
    type: "[WELSH TRANSLATION REQUIRED: 'Type']",
    status: "[WELSH TRANSLATION REQUIRED: 'Status']",
    file: "[WELSH TRANSLATION REQUIRED: 'File']",
    dryRun: "[WELSH TRANSLATION REQUIRED: 'Dry run']",
    migration: "[WELSH TRANSLATION REQUIRED: 'Migration']",
    download: "[WELSH TRANSLATION REQUIRED: 'Download']",
    downloadContext: "[WELSH TRANSLATION REQUIRED: 'Excel file for run started']",
    noFile: "[WELSH TRANSLATION REQUIRED: 'None']"
  },
  statuses: {
    COMPLETED: "[WELSH TRANSLATION REQUIRED: 'Completed']",
    IN_PROGRESS: "[WELSH TRANSLATION REQUIRED: 'In progress']",
    FAILED: "[WELSH TRANSLATION REQUIRED: 'Failed']"
  },
  failureReasons: {
    notConfigured: "[WELSH TRANSLATION REQUIRED: 'PIP data management is not configured in this environment']",
    tokenFailure: "[WELSH TRANSLATION REQUIRED: 'Could not get an access token for PIP data management']",
    unreachable: "[WELSH TRANSLATION REQUIRED: 'Could not reach PIP data management']",
    timeout: "[WELSH TRANSLATION REQUIRED: 'The request to PIP data management timed out']",
    httpError: "[WELSH TRANSLATION REQUIRED: 'PIP data management returned an error']",
    invalidPayload: "[WELSH TRANSLATION REQUIRED: 'PIP data management returned locations in an unexpected format']",
    blocked: "[WELSH TRANSLATION REQUIRED: 'The comparison found problems, so nothing was changed']",
    planChanged: "[WELSH TRANSLATION REQUIRED: 'OG CaTH or AI CaTH changed since the dry run, so nothing was changed. Do a new dry run']",
    transactionFailed: "[WELSH TRANSLATION REQUIRED: 'The migration failed and nothing was changed']",
    interrupted: "[WELSH TRANSLATION REQUIRED: 'The run was interrupted']",
    alreadyRunning: "[WELSH TRANSLATION REQUIRED: 'A location migration run is already in progress. Wait for it to finish.']",
    staleDryRun: "[WELSH TRANSLATION REQUIRED: 'The dry run is out of date. Do a new dry run']",
    unexpectedError: "[WELSH TRANSLATION REQUIRED: 'Something went wrong']"
  },
  notRemoved: {
    caption: "[WELSH TRANSLATION REQUIRED: 'Locations not removed']",
    hint: "[WELSH TRANSLATION REQUIRED: 'These AI CaTH locations are not in OG CaTH but were not removed because records still use them.']",
    locationId: "[WELSH TRANSLATION REQUIRED: 'Location ID']",
    name: "[WELSH TRANSLATION REQUIRED: 'Name']",
    reason: "[WELSH TRANSLATION REQUIRED: 'Reason']",
    usedBy: "[WELSH TRANSLATION REQUIRED: 'Used by']",
    and: "[WELSH TRANSLATION REQUIRED: 'and']",
    publication: "[WELSH TRANSLATION REQUIRED: 'publication']",
    publications: "[WELSH TRANSLATION REQUIRED: 'publications']",
    archivedPublication: "[WELSH TRANSLATION REQUIRED: 'archived publication']",
    archivedPublications: "[WELSH TRANSLATION REQUIRED: 'archived publications']",
    subscription: "[WELSH TRANSLATION REQUIRED: 'subscription']",
    subscriptions: "[WELSH TRANSLATION REQUIRED: 'subscriptions']"
  }
};
