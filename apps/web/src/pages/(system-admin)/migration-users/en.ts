import type { DatePart } from "@hmcts/migration";

const datePartNames: Record<DatePart, string> = { day: "day", month: "month", year: "year" };

const dateMessages = (name: "from" | "to") => ({
  required: `Enter the date users last signed in ${name}`,
  missingParts: (parts: DatePart[]) => `The date users last signed in ${name} must include a ${parts.map((part) => datePartNames[part]).join(" and ")}`,
  invalid: `The date users last signed in ${name} must be a real date`,
  future: `The date users last signed in ${name} must be today or in the past`
});

export const en = {
  pageTitle: "Users (including subscriptions)",
  back: "Back",
  errorSummaryTitle: "There is a problem",
  summaryHeading: "Summary",
  summary: {
    ogUsers: "Users in OG CaTH",
    ogSubscriptions: "Subscriptions in OG CaTH",
    aiUsers: "Users in AI CaTH",
    aiSubscriptions: "Subscriptions in AI CaTH",
    newData: "New data available",
    lastMigration: "Last migration",
    notCountedYet: "Not counted yet. Run a dry run of all users.",
    newDataNeedsDryRun: "Run a dry run of all users to see what would be migrated",
    noMigrationsYet: "No migrations yet",
    asAt: (count: number, time: string) => `${count} (as at ${time})`,
    newDataFromDryRun: (users: number, subscriptions: number, time: string, email: string) =>
      `${users} ${users === 1 ? "user" : "users"} and ${subscriptions} ${subscriptions === 1 ? "subscription" : "subscriptions"} would be migrated, from the dry run of all users at ${time} by ${email}`,
    lastMigrationValue: (time: string, email: string, status: string) => `${time} by ${email} (${status})`,
    lastMigrationScheduledValue: (time: string, status: string) => `${time}, scheduled (${status})`
  },
  formLegend: "Which users do you want to migrate?",
  dateRangeHint: "Users who have never signed in are matched on the date their account was created.",
  lastSignedInFromLegend: "From",
  lastSignedInToLegend: "To",
  dateHint: "For example, 27 3 2026",
  individualQueryLabel: "Email address or OG CaTH user ID",
  dateParts: { day: "Day", month: "Month", year: "Year" },
  dryRunButton: "Dry run",
  startButton: "Start migration",
  dryRunHint: "A dry run checks every selected record and reports what would be migrated, skipped or fail, without changing anything.",
  viewActiveRun: "View the migration in progress",
  latestRunProblem: "The latest run needs attention",
  latestRunFailed: (time: string, status: string) => `The run started at ${time} finished as ${status.toLowerCase()}.`,
  viewRun: "View run details and failures",
  historyHeading: "Run history",
  noRuns: "No migrations or dry runs have been run yet.",
  historyLabels: {
    started: "Started",
    type: "Type",
    options: "Users selected",
    status: "Status",
    users: "Users",
    subscriptions: "Subscriptions",
    details: "Details",
    view: "View",
    viewRunLabel: (time: string) => `run started at ${time}`
  },
  counts: {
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
    notFound: "No user found in OG CaTH with that email address or user ID",
    ambiguous: "More than one user has this email address. Search by user ID instead."
  },
  validation: {
    scopeRequired: "Select which users you want to migrate",
    lastSignedInFrom: dateMessages("from"),
    lastSignedInTo: dateMessages("to"),
    fromAfterTo: "The date users last signed in from must be the same as or before the date users last signed in to",
    individualRequired: "Enter an email address or user ID",
    individualTooLong: "Email address or user ID must be 254 characters or fewer",
    emailFormat: "Enter an email address in the correct format, like name@example.com",
    userIdFormat: "Enter a user ID in the correct format"
  }
};
