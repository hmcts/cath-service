export const cy = {
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Check before you start the reverse migration']",
  back: "Yn ôl",
  selectionHeading: "[WELSH TRANSLATION REQUIRED: 'What will be migrated back to OG CaTH']",
  selection: {
    recordsSelected: "[WELSH TRANSLATION REQUIRED: 'Records selected']",
    users: "[WELSH TRANSLATION REQUIRED: 'Users selected in AI CaTH']",
    subscriptions: "[WELSH TRANSLATION REQUIRED: 'Subscriptions selected in AI CaTH']",
    wouldWrite: "[WELSH TRANSLATION REQUIRED: 'Would be written to OG CaTH']",
    fromDryRun: (users: number, subscriptions: number, time: string, email: string) =>
      `[WELSH TRANSLATION REQUIRED: '${users} users and ${subscriptions} subscriptions, from the dry run at ${time} by ${email}']`
  },
  gate: {
    NO_MATCHING_DRY_RUN: "[WELSH TRANSLATION REQUIRED: 'You need to run a dry run with these options before you can start the reverse migration.']",
    DRY_RUN_TOO_OLD:
      "[WELSH TRANSLATION REQUIRED: 'The dry run with these options finished more than 1 hour ago. Run it again before you start the reverse migration.']",
    MIGRATION_SINCE:
      "[WELSH TRANSLATION REQUIRED: 'A reverse migration has started since the dry run with these options. Run a new dry run before you start the reverse migration.']",
    backLink: "[WELSH TRANSLATION REQUIRED: 'Go back and run a dry run']"
  },
  warning:
    "[WELSH TRANSLATION REQUIRED: 'This writes into OG CaTH, which is a live service. Users and subscriptions missing from OG CaTH are created, and users who differ are updated. Nothing is deleted.']",
  warningIconText: "[WELSH TRANSLATION REQUIRED: 'Warning']",
  confirmButton: "[WELSH TRANSLATION REQUIRED: 'Confirm and start reverse migration']",
  cancelButton: "Canslo"
};
