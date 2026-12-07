export const en = {
  pageTitle: "Locations",
  back: "Back",
  intro: "Replace the AI CaTH locations with the OG CaTH locations, so that migrated publications and subscriptions find the same courts.",
  errorPrefix: "Error:",
  errorSummaryTitle: "There is a problem",
  summary: {
    aiLocations: "Locations in AI CaTH",
    ogLocations: "Locations in OG CaTH at the last run",
    lastRun: "Last run",
    noRuns: "No runs yet",
    notKnown: "Not known yet",
    by: "by"
  },
  outcome: {
    dryRunCompleteTitle: "Dry run complete",
    migrationCompleteTitle: "Location migration complete",
    failedTitle: "The last run failed",
    inProgressTitle: "A run is in progress",
    inProgressText: "Refresh this page to see when it has finished.",
    nothingWritten: "A dry run does not change any data.",
    download: "Download comparison (Excel)",
    blocked: "The migration cannot start because the dry run found problems. The Problems sheet in the Excel file lists them."
  },
  counts: {
    added: "Added",
    changed: "Changed",
    idChanged: "ID changed",
    removed: "Removed",
    unchanged: "Unchanged",
    notRemoved: "Not removed"
  },
  dryRunButton: "Dry run",
  startMigrationButton: "Start migration",
  dryRunFirst: "Do a dry run with no problems before you start the migration.",
  history: {
    caption: "Run history",
    noRuns: "There are no runs yet.",
    started: "Started",
    runBy: "Run by",
    type: "Type",
    status: "Status",
    file: "File",
    dryRun: "Dry run",
    migration: "Migration",
    download: "Download",
    downloadContext: "Excel file for run started",
    noFile: "None"
  },
  statuses: {
    COMPLETED: "Completed",
    IN_PROGRESS: "In progress",
    FAILED: "Failed"
  },
  failureReasons: {
    notConfigured: "PIP data management is not configured in this environment",
    tokenFailure: "Could not get an access token for PIP data management",
    unreachable: "Could not reach PIP data management",
    timeout: "The request to PIP data management timed out",
    httpError: "PIP data management returned an error",
    invalidPayload: "PIP data management returned locations in an unexpected format",
    blocked: "The comparison found problems, so nothing was changed",
    planChanged: "OG CaTH or AI CaTH changed since the dry run, so nothing was changed. Do a new dry run",
    transactionFailed: "The migration failed and nothing was changed",
    interrupted: "The run was interrupted",
    alreadyRunning: "A location migration run is already in progress. Wait for it to finish.",
    staleDryRun: "The dry run is out of date. Do a new dry run",
    unexpectedError: "Something went wrong"
  },
  notRemoved: {
    caption: "Locations not removed",
    hint: "These AI CaTH locations are not in OG CaTH but were not removed because records still use them.",
    locationId: "Location ID",
    name: "Name",
    reason: "Reason",
    usedBy: "Used by",
    and: "and",
    publication: "publication",
    publications: "publications",
    archivedPublication: "archived publication",
    archivedPublications: "archived publications",
    subscription: "subscription",
    subscriptions: "subscriptions"
  }
};
