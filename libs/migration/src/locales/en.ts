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
    UNEXPECTED_ERROR: "Stopped: unexpected error"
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
  alreadyRunning: (area: string, email: string, startedAt: string) =>
    `A migration of ${area.toLowerCase()} is already in progress, started by ${email} at ${startedAt}.`,
  alreadyRunningScheduled: (area: string, startedAt: string) =>
    `A scheduled migration of ${area.toLowerCase()} is already in progress, started at ${startedAt}.`,
  dateRange: (from: string, to: string) => `${from} to ${to}`,
  formatDateTime: (date: Date) =>
    date.toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }),
  formatDate: (isoDate: string) =>
    new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" })
};
