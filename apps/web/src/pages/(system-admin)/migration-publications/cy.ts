import type { DatePart } from "@hmcts/migration";

const datePartNames: Record<DatePart, string> = { day: "diwrnod", month: "mis", year: "blwyddyn" };

const dateMessages = (name: "from" | "to") => ({
  required: `[WELSH TRANSLATION REQUIRED: 'Enter the ${name} date']`,
  missingParts: (parts: DatePart[]) =>
    `[WELSH TRANSLATION REQUIRED: 'The ${name} date must include a']: ${parts.map((part) => datePartNames[part]).join(" a ")}`,
  invalid: `[WELSH TRANSLATION REQUIRED: 'The ${name} date must be a real date']`
});

export const cy = {
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Publications']",
  back: "Yn ôl",
  errorSummaryTitle: "Mae yna broblem",
  errorTitlePrefix: "Gwall:",
  summaryHeading: "Crynodeb",
  countsCaption: "[WELSH TRANSLATION REQUIRED: 'Publications in OG CaTH compared with AI CaTH']",
  countsHeadings: { record: "[WELSH TRANSLATION REQUIRED: 'Record']", ogCath: "OG CaTH", aiCath: "AI CaTH" },
  counts: {
    artefacts: "[WELSH TRANSLATION REQUIRED: 'Artefacts']",
    flatFiles: "[WELSH TRANSLATION REQUIRED: 'Flat files']",
    publicationFiles: "[WELSH TRANSLATION REQUIRED: 'Publication files']"
  },
  notCountedYet: "[WELSH TRANSLATION REQUIRED: 'Not counted yet']",
  notTracked: "[WELSH TRANSLATION REQUIRED: 'Not tracked']",
  filesValue: (count: number, size: string) => `${count} (${size})`,
  ogAsAt: (time: string) =>
    `[WELSH TRANSLATION REQUIRED: 'OG CaTH counts are as at ${time}, from the latest run. Publication files are counted only by a finished run of all publications, from every source system and including expired publications.']`,
  ogNotCounted: "[WELSH TRANSLATION REQUIRED: 'OG CaTH has not been counted yet. Run a dry run to count it.']",
  aiFilesHint: "[WELSH TRANSLATION REQUIRED: 'AI CaTH does not keep a count of its PDF and Excel files, so its publication files are not tracked.']",
  breakdownCaption: "[WELSH TRANSLATION REQUIRED: 'By source system']",
  breakdownHeadings: { sourceSystem: "[WELSH TRANSLATION REQUIRED: 'Source system']", ogCath: "OG CaTH", aiCath: "AI CaTH" },
  noBreakdown: "[WELSH TRANSLATION REQUIRED: 'No publications in either system yet.']",
  summary: {
    newData: "[WELSH TRANSLATION REQUIRED: 'New data available']",
    lastRun: "[WELSH TRANSLATION REQUIRED: 'Last run']",
    newDataNotChecked: "[WELSH TRANSLATION REQUIRED: 'Select Check for new data to count publications not yet in AI CaTH']",
    newDataValue: (notInAiCath: number, newerInOgCath: number, time: string, options: string) =>
      `[WELSH TRANSLATION REQUIRED: '${notInAiCath} not yet in AI CaTH and ${newerInOgCath} newer in OG CaTH, before their files are checked (${options}), checked at ${time}']`,
    newDataHint:
      "[WELSH TRANSLATION REQUIRED: 'Check for new data counts publications (artefacts), not their files, and compares them with what AI CaTH holds now, not with the last run. Their files are checked only by a dry run or a migration.']",
    noRunsYet: "[WELSH TRANSLATION REQUIRED: 'No runs yet']",
    lastRunValue: (type: string, time: string, email: string, status: string) => `[WELSH TRANSLATION REQUIRED: '${type} at ${time} by ${email} (${status})']`
  },
  formLegend: "[WELSH TRANSLATION REQUIRED: 'Which publications do you want to migrate?']",
  dateRangeHint: "[WELSH TRANSLATION REQUIRED: 'Includes publications whose content date, or any part of whose display period, falls between these dates.']",
  dateFromLegend: "[WELSH TRANSLATION REQUIRED: 'From']",
  dateToLegend: "[WELSH TRANSLATION REQUIRED: 'To']",
  dateHint: "Er enghraifft, 27 3 2026",
  dateParts: { day: "Diwrnod", month: "Mis", year: "Blwyddyn" },
  artefactIdLabel: "[WELSH TRANSLATION REQUIRED: 'OG CaTH artefact ID']",
  artefactIdHint: "Er enghraifft, 1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d",
  courtLabel: "[WELSH TRANSLATION REQUIRED: 'Court or tribunal (optional)']",
  courtHint:
    "[WELSH TRANSLATION REQUIRED: 'Start typing the court name and select it from the list. Leave blank to include every court. Not used for an individual publication.']",
  courtNoResults: "[WELSH TRANSLATION REQUIRED: 'No court or tribunal found']",
  sourceSystemsLegend: "[WELSH TRANSLATION REQUIRED: 'Source systems (optional)']",
  sourceSystemsHint: "[WELSH TRANSLATION REQUIRED: 'Leave all unticked to include every source system. Not used for an individual publication.']",
  includeExpiredLabel: "[WELSH TRANSLATION REQUIRED: 'Include expired publications']",
  includeExpiredHint: "[WELSH TRANSLATION REQUIRED: 'Publications whose display period has ended. Not used for an individual publication.']",
  expiredLegend: "[WELSH TRANSLATION REQUIRED: 'Expired publications']",
  dryRunButton: "[WELSH TRANSLATION REQUIRED: 'Dry run']",
  startButton: "[WELSH TRANSLATION REQUIRED: 'Start migration']",
  checkNewDataButton: "[WELSH TRANSLATION REQUIRED: 'Check for new data']",
  dryRunHint:
    "[WELSH TRANSLATION REQUIRED: 'A dry run checks every selected record and its files and reports what would be migrated, skipped or fail, without changing anything. Check for new data counts what is not yet in AI CaTH without reading any files.']",
  viewActiveRun: "[WELSH TRANSLATION REQUIRED: 'View the migration in progress']",
  latestRunProblem: "[WELSH TRANSLATION REQUIRED: 'The latest run needs attention']",
  latestRunFailed: (time: string, status: string) => `[WELSH TRANSLATION REQUIRED: 'The run started at ${time} finished as ${status}.']`,
  viewRun: "[WELSH TRANSLATION REQUIRED: 'View run details and failures']",
  ogTestUpload: {
    heading: "[WELSH TRANSLATION REQUIRED: 'Test data (temporary)']",
    text: "[WELSH TRANSLATION REQUIRED: 'Publish OG CaTH's own test data for each list type to OG CaTH, for Aldershot Justice Centre (P&I ID 138), as a manual upload. Then run a dry run for that court to check that AI CaTH accepts each publication without changing it.']",
    warning: "[WELSH TRANSLATION REQUIRED: 'This publishes to OG CaTH, which sends its usual notifications to anyone subscribed to the court.']",
    warningLabel: "Rhybudd",
    button: "[WELSH TRANSLATION REQUIRED: 'Upload test publications to OG CaTH']"
  },
  historyHeading: "[WELSH TRANSLATION REQUIRED: 'Run history']",
  noRuns: "[WELSH TRANSLATION REQUIRED: 'No migrations or dry runs have been run yet.']",
  historyLabels: {
    started: "[WELSH TRANSLATION REQUIRED: 'Started']",
    type: "[WELSH TRANSLATION REQUIRED: 'Type']",
    options: "[WELSH TRANSLATION REQUIRED: 'Publications selected']",
    status: "Statws",
    artefacts: "[WELSH TRANSLATION REQUIRED: 'Artefacts']",
    files: "[WELSH TRANSLATION REQUIRED: 'Files']",
    details: "Manylion",
    view: "Gweld",
    viewRunLabel: (time: string) => `[WELSH TRANSLATION REQUIRED: 'run started at ${time}']`
  },
  runCounts: {
    migrated: (count: number) => `[WELSH TRANSLATION REQUIRED: '${count} migrated']`,
    skipped: (count: number) => `[WELSH TRANSLATION REQUIRED: '${count} skipped']`,
    failed: (count: number) => `[WELSH TRANSLATION REQUIRED: '${count} failed']`
  },
  dryRunCounts: {
    migrated: (count: number) => `[WELSH TRANSLATION REQUIRED: '${count} would migrate']`,
    skipped: (count: number) => `[WELSH TRANSLATION REQUIRED: '${count} skipped']`,
    failed: (count: number) => `[WELSH TRANSLATION REQUIRED: '${count} would fail']`
  },
  lookupErrors: {
    notFound: "[WELSH TRANSLATION REQUIRED: 'No publication found in OG CaTH with that artefact ID']"
  },
  validation: {
    scopeRequired: "[WELSH TRANSLATION REQUIRED: 'Select which publications you want to migrate']",
    dateFrom: dateMessages("from"),
    dateTo: dateMessages("to"),
    fromAfterTo: "[WELSH TRANSLATION REQUIRED: 'The from date must be the same as or before the to date']",
    artefactIdRequired: "[WELSH TRANSLATION REQUIRED: 'Enter an artefact ID']",
    artefactIdFormat: "[WELSH TRANSLATION REQUIRED: 'Enter an artefact ID in the correct format, like 1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d']",
    courtNotSelected: "[WELSH TRANSLATION REQUIRED: 'Select a court or tribunal from the list']"
  }
};
