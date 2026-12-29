export const en = {
  statuses: {
    IN_PROGRESS: "In progress",
    COMPLETED: "Completed",
    COMPLETED_WITH_ERRORS: "Completed with errors",
    FAILED: "Failed"
  },
  dryRunTag: "Dry run",
  modes: {
    MIGRATE: "Migration",
    DRY_RUN: "Dry run"
  },
  triggers: {
    SCHEDULED: "Scheduled"
  },
  scopes: {
    ALL: "All users",
    DATE_RANGE: "Users who last signed in between dates",
    INDIVIDUAL: "Individual user"
  },
  areas: {
    USERS: "Users",
    REVERSE_USERS: "Reverse users",
    PUBLICATIONS: "Publications",
    SYNC_STATUS: "Sync status"
  },
  recordTypes: {
    USER: "User",
    SUBSCRIPTION: "Subscription",
    LIST_TYPE: "List type preference"
  },
  failureReasons: {
    UNMAPPED_ROLE: "Role has no equivalent in AI CaTH",
    UNMAPPED_PROVENANCE: "Sign-in provider has no equivalent in AI CaTH",
    USER_INVALID: "User record is incomplete or too long",
    USER_ID_CONFLICT: "User ID is already used by a different AI CaTH user",
    LOCATION_NOT_FOUND: "Location does not exist in AI CaTH",
    UNMAPPED_SEARCH_TYPE: "Subscription type has no equivalent in AI CaTH",
    SUBSCRIPTION_INVALID: "Subscription record is incomplete",
    LIST_TYPE_NOT_FOUND: "List type does not exist in AI CaTH",
    UNMAPPED_LANGUAGE: "List language has no equivalent in AI CaTH",
    WRITE_FAILED: "Could not be saved to AI CaTH"
  },
  skipReasons: {
    THIRD_PARTY: "Third-party account (not migrated, managed separately)",
    ALREADY_IN_AI_CATH: "Already in AI CaTH",
    NON_EMAIL_CHANNEL: "Non-email channel (API_COURTEL)",
    DUPLICATE_IN_OG_CATH: "Duplicate in OG CaTH",
    USER_NOT_MIGRATED: "User was not migrated"
  },
  stopReasons: {
    SOURCE_UNAVAILABLE: "OG CaTH could not be reached",
    SOURCE_UNAUTHORISED: "OG CaTH could not be reached: not authorised",
    THRESHOLD_EXCEEDED: "Stopped: too many failures",
    INTERRUPTED: "Interrupted",
    UNEXPECTED_ERROR: "Stopped: unexpected error",
    REQUESTER_NOT_OG_ADMIN: "Your account is not in OG CaTH, or is not an admin there. Sign in to OG CaTH, then run this again."
  },
  areaInProgress: {
    USERS: "users",
    REVERSE_USERS: "users back to OG CaTH",
    PUBLICATIONS: "publications",
    SYNC_STATUS: "sync status"
  },
  // Shared by every area's run page
  runPage: {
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
      users: "Users",
      subscriptions: "Subscriptions"
    },
    failuresHeading: "Failed records",
    noFailures: "No records failed.",
    downloadAllCsv: "Download all failures as CSV",
    failuresCount: (count: number) => `${count} failed records`,
    sectionSummary: (count: number) => (count === 1 ? "1 record" : `${count} records`),
    sectionCaption: (reason: string) => `Failed records: ${reason}`,
    downloadSectionCsv: "Download these failures as CSV",
    downloadSectionCsvHidden: (reason: string) => `: ${reason}`,
    sectionPaginationLabel: (reason: string) => `Pages of failed records: ${reason}`,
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
  },
  // Shared by every area's page: the run history table and the banners above the form
  history: {
    heading: "Run history",
    noRuns: "No migrations or dry runs have been run yet.",
    labels: {
      started: "Started",
      type: "Type",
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
    viewActiveRun: "View the migration in progress",
    latestRunProblem: "The latest run needs attention",
    latestRunFailed: (time: string, status: string) => `The run started at ${time} finished as ${status.toLowerCase()}.`,
    viewRun: "View run details and failures"
  },
  // The reverse migration (#1492): AI CaTH back to OG CaTH
  reverseUsers: {
    scopes: {
      ALL: "All records",
      DATE_RANGE: "Records created or changed between dates"
    },
    failureReasons: {
      UNMAPPED_PROVENANCE: "Sign-in provider has no equivalent in OG CaTH",
      USER_INVALID: "User record is incomplete or too long",
      OG_ACCOUNT_DUPLICATED: "OG CaTH has more than one account for this sign-in",
      LOCATION_NOT_FOUND: "Location does not exist in AI CaTH",
      UNMAPPED_SEARCH_TYPE: "Subscription type has no equivalent in OG CaTH",
      LIST_TYPE_NOT_FOUND: "List type does not exist in AI CaTH",
      LIST_TYPE_NOT_IN_OG_CATH: "List type does not exist in OG CaTH",
      UNMAPPED_LANGUAGE: "List language has no equivalent in OG CaTH",
      REJECTED_BY_OG_CATH: "OG CaTH rejected the record",
      WRITE_FAILED: "Could not be saved to OG CaTH"
    },
    skipReasons: {
      ADMIN_ACCOUNT: "Admin account (created by OG CaTH at sign-in)",
      ALREADY_IN_OG_CATH: "Already in OG CaTH and unchanged",
      NO_LONGER_IN_AI_CATH: "Removed from AI CaTH during the run",
      USER_NOT_MIGRATED: "User was not migrated"
    },
    userIdHeading: "AI CaTH user ID",
    sourceTotal: "Selected in AI CaTH",
    workbook: {
      headings: {
        status: "Status",
        change: "Change",
        aiUserId: "AI CaTH user ID",
        ogUserId: "OG CaTH user ID",
        userProvenance: "Sign-in provider",
        role: "AI CaTH role",
        reason: "Reason",
        datesUpdated: "OG CaTH dates updated",
        subscriptionsAdded: "Subscriptions added to OG CaTH",
        subscriptionsInOg: "Subscriptions already in OG CaTH",
        subscriptionsSkipped: "Subscriptions skipped",
        subscriptionsFailed: "Subscriptions failed",
        listTypesAdded: "List types added to OG CaTH",
        listLanguagesAdded: "List languages added to OG CaTH",
        listLanguagesRemoved: "List languages removed from OG CaTH",
        listTypesFailed: "List type preferences failed"
      },
      dryRunHeadings: {
        datesUpdated: "OG CaTH dates to be updated",
        subscriptionsAdded: "Subscriptions to be added to OG CaTH",
        listTypesAdded: "List types to be added to OG CaTH",
        listLanguagesAdded: "List languages to be added to OG CaTH",
        listLanguagesRemoved: "List languages to be removed from OG CaTH"
      },
      dateFields: {
        LAST_SIGNED_IN_DATE: "Last signed in",
        LAST_VERIFIED_DATE: "Last verified"
      }
    },
    notConfigured: "Migration to OG CaTH is not configured in this environment."
  },
  csvHeadings: {
    ogUserId: "OG CaTH user ID",
    recordType: "Record type",
    searchType: "Search type",
    searchValue: "Search value",
    reason: "Reason",
    detail: "Detail"
  },
  sourceUnreachable: "OG CaTH could not be reached. Try again later.",
  notConfigured: "Migration from OG CaTH is not configured in this environment.",
  userWorkbook: {
    headings: {
      status: "Status",
      change: "Change",
      ogUserId: "OG CaTH user ID",
      aiUserId: "AI CaTH user ID",
      userProvenance: "Sign-in provider",
      role: "OG CaTH role",
      reason: "Reason",
      detailsUpdated: "User details updated",
      differingFields: "User details that differ in AI CaTH (not updated)",
      subscriptionsAdded: "Subscriptions added",
      subscriptionsRemoved: "Subscriptions removed",
      subscriptionsInAi: "Subscriptions already in AI CaTH",
      subscriptionsSkipped: "Subscriptions skipped",
      subscriptionsFailed: "Subscriptions failed",
      listTypesAdded: "List types added",
      listTypesRemoved: "List types removed",
      listLanguagesAdded: "List languages added",
      listLanguagesRemoved: "List languages removed",
      listTypesFailed: "List type preferences failed"
    },
    dryRunHeadings: {
      detailsUpdated: "User details to be updated",
      subscriptionsAdded: "Subscriptions to be added",
      subscriptionsRemoved: "Subscriptions to be removed",
      listTypesAdded: "List types to be added",
      listTypesRemoved: "List types to be removed",
      listLanguagesAdded: "List languages to be added",
      listLanguagesRemoved: "List languages to be removed"
    },
    changes: {
      CREATED: "Created",
      UPDATED: "Updated",
      NO_CHANGE: "No change"
    },
    dryRunChanges: {
      CREATED: "To be created",
      UPDATED: "To be updated",
      NO_CHANGE: "No change"
    },
    outcomes: {
      NEW: "New user",
      EXISTING: "Existing user",
      SKIPPED: "Skipped",
      FAILED: "Failed"
    },
    differingFields: {
      EMAIL: "Email",
      FIRST_NAME: "First name",
      SURNAME: "Surname",
      ROLE: "Role"
    }
  },
  // Takes an area code or label; areaInProgress keeps "OG CaTH" in capitals
  alreadyRunning: (area: string, email: string, startedAt: string) =>
    `A migration of ${en.areaInProgress[area.toUpperCase() as keyof typeof en.areaInProgress] ?? area.toLowerCase()} is already in progress, started by ${email} at ${startedAt}.`,
  alreadyRunningScheduled: (area: string, startedAt: string) =>
    `A scheduled migration of ${en.areaInProgress[area.toUpperCase() as keyof typeof en.areaInProgress] ?? area.toLowerCase()} is already in progress, started at ${startedAt}.`,
  dateRange: (from: string, to: string) => `${from} to ${to}`,
  formatDateTime: (date: Date) =>
    date.toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }),
  formatDate: (isoDate: string) =>
    new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" })
};
