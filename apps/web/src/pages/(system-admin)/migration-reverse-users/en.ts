import { type DatePart, migrationEn } from "@hmcts/migration";

const datePartNames: Record<DatePart, string> = { day: "day", month: "month", year: "year" };

const dateMessages = (name: "from" | "to") => ({
  required: `Enter the date records were created or changed ${name}`,
  missingParts: (parts: DatePart[]) =>
    `The date records were created or changed ${name} must include a ${parts.map((part) => datePartNames[part]).join(" and ")}`,
  invalid: `The date records were created or changed ${name} must be a real date`,
  future: `The date records were created or changed ${name} must be today or in the past`
});

export const en = {
  pageTitle: "Reverse users (including subscriptions)",
  back: "Back",
  errorSummaryTitle: "There is a problem",
  warningIconText: "Warning",
  topWarning: "A reverse migration writes users and subscriptions into OG CaTH, which is a live service. Records are created or updated, never deleted.",
  summaryHeading: "Summary",
  summary: {
    missingOrDifferent: "Missing from OG CaTH or different",
    lastReverseMigration: "Last reverse migration",
    fromDryRun: (users: number, subscriptions: number, time: string, email: string) =>
      `${users} ${users === 1 ? "user" : "users"} and ${subscriptions} ${subscriptions === 1 ? "subscription" : "subscriptions"}, from the dry run of all records at ${time} by ${email}`,
    needsDryRun: "Run a dry run of all records to see what is missing from OG CaTH",
    noRunsYet: "No reverse migrations yet",
    lastMigrationValue: (time: string, email: string, status: string) => `${time} by ${email} (${status})`
  },
  formLegend: "Which records do you want to migrate back to OG CaTH?",
  dateRangeHint: "Includes users who were created, last signed in or added a subscription between these dates. To include every change, choose all records.",
  changedFromLegend: "From",
  changedToLegend: "To",
  dateHint: "For example, 27 3 2026",
  dateParts: { day: "Day", month: "Month", year: "Year" },
  dryRunHint:
    "A dry run checks every selected record against OG CaTH and reports what would be written, skipped or fail, without writing anything. You need one with the same options before you can start the reverse migration.",
  dryRunButton: "Dry run",
  startButton: "Start reverse migration",
  historyHeading: migrationEn.history.heading,
  noRuns: migrationEn.history.noRuns,
  historyLabels: { ...migrationEn.history.labels, options: "Records selected" },
  counts: migrationEn.history.counts,
  dryRunCounts: migrationEn.history.dryRunCounts,
  viewActiveRun: migrationEn.history.viewActiveRun,
  latestRunProblem: migrationEn.history.latestRunProblem,
  latestRunFailed: migrationEn.history.latestRunFailed,
  viewRun: migrationEn.history.viewRun,
  validation: {
    scopeRequired: "Select which records you want to migrate",
    changedFrom: dateMessages("from"),
    changedTo: dateMessages("to"),
    fromAfterTo: "The date records were created or changed from must be the same as or before the date they were created or changed to"
  }
};
