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
