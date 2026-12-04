import { migrationCy } from "@hmcts/migration";

export const cy = {
  ...migrationCy.runPage,
  tallies: { ...migrationCy.runPage.tallies, sourceTotal: migrationCy.reverseUsers.sourceTotal },
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Reverse migration run']",
  back: "Yn ôl",
  details: {
    type: "Math",
    recordsSelected: "[WELSH TRANSLATION REQUIRED: 'Records selected']",
    started: "[WELSH TRANSLATION REQUIRED: 'Started']",
    startedBy: "[WELSH TRANSLATION REQUIRED: 'Started by']",
    finished: "[WELSH TRANSLATION REQUIRED: 'Finished']",
    notFinished: "[WELSH TRANSLATION REQUIRED: 'Not finished yet']"
  }
};
