export const en = {
  pageTitle: "Test publications uploaded to OG CaTH",
  back: "Back",
  intro: (court: string, time: string) =>
    `OG CaTH's own test data for each list type was published to OG CaTH for ${court} at ${time}, as a manual upload. Run a dry run for this court to check that AI CaTH accepts each publication without changing it.`,
  courtName: "Aldershot Justice Centre",
  summary: (uploaded: number, total: number) => `${uploaded} of ${total} uploaded`,
  resultsCaption: "What happened to each list type",
  headings: {
    listType: "List type",
    file: "Test data file",
    outcome: "Outcome",
    artefactId: "OG CaTH artefact ID",
    detail: "Detail"
  },
  outcomes: {
    UPLOADED: "Uploaded",
    REJECTED: "Rejected by OG CaTH",
    FETCH_FAILED: "Test data could not be fetched",
    UNAVAILABLE: "OG CaTH could not be reached"
  },
  rejectedDetail: (status: number, detail: string) => `HTTP ${status}${detail ? `: ${detail}` : ""}`,
  backToMigration: "Back to Migrate publications"
};
