import { migrationEn } from "@hmcts/migration";

// The run page sections are shared with the users run page; the source here is AI CaTH
export const en = {
  ...migrationEn.runPage,
  tallies: { ...migrationEn.runPage.tallies, sourceTotal: migrationEn.reverseUsers.sourceTotal },
  pageTitle: "Reverse migration run",
  back: "Back",
  details: {
    type: "Type",
    recordsSelected: "Records selected",
    started: "Started",
    startedBy: "Started by",
    finished: "Finished",
    notFinished: "Not finished yet"
  }
};
