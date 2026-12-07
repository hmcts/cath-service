import type { DatePart } from "@hmcts/migration";

const datePartNames: Record<DatePart, string> = { day: "diwrnod", month: "mis", year: "blwyddyn" };

const dateMessages = (name: "from" | "to") => ({
  required: `[WELSH TRANSLATION REQUIRED: 'Enter the date users last signed in ${name}']`,
  missingParts: (parts: DatePart[]) =>
    `[WELSH TRANSLATION REQUIRED: 'The date users last signed in ${name} must include a ${parts.map((part) => datePartNames[part]).join(" a ")}']`,
  invalid: `[WELSH TRANSLATION REQUIRED: 'The date users last signed in ${name} must be a real date']`,
  future: `[WELSH TRANSLATION REQUIRED: 'The date users last signed in ${name} must be today or in the past']`
});

export const cy = {
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Users (including subscriptions)']",
  back: "Yn ôl",
  errorSummaryTitle: "Mae yna broblem",
  summaryHeading: "Crynodeb",
  summary: {
    ogUsers: "[WELSH TRANSLATION REQUIRED: 'Users in OG CaTH']",
    ogSubscriptions: "[WELSH TRANSLATION REQUIRED: 'Subscriptions in OG CaTH']",
    aiUsers: "[WELSH TRANSLATION REQUIRED: 'Users in AI CaTH']",
    aiSubscriptions: "[WELSH TRANSLATION REQUIRED: 'Subscriptions in AI CaTH']",
    newData: "[WELSH TRANSLATION REQUIRED: 'New data available']",
    lastMigration: "[WELSH TRANSLATION REQUIRED: 'Last migration']",
    notCountedYet: "[WELSH TRANSLATION REQUIRED: 'Not counted yet. Run a dry run of all users.']",
    newDataNeedsDryRun: "[WELSH TRANSLATION REQUIRED: 'Run a dry run of all users to see what would be migrated']",
    noMigrationsYet: "[WELSH TRANSLATION REQUIRED: 'No migrations yet']",
    asAt: (count: number, time: string) => `${count} ([WELSH TRANSLATION REQUIRED: 'as at'] ${time})`,
    newDataFromDryRun: (users: number, subscriptions: number, time: string, email: string) =>
      `[WELSH TRANSLATION REQUIRED: '${users} users and ${subscriptions} subscriptions would be migrated, from the dry run of all users at ${time} by ${email}']`,
    lastMigrationValue: (time: string, email: string, status: string) => `[WELSH TRANSLATION REQUIRED: '${time} by ${email} (${status})']`,
    lastMigrationScheduledValue: (time: string, status: string) => `[WELSH TRANSLATION REQUIRED: '${time}, scheduled (${status})']`
  },
  formLegend: "[WELSH TRANSLATION REQUIRED: 'Which users do you want to migrate?']",
  dateRangeHint: "[WELSH TRANSLATION REQUIRED: 'Users who have never signed in are matched on the date their account was created.']",
  lastSignedInFromLegend: "O",
  lastSignedInToLegend: "I",
  dateHint: "Er enghraifft, 27 3 2026",
  individualQueryLabel: "[WELSH TRANSLATION REQUIRED: 'Email address or OG CaTH user ID']",
  dateParts: { day: "Diwrnod", month: "Mis", year: "Blwyddyn" },
  dryRunButton: "[WELSH TRANSLATION REQUIRED: 'Dry run']",
  startButton: "[WELSH TRANSLATION REQUIRED: 'Start migration']",
  dryRunHint:
    "[WELSH TRANSLATION REQUIRED: 'A dry run checks every selected record and reports what would be migrated, skipped or fail, without changing anything.']",
  viewActiveRun: "[WELSH TRANSLATION REQUIRED: 'View the migration in progress']",
  latestRunProblem: "[WELSH TRANSLATION REQUIRED: 'The latest run needs attention']",
  latestRunFailed: (time: string, status: string) => `[WELSH TRANSLATION REQUIRED: 'The run started at ${time} finished as ${status.toLowerCase()}.']`,
  viewRun: "[WELSH TRANSLATION REQUIRED: 'View run details and failures']",
  historyHeading: "[WELSH TRANSLATION REQUIRED: 'Run history']",
  noRuns: "[WELSH TRANSLATION REQUIRED: 'No migrations or dry runs have been run yet.']",
  historyLabels: {
    started: "[WELSH TRANSLATION REQUIRED: 'Started']",
    type: "Math",
    options: "[WELSH TRANSLATION REQUIRED: 'Users selected']",
    status: "Statws",
    users: "Defnyddwyr",
    subscriptions: "Tanysgrifiadau",
    details: "Manylion",
    view: "Gweld",
    viewRunLabel: (time: string) => `[WELSH TRANSLATION REQUIRED: 'run started at ${time}']`
  },
  counts: {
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
    notFound: "[WELSH TRANSLATION REQUIRED: 'No user found in OG CaTH with that email address or user ID']",
    ambiguous: "[WELSH TRANSLATION REQUIRED: 'More than one user has this email address. Search by user ID instead.']"
  },
  validation: {
    scopeRequired: "[WELSH TRANSLATION REQUIRED: 'Select which users you want to migrate']",
    lastSignedInFrom: dateMessages("from"),
    lastSignedInTo: dateMessages("to"),
    fromAfterTo: "[WELSH TRANSLATION REQUIRED: 'The date users last signed in from must be the same as or before the date users last signed in to']",
    individualRequired: "[WELSH TRANSLATION REQUIRED: 'Enter an email address or user ID']",
    individualTooLong: "[WELSH TRANSLATION REQUIRED: 'Email address or user ID must be 254 characters or fewer']",
    emailFormat: "[WELSH TRANSLATION REQUIRED: 'Enter an email address in the correct format, like name@example.com']",
    userIdFormat: "[WELSH TRANSLATION REQUIRED: 'Enter a user ID in the correct format']"
  }
};
