import { migrationCy } from "@hmcts/migration";

// The run page sections are shared with the reverse users run page
export const cy = {
  ...migrationCy.runPage,
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Migration run']",
  back: "Yn ôl",
  details: {
    type: "Math",
    usersSelected: "[WELSH TRANSLATION REQUIRED: 'Users selected']",
    status: "Statws",
    started: "[WELSH TRANSLATION REQUIRED: 'Started']",
    startedBy: "[WELSH TRANSLATION REQUIRED: 'Started by']",
    finished: "[WELSH TRANSLATION REQUIRED: 'Finished']",
    notFinished: "[WELSH TRANSLATION REQUIRED: 'Not finished yet']"
  }
};
