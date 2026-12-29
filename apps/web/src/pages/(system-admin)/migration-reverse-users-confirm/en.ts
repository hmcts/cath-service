export const en = {
  pageTitle: "Check before you start the reverse migration",
  back: "Back",
  selectionHeading: "What will be migrated back to OG CaTH",
  selection: {
    recordsSelected: "Records selected",
    users: "Users selected in AI CaTH",
    subscriptions: "Subscriptions selected in AI CaTH",
    wouldWrite: "Would be written to OG CaTH",
    fromDryRun: (users: number, subscriptions: number, time: string, email: string) =>
      `${users} ${users === 1 ? "user" : "users"} and ${subscriptions} ${subscriptions === 1 ? "subscription" : "subscriptions"}, from the dry run at ${time} by ${email}`
  },
  // "1 hour" is written out rather than built from DRY_RUN_MAX_AGE_MS, so it reads naturally in Welsh; a test keeps them in step
  gate: {
    NO_MATCHING_DRY_RUN: "You need to run a dry run with these options before you can start the reverse migration.",
    DRY_RUN_TOO_OLD: "The dry run with these options finished more than 1 hour ago. Run it again before you start the reverse migration.",
    MIGRATION_SINCE: "A reverse migration has started since the dry run with these options. Run a new dry run before you start the reverse migration.",
    backLink: "Go back and run a dry run"
  },
  warning:
    "This writes into OG CaTH, which is a live service. Users and subscriptions missing from OG CaTH are created, and users who differ are updated. Nothing is deleted.",
  warningIconText: "Warning",
  confirmButton: "Confirm and start reverse migration",
  cancelButton: "Cancel"
};
