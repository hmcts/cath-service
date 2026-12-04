export const cy = {
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Test data clean-up complete']",
  panelBody: (total: number) => `[WELSH TRANSLATION REQUIRED: '${total} ${total === 1 ? "record" : "records"} deleted']`,
  pageTitleWithErrors: "[WELSH TRANSLATION REQUIRED: 'Test data clean-up completed with errors']",
  withErrorsWarning:
    "[WELSH TRANSLATION REQUIRED: 'Some records were not deleted. Check the problems below, then raise a new request to finish the clean-up.']",
  deletedHeading: "[WELSH TRANSLATION REQUIRED: 'Records deleted']",
  filesHeading: "[WELSH TRANSLATION REQUIRED: 'Files deleted']",
  files: {
    artefact: "[WELSH TRANSLATION REQUIRED: 'Uploaded publication files']",
    publications: "[WELSH TRANSLATION REQUIRED: 'Generated PDF and Excel files']"
  },
  problemsHeading: "Problemau",
  skippedStep: "[WELSH TRANSLATION REQUIRED: 'Not deleted, because some publication files could not be deleted']",
  filesFailed: "[WELSH TRANSLATION REQUIRED: 'Files could not be deleted for publication']",
  viewRequestLink: "[WELSH TRANSLATION REQUIRED: 'View the request']",
  viewRequestsLink: "[WELSH TRANSLATION REQUIRED: 'View all clean-up requests']"
};
