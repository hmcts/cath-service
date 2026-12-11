import { type DatePart, migrationCy } from "@hmcts/migration";

const datePartNames: Record<DatePart, string> = { day: "diwrnod", month: "mis", year: "blwyddyn" };

const dateMessages = (name: "from" | "to") => ({
  required: `[WELSH TRANSLATION REQUIRED: 'Enter the date records were created or changed ${name}']`,
  missingParts: (parts: DatePart[]) =>
    `[WELSH TRANSLATION REQUIRED: 'The date records were created or changed ${name} must include a ${parts.map((part) => datePartNames[part]).join(" a ")}']`,
  invalid: `[WELSH TRANSLATION REQUIRED: 'The date records were created or changed ${name} must be a real date']`,
  future: `[WELSH TRANSLATION REQUIRED: 'The date records were created or changed ${name} must be today or in the past']`
});

export const cy = {
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Reverse users (including subscriptions)']",
  back: "Yn ôl",
  errorSummaryTitle: "Mae yna broblem",
  warningIconText: "[WELSH TRANSLATION REQUIRED: 'Warning']",
  topWarning:
    "[WELSH TRANSLATION REQUIRED: 'A reverse migration writes users and subscriptions into OG CaTH, which is a live service. Records are created or updated, never deleted.']",
  summaryHeading: "Crynodeb",
  summary: {
    missingOrDifferent: "[WELSH TRANSLATION REQUIRED: 'Missing from OG CaTH or different']",
    lastReverseMigration: "[WELSH TRANSLATION REQUIRED: 'Last reverse migration']",
    fromDryRun: (users: number, subscriptions: number, time: string, email: string) =>
      `[WELSH TRANSLATION REQUIRED: '${users} users and ${subscriptions} subscriptions, from the dry run of all records at ${time} by ${email}']`,
    needsDryRun: "[WELSH TRANSLATION REQUIRED: 'Run a dry run of all records to see what is missing from OG CaTH']",
    noRunsYet: "[WELSH TRANSLATION REQUIRED: 'No reverse migrations yet']",
    lastMigrationValue: (time: string, email: string, status: string) => `[WELSH TRANSLATION REQUIRED: '${time} by ${email} (${status})']`
  },
  formLegend: "[WELSH TRANSLATION REQUIRED: 'Which records do you want to migrate back to OG CaTH?']",
  dateRangeHint:
    "[WELSH TRANSLATION REQUIRED: 'Includes users who were created, last signed in or added a subscription between these dates. To include every change, choose all records.']",
  changedFromLegend: "O",
  changedToLegend: "I",
  dateHint: "Er enghraifft, 27 3 2026",
  dateParts: { day: "Diwrnod", month: "Mis", year: "Blwyddyn" },
  dryRunHint:
    "[WELSH TRANSLATION REQUIRED: 'A dry run checks every selected record against OG CaTH and reports what would be written, skipped or fail, without writing anything. You need one with the same options before you can start the reverse migration.']",
  dryRunButton: "[WELSH TRANSLATION REQUIRED: 'Dry run']",
  startButton: "[WELSH TRANSLATION REQUIRED: 'Start reverse migration']",
  historyHeading: migrationCy.history.heading,
  noRuns: migrationCy.history.noRuns,
  historyLabels: { ...migrationCy.history.labels, options: "[WELSH TRANSLATION REQUIRED: 'Records selected']" },
  counts: migrationCy.history.counts,
  dryRunCounts: migrationCy.history.dryRunCounts,
  viewActiveRun: migrationCy.history.viewActiveRun,
  latestRunProblem: migrationCy.history.latestRunProblem,
  latestRunFailed: migrationCy.history.latestRunFailed,
  viewRun: migrationCy.history.viewRun,
  validation: {
    scopeRequired: "[WELSH TRANSLATION REQUIRED: 'Select which records you want to migrate']",
    changedFrom: dateMessages("from"),
    changedTo: dateMessages("to"),
    fromAfterTo:
      "[WELSH TRANSLATION REQUIRED: 'The date records were created or changed from must be the same as or before the date they were created or changed to']"
  }
};
