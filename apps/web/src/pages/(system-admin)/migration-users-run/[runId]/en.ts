import { migrationEn } from "@hmcts/migration";

// The run page sections are shared with the reverse users run page
export const en = {
  ...migrationEn.runPage,
  pageTitle: "Migration run",
  back: "Back",
  details: {
    type: "Type",
    usersSelected: "Users selected",
    status: "Status",
    started: "Started",
    startedBy: "Started by",
    finished: "Finished",
    notFinished: "Not finished yet"
  }
};
