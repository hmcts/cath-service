export const cy = {
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Test publications uploaded to OG CaTH']",
  back: "Yn ôl",
  intro: (court: string, time: string) =>
    `[WELSH TRANSLATION REQUIRED: 'OG CaTH's own test data for each list type was published to OG CaTH for'] ${court} [WELSH TRANSLATION REQUIRED: 'at'] ${time}. [WELSH TRANSLATION REQUIRED: 'Run a dry run for this court to check that AI CaTH accepts each publication without changing it.']`,
  courtName: "[WELSH TRANSLATION REQUIRED: 'Aldershot Justice Centre']",
  summary: (uploaded: number, total: number) => `${uploaded} [WELSH TRANSLATION REQUIRED: 'of'] ${total} [WELSH TRANSLATION REQUIRED: 'uploaded']`,
  resultsCaption: "[WELSH TRANSLATION REQUIRED: 'What happened to each list type']",
  headings: {
    listType: "[WELSH TRANSLATION REQUIRED: 'List type']",
    file: "[WELSH TRANSLATION REQUIRED: 'Test data file']",
    outcome: "[WELSH TRANSLATION REQUIRED: 'Outcome']",
    artefactId: "[WELSH TRANSLATION REQUIRED: 'OG CaTH artefact ID']",
    detail: "[WELSH TRANSLATION REQUIRED: 'Detail']"
  },
  outcomes: {
    UPLOADED: "[WELSH TRANSLATION REQUIRED: 'Uploaded']",
    REJECTED: "[WELSH TRANSLATION REQUIRED: 'Rejected by OG CaTH']",
    FETCH_FAILED: "[WELSH TRANSLATION REQUIRED: 'Test data could not be fetched']",
    UNAVAILABLE: "[WELSH TRANSLATION REQUIRED: 'OG CaTH could not be reached']"
  },
  rejectedDetail: (status: number, detail: string) => `HTTP ${status}${detail ? `: ${detail}` : ""}`,
  backToMigration: "[WELSH TRANSLATION REQUIRED: 'Back to Migrate publications']"
};
