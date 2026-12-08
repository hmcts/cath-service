export const cy = {
  statuses: {
    IN_PROGRESS: "[WELSH TRANSLATION REQUIRED: 'In progress']",
    COMPLETED: "[WELSH TRANSLATION REQUIRED: 'Completed']",
    COMPLETED_WITH_ERRORS: "[WELSH TRANSLATION REQUIRED: 'Completed with errors']",
    FAILED: "[WELSH TRANSLATION REQUIRED: 'Failed']"
  },
  dryRunTag: "[WELSH TRANSLATION REQUIRED: 'Dry run']",
  modes: {
    MIGRATE: "[WELSH TRANSLATION REQUIRED: 'Migration']",
    DRY_RUN: "[WELSH TRANSLATION REQUIRED: 'Dry run']"
  },
  triggers: {
    SCHEDULED: "[WELSH TRANSLATION REQUIRED: 'Scheduled']"
  },
  scopes: {
    ALL: "[WELSH TRANSLATION REQUIRED: 'All users']",
    DATE_RANGE: "[WELSH TRANSLATION REQUIRED: 'Users who last signed in between dates']",
    INDIVIDUAL: "[WELSH TRANSLATION REQUIRED: 'Individual user']"
  },
  areas: {
    USERS: "[WELSH TRANSLATION REQUIRED: 'Users']",
    PUBLICATIONS: "[WELSH TRANSLATION REQUIRED: 'Publications']",
    SYNC_STATUS: "[WELSH TRANSLATION REQUIRED: 'Sync status']"
  },
  recordTypes: {
    USER: "[WELSH TRANSLATION REQUIRED: 'User']",
    SUBSCRIPTION: "[WELSH TRANSLATION REQUIRED: 'Subscription']",
    LIST_TYPE: "[WELSH TRANSLATION REQUIRED: 'List type preference']"
  },
  failureReasons: {
    UNMAPPED_ROLE: "[WELSH TRANSLATION REQUIRED: 'Role has no equivalent in AI CaTH']",
    UNMAPPED_PROVENANCE: "[WELSH TRANSLATION REQUIRED: 'Sign-in provider has no equivalent in AI CaTH']",
    USER_INVALID: "[WELSH TRANSLATION REQUIRED: 'User record is incomplete or too long']",
    USER_ID_CONFLICT: "[WELSH TRANSLATION REQUIRED: 'User ID is already used by a different AI CaTH user']",
    LOCATION_NOT_FOUND: "[WELSH TRANSLATION REQUIRED: 'Location does not exist in AI CaTH']",
    UNMAPPED_SEARCH_TYPE: "[WELSH TRANSLATION REQUIRED: 'Subscription type has no equivalent in AI CaTH']",
    SUBSCRIPTION_INVALID: "[WELSH TRANSLATION REQUIRED: 'Subscription record is incomplete']",
    LIST_TYPE_NOT_FOUND: "[WELSH TRANSLATION REQUIRED: 'List type does not exist in AI CaTH']",
    UNMAPPED_LANGUAGE: "[WELSH TRANSLATION REQUIRED: 'List language has no equivalent in AI CaTH']",
    WRITE_FAILED: "[WELSH TRANSLATION REQUIRED: 'Could not be saved to AI CaTH']"
  },
  skipReasons: {
    THIRD_PARTY: "[WELSH TRANSLATION REQUIRED: 'Third-party account (not migrated, managed separately)']",
    ALREADY_IN_AI_CATH: "[WELSH TRANSLATION REQUIRED: 'Already in AI CaTH']",
    NON_EMAIL_CHANNEL: "[WELSH TRANSLATION REQUIRED: 'Non-email channel (API_COURTEL)']",
    DUPLICATE_IN_OG_CATH: "[WELSH TRANSLATION REQUIRED: 'Duplicate in OG CaTH']",
    USER_NOT_MIGRATED: "[WELSH TRANSLATION REQUIRED: 'User was not migrated']"
  },
  stopReasons: {
    SOURCE_UNAVAILABLE: "[WELSH TRANSLATION REQUIRED: 'OG CaTH could not be reached']",
    SOURCE_UNAUTHORISED: "[WELSH TRANSLATION REQUIRED: 'OG CaTH could not be reached: not authorised']",
    THRESHOLD_EXCEEDED: "[WELSH TRANSLATION REQUIRED: 'Stopped: too many failures']",
    INTERRUPTED: "[WELSH TRANSLATION REQUIRED: 'Interrupted']",
    UNEXPECTED_ERROR: "[WELSH TRANSLATION REQUIRED: 'Stopped: unexpected error']"
  },
  csvHeadings: {
    ogUserId: "[WELSH TRANSLATION REQUIRED: 'OG CaTH user ID']",
    recordType: "[WELSH TRANSLATION REQUIRED: 'Record type']",
    searchType: "[WELSH TRANSLATION REQUIRED: 'Search type']",
    searchValue: "[WELSH TRANSLATION REQUIRED: 'Search value']",
    reason: "Rheswm",
    detail: "[WELSH TRANSLATION REQUIRED: 'Detail']"
  },
  sourceUnreachable: "[WELSH TRANSLATION REQUIRED: 'OG CaTH could not be reached. Try again later.']",
  notConfigured: "[WELSH TRANSLATION REQUIRED: 'Migration from OG CaTH is not configured in this environment.']",
  userWorkbook: {
    headings: {
      status: "[WELSH TRANSLATION REQUIRED: 'Status']",
      change: "[WELSH TRANSLATION REQUIRED: 'Change']",
      ogUserId: "[WELSH TRANSLATION REQUIRED: 'OG CaTH user ID']",
      aiUserId: "[WELSH TRANSLATION REQUIRED: 'AI CaTH user ID']",
      userProvenance: "[WELSH TRANSLATION REQUIRED: 'Sign-in provider']",
      role: "[WELSH TRANSLATION REQUIRED: 'OG CaTH role']",
      reason: "[WELSH TRANSLATION REQUIRED: 'Reason']",
      detailsUpdated: "[WELSH TRANSLATION REQUIRED: 'User details updated']",
      differingFields: "[WELSH TRANSLATION REQUIRED: 'User details that differ in AI CaTH (not updated)']",
      subscriptionsAdded: "[WELSH TRANSLATION REQUIRED: 'Subscriptions added']",
      subscriptionsRemoved: "[WELSH TRANSLATION REQUIRED: 'Subscriptions removed']",
      subscriptionsInAi: "[WELSH TRANSLATION REQUIRED: 'Subscriptions already in AI CaTH']",
      subscriptionsSkipped: "[WELSH TRANSLATION REQUIRED: 'Subscriptions skipped']",
      subscriptionsFailed: "[WELSH TRANSLATION REQUIRED: 'Subscriptions failed']",
      listTypesAdded: "[WELSH TRANSLATION REQUIRED: 'List types added']",
      listTypesRemoved: "[WELSH TRANSLATION REQUIRED: 'List types removed']",
      listLanguagesAdded: "[WELSH TRANSLATION REQUIRED: 'List languages added']",
      listLanguagesRemoved: "[WELSH TRANSLATION REQUIRED: 'List languages removed']",
      listTypesFailed: "[WELSH TRANSLATION REQUIRED: 'List type preferences failed']"
    },
    dryRunHeadings: {
      detailsUpdated: "[WELSH TRANSLATION REQUIRED: 'User details to be updated']",
      subscriptionsAdded: "[WELSH TRANSLATION REQUIRED: 'Subscriptions to be added']",
      subscriptionsRemoved: "[WELSH TRANSLATION REQUIRED: 'Subscriptions to be removed']",
      listTypesAdded: "[WELSH TRANSLATION REQUIRED: 'List types to be added']",
      listTypesRemoved: "[WELSH TRANSLATION REQUIRED: 'List types to be removed']",
      listLanguagesAdded: "[WELSH TRANSLATION REQUIRED: 'List languages to be added']",
      listLanguagesRemoved: "[WELSH TRANSLATION REQUIRED: 'List languages to be removed']"
    },
    changes: {
      CREATED: "[WELSH TRANSLATION REQUIRED: 'Created']",
      UPDATED: "[WELSH TRANSLATION REQUIRED: 'Updated']",
      NO_CHANGE: "[WELSH TRANSLATION REQUIRED: 'No change']"
    },
    dryRunChanges: {
      CREATED: "[WELSH TRANSLATION REQUIRED: 'To be created']",
      UPDATED: "[WELSH TRANSLATION REQUIRED: 'To be updated']",
      NO_CHANGE: "[WELSH TRANSLATION REQUIRED: 'No change']"
    },
    outcomes: {
      NEW: "[WELSH TRANSLATION REQUIRED: 'New user']",
      EXISTING: "[WELSH TRANSLATION REQUIRED: 'Existing user']",
      SKIPPED: "[WELSH TRANSLATION REQUIRED: 'Skipped']",
      FAILED: "[WELSH TRANSLATION REQUIRED: 'Failed']"
    },
    differingFields: {
      EMAIL: "[WELSH TRANSLATION REQUIRED: 'Email']",
      FIRST_NAME: "[WELSH TRANSLATION REQUIRED: 'First name']",
      SURNAME: "[WELSH TRANSLATION REQUIRED: 'Surname']",
      ROLE: "[WELSH TRANSLATION REQUIRED: 'Role']"
    }
  },
  alreadyRunning: (area: string, email: string, startedAt: string) =>
    `[WELSH TRANSLATION REQUIRED: 'A migration of ${area.toLowerCase()} is already in progress, started by ${email} at ${startedAt}.']`,
  alreadyRunningScheduled: (area: string, startedAt: string) =>
    `[WELSH TRANSLATION REQUIRED: 'A scheduled migration of ${area.toLowerCase()} is already in progress, started at ${startedAt}.']`,
  dateRange: (from: string, to: string) => `${from} i ${to}`,
  formatDateTime: (date: Date) =>
    date.toLocaleString("cy-GB", { timeZone: "Europe/London", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }),
  formatDate: (isoDate: string) =>
    new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("cy-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" })
};
