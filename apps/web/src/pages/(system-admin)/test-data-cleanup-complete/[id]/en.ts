export const en = {
  pageTitle: "Test data clean-up complete",
  panelBody: (total: number) => `${total} ${total === 1 ? "record" : "records"} deleted`,
  pageTitleWithErrors: "Test data clean-up completed with errors",
  withErrorsWarning: "Some records were not deleted. Check the problems below, then raise a new request to finish the clean-up.",
  deletedHeading: "Records deleted",
  filesHeading: "Files deleted",
  files: {
    artefact: "Uploaded publication files",
    publications: "Generated PDF and Excel files"
  },
  problemsHeading: "Problems",
  skippedStep: "Not deleted, because some publication files could not be deleted",
  filesFailed: "Files could not be deleted for publication",
  viewRequestLink: "View the request",
  viewRequestsLink: "View all clean-up requests"
};
