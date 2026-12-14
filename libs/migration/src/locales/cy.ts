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
  scopes: {
    ALL: "[WELSH TRANSLATION REQUIRED: 'All users']",
    DATE_RANGE: "[WELSH TRANSLATION REQUIRED: 'Users who last signed in between dates']",
    INDIVIDUAL: "[WELSH TRANSLATION REQUIRED: 'Individual user']"
  },
  areas: {
    USERS: "[WELSH TRANSLATION REQUIRED: 'Users']",
    REVERSE_USERS: "[WELSH TRANSLATION REQUIRED: 'Reverse users']",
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
    UNEXPECTED_ERROR: "[WELSH TRANSLATION REQUIRED: 'Stopped: unexpected error']",
    REQUESTER_NOT_OG_ADMIN: "[WELSH TRANSLATION REQUIRED: 'Your account is not in OG CaTH, or is not an admin there. Sign in to OG CaTH, then run this again.']"
  },
  areaInProgress: {
    USERS: "users",
    REVERSE_USERS: "users back to OG CaTH",
    PUBLICATIONS: "publications",
    SYNC_STATUS: "sync status"
  },
  runPage: {
    inProgressHint: "[WELSH TRANSLATION REQUIRED: 'This run is still in progress. Refresh the page to see the latest counts.']",
    refreshLink: "[WELSH TRANSLATION REQUIRED: 'Refresh']",
    talliesHeading: "[WELSH TRANSLATION REQUIRED: 'Counts']",
    talliesCaption: "[WELSH TRANSLATION REQUIRED: 'Records migrated, skipped and failed in this run']",
    tallies: {
      recordType: "[WELSH TRANSLATION REQUIRED: 'Record type']",
      sourceTotal: "[WELSH TRANSLATION REQUIRED: 'In OG CaTH']",
      migrated: "[WELSH TRANSLATION REQUIRED: 'Migrated']",
      wouldMigrate: "[WELSH TRANSLATION REQUIRED: 'Would migrate']",
      skipped: "[WELSH TRANSLATION REQUIRED: 'Skipped']",
      failed: "[WELSH TRANSLATION REQUIRED: 'Failed']",
      notCountedYet: "[WELSH TRANSLATION REQUIRED: 'Not counted yet']"
    },
    skipReasonsCaption: "[WELSH TRANSLATION REQUIRED: 'Why records were skipped']",
    skipReasonHeadings: {
      reason: "Rheswm",
      users: "[WELSH TRANSLATION REQUIRED: 'Users']",
      subscriptions: "[WELSH TRANSLATION REQUIRED: 'Subscriptions']"
    },
    failuresHeading: "[WELSH TRANSLATION REQUIRED: 'Failed records']",
    noFailures: "[WELSH TRANSLATION REQUIRED: 'No records failed.']",
    downloadAllCsv: "[WELSH TRANSLATION REQUIRED: 'Download all failures as CSV']",
    failuresCount: (count: number) => `[WELSH TRANSLATION REQUIRED: '${count} failed records']`,
    sectionSummary: (count: number) => (count === 1 ? "[WELSH TRANSLATION REQUIRED: '1 record']" : `[WELSH TRANSLATION REQUIRED: '${count} records']`),
    sectionCaption: (reason: string) => `[WELSH TRANSLATION REQUIRED: 'Failed records']: ${reason}`,
    downloadSectionCsv: "[WELSH TRANSLATION REQUIRED: 'Download these failures as CSV']",
    downloadSectionCsvHidden: (reason: string) => `: ${reason}`,
    sectionPaginationLabel: (reason: string) => `[WELSH TRANSLATION REQUIRED: 'Pages of failed records']: ${reason}`,
    accordion: {
      showAllSections: "[WELSH TRANSLATION REQUIRED: 'Show all sections']",
      hideAllSections: "[WELSH TRANSLATION REQUIRED: 'Hide all sections']",
      showSection: "[WELSH TRANSLATION REQUIRED: 'Show']",
      hideSection: "[WELSH TRANSLATION REQUIRED: 'Hide']",
      showSectionAriaLabel: "[WELSH TRANSLATION REQUIRED: 'Show this section']",
      hideSectionAriaLabel: "[WELSH TRANSLATION REQUIRED: 'Hide this section']"
    },
    paginationLabels: {
      previous: "Blaenorol",
      next: "Nesaf"
    }
  },
  history: {
    heading: "[WELSH TRANSLATION REQUIRED: 'Run history']",
    noRuns: "[WELSH TRANSLATION REQUIRED: 'No migrations or dry runs have been run yet.']",
    labels: {
      started: "[WELSH TRANSLATION REQUIRED: 'Started']",
      type: "Math",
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
    viewActiveRun: "[WELSH TRANSLATION REQUIRED: 'View the migration in progress']",
    latestRunProblem: "[WELSH TRANSLATION REQUIRED: 'The latest run needs attention']",
    latestRunFailed: (time: string, status: string) => `[WELSH TRANSLATION REQUIRED: 'The run started at ${time} finished as ${status.toLowerCase()}.']`,
    viewRun: "[WELSH TRANSLATION REQUIRED: 'View run details and failures']"
  },
  // The reverse migration (#1492): AI CaTH back to OG CaTH
  reverseUsers: {
    scopes: {
      ALL: "[WELSH TRANSLATION REQUIRED: 'All records']",
      DATE_RANGE: "[WELSH TRANSLATION REQUIRED: 'Records created or changed between dates']"
    },
    failureReasons: {
      UNMAPPED_PROVENANCE: "[WELSH TRANSLATION REQUIRED: 'Sign-in provider has no equivalent in OG CaTH']",
      USER_INVALID: "[WELSH TRANSLATION REQUIRED: 'User record is incomplete or too long']",
      OG_ACCOUNT_DUPLICATED: "[WELSH TRANSLATION REQUIRED: 'OG CaTH has more than one account for this sign-in']",
      LOCATION_NOT_FOUND: "[WELSH TRANSLATION REQUIRED: 'Location does not exist in AI CaTH']",
      UNMAPPED_SEARCH_TYPE: "[WELSH TRANSLATION REQUIRED: 'Subscription type has no equivalent in OG CaTH']",
      LIST_TYPE_NOT_FOUND: "[WELSH TRANSLATION REQUIRED: 'List type does not exist in AI CaTH']",
      LIST_TYPE_NOT_IN_OG_CATH: "[WELSH TRANSLATION REQUIRED: 'List type does not exist in OG CaTH']",
      UNMAPPED_LANGUAGE: "[WELSH TRANSLATION REQUIRED: 'List language has no equivalent in OG CaTH']",
      REJECTED_BY_OG_CATH: "[WELSH TRANSLATION REQUIRED: 'OG CaTH rejected the record']",
      WRITE_FAILED: "[WELSH TRANSLATION REQUIRED: 'Could not be saved to OG CaTH']"
    },
    skipReasons: {
      ADMIN_ACCOUNT: "[WELSH TRANSLATION REQUIRED: 'Admin account (created by OG CaTH at sign-in)']",
      ALREADY_IN_OG_CATH: "[WELSH TRANSLATION REQUIRED: 'Already in OG CaTH and unchanged']",
      NO_LONGER_IN_AI_CATH: "[WELSH TRANSLATION REQUIRED: 'Removed from AI CaTH during the run']",
      USER_NOT_MIGRATED: "[WELSH TRANSLATION REQUIRED: 'User was not migrated']"
    },
    userIdHeading: "[WELSH TRANSLATION REQUIRED: 'AI CaTH user ID']",
    sourceTotal: "[WELSH TRANSLATION REQUIRED: 'Selected in AI CaTH']",
    workbook: {
      headings: {
        status: "[WELSH TRANSLATION REQUIRED: 'Status']",
        change: "[WELSH TRANSLATION REQUIRED: 'Change']",
        aiUserId: "[WELSH TRANSLATION REQUIRED: 'AI CaTH user ID']",
        ogUserId: "[WELSH TRANSLATION REQUIRED: 'OG CaTH user ID']",
        userProvenance: "[WELSH TRANSLATION REQUIRED: 'Sign-in provider']",
        role: "[WELSH TRANSLATION REQUIRED: 'AI CaTH role']",
        reason: "[WELSH TRANSLATION REQUIRED: 'Reason']",
        datesUpdated: "[WELSH TRANSLATION REQUIRED: 'OG CaTH dates updated']",
        subscriptionsAdded: "[WELSH TRANSLATION REQUIRED: 'Subscriptions added to OG CaTH']",
        subscriptionsInOg: "[WELSH TRANSLATION REQUIRED: 'Subscriptions already in OG CaTH']",
        subscriptionsSkipped: "[WELSH TRANSLATION REQUIRED: 'Subscriptions skipped']",
        subscriptionsFailed: "[WELSH TRANSLATION REQUIRED: 'Subscriptions failed']",
        listTypesAdded: "[WELSH TRANSLATION REQUIRED: 'List types added to OG CaTH']",
        listLanguagesAdded: "[WELSH TRANSLATION REQUIRED: 'List languages added to OG CaTH']",
        listLanguagesRemoved: "[WELSH TRANSLATION REQUIRED: 'List languages removed from OG CaTH']",
        listTypesFailed: "[WELSH TRANSLATION REQUIRED: 'List type preferences failed']"
      },
      dryRunHeadings: {
        datesUpdated: "[WELSH TRANSLATION REQUIRED: 'OG CaTH dates to be updated']",
        subscriptionsAdded: "[WELSH TRANSLATION REQUIRED: 'Subscriptions to be added to OG CaTH']",
        listTypesAdded: "[WELSH TRANSLATION REQUIRED: 'List types to be added to OG CaTH']",
        listLanguagesAdded: "[WELSH TRANSLATION REQUIRED: 'List languages to be added to OG CaTH']",
        listLanguagesRemoved: "[WELSH TRANSLATION REQUIRED: 'List languages to be removed from OG CaTH']"
      },
      dateFields: {
        LAST_SIGNED_IN_DATE: "[WELSH TRANSLATION REQUIRED: 'Last signed in']",
        LAST_VERIFIED_DATE: "[WELSH TRANSLATION REQUIRED: 'Last verified']"
      }
    },
    notConfigured: "[WELSH TRANSLATION REQUIRED: 'Migration to OG CaTH is not configured in this environment.']"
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
    `[WELSH TRANSLATION REQUIRED: 'A migration of ${cy.areaInProgress[area.toUpperCase() as keyof typeof cy.areaInProgress] ?? area.toLowerCase()} is already in progress, started by ${email} at ${startedAt}.']`,
  dateRange: (from: string, to: string) => `${from} i ${to}`,
  formatDateTime: (date: Date) =>
    date.toLocaleString("cy-GB", { timeZone: "Europe/London", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }),
  formatDate: (isoDate: string) =>
    new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("cy-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" })
};
