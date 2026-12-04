import type { DatePart } from "@hmcts/migration";

const datePartNames: Record<DatePart, string> = { day: "day", month: "month", year: "year" };

const dateMessages = (name: "from" | "to") => ({
  required: `Enter the ${name} date`,
  missingParts: (parts: DatePart[]) => `The ${name} date must include a ${parts.map((part) => datePartNames[part]).join(" and ")}`,
  invalid: `The ${name} date must be a real date`
});

export const en = {
  pageTitle: "Publications",
  back: "Back",
  errorSummaryTitle: "There is a problem",
  errorTitlePrefix: "Error:",
  summaryHeading: "Summary",
  countsCaption: "Publications in OG CaTH compared with AI CaTH",
  countsHeadings: { record: "Record", ogCath: "OG CaTH", aiCath: "AI CaTH" },
  counts: {
    artefacts: "Artefacts",
    flatFiles: "Flat files",
    publicationFiles: "Publication files"
  },
  notCountedYet: "Not counted yet",
  notTracked: "Not tracked",
  filesValue: (count: number, size: string) => `${count} (${size})`,
  ogAsAt: (time: string) =>
    `OG CaTH counts are as at ${time}, from the latest run. Publication files are counted only by a finished run of all publications, from every source system and including expired publications.`,
  ogNotCounted: "OG CaTH has not been counted yet. Run a dry run to count it.",
  aiFilesHint: "AI CaTH does not keep a count of its PDF and Excel files, so its publication files are not tracked.",
  breakdownCaption: "By source system",
  breakdownHeadings: { sourceSystem: "Source system", ogCath: "OG CaTH", aiCath: "AI CaTH" },
  noBreakdown: "No publications in either system yet.",
  summary: {
    newData: "New data available",
    lastRun: "Last run",
    newDataNotChecked: "Select Check for new data to count publications not yet in AI CaTH",
    newDataValue: (notInAiCath: number, newerInOgCath: number, time: string, options: string) =>
      `${notInAiCath} not yet in AI CaTH and ${newerInOgCath} newer in OG CaTH, before their files are checked (${options}), checked at ${time}`,
    newDataHint:
      "Check for new data counts publications (artefacts), not their files, and compares them with what AI CaTH holds now, not with the last run. Their files are checked only by a dry run or a migration.",
    noRunsYet: "No runs yet",
    lastRunValue: (type: string, time: string, email: string, status: string) => `${type} at ${time} by ${email} (${status})`
  },
  formLegend: "Which publications do you want to migrate?",
  dateRangeHint: "Includes publications whose content date, or any part of whose display period, falls between these dates.",
  dateFromLegend: "From",
  dateToLegend: "To",
  dateHint: "For example, 27 3 2026",
  dateParts: { day: "Day", month: "Month", year: "Year" },
  artefactIdLabel: "OG CaTH artefact ID",
  artefactIdHint: "For example, 1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d",
  courtLabel: "Court or tribunal (optional)",
  courtHint: "Start typing the court name and select it from the list. Leave blank to include every court. Not used for an individual publication.",
  courtNoResults: "No court or tribunal found",
  sourceSystemsLegend: "Source systems (optional)",
  sourceSystemsHint: "Leave all unticked to include every source system. Not used for an individual publication.",
  includeExpiredLabel: "Include expired publications",
  includeExpiredHint: "Publications whose display period has ended. Not used for an individual publication.",
  expiredLegend: "Expired publications",
  dryRunButton: "Dry run",
  startButton: "Start migration",
  checkNewDataButton: "Check for new data",
  dryRunHint:
    "A dry run checks every selected record and its files and reports what would be migrated, skipped or fail, without changing anything. Check for new data counts what is not yet in AI CaTH without reading any files.",
  viewActiveRun: "View the migration in progress",
  latestRunProblem: "The latest run needs attention",
  latestRunFailed: (time: string, status: string) => `The run started at ${time} finished as ${status.toLowerCase()}.`,
  viewRun: "View run details and failures",
  ogTestUpload: {
    heading: "Test data (temporary)",
    text: "Publish OG CaTH's own test data for each list type to OG CaTH, for Aldershot Justice Centre (P&I ID 138), as a manual upload. Then run a dry run for that court to check that AI CaTH accepts each publication without changing it.",
    warning: "This publishes to OG CaTH, which sends its usual notifications to anyone subscribed to the court.",
    warningLabel: "Warning",
    button: "Upload test publications to OG CaTH"
  },
  historyHeading: "Run history",
  noRuns: "No migrations or dry runs have been run yet.",
  historyLabels: {
    started: "Started",
    type: "Type",
    options: "Publications selected",
    status: "Status",
    artefacts: "Artefacts",
    files: "Files",
    details: "Details",
    view: "View",
    viewRunLabel: (time: string) => `run started at ${time}`
  },
  runCounts: {
    migrated: (count: number) => `${count} migrated`,
    skipped: (count: number) => `${count} skipped`,
    failed: (count: number) => `${count} failed`
  },
  dryRunCounts: {
    migrated: (count: number) => `${count} would migrate`,
    skipped: (count: number) => `${count} skipped`,
    failed: (count: number) => `${count} would fail`
  },
  lookupErrors: {
    notFound: "No publication found in OG CaTH with that artefact ID"
  },
  validation: {
    scopeRequired: "Select which publications you want to migrate",
    dateFrom: dateMessages("from"),
    dateTo: dateMessages("to"),
    fromAfterTo: "The from date must be the same as or before the to date",
    artefactIdRequired: "Enter an artefact ID",
    artefactIdFormat: "Enter an artefact ID in the correct format, like 1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d",
    courtNotSelected: "Select a court or tribunal from the list"
  }
};
