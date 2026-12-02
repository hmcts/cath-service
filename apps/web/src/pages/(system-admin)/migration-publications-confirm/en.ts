export const en = {
  pageTitle: "Check before you start the migration",
  back: "Back",
  selectionHeading: "What will be migrated",
  selection: {
    publicationsSelected: "Publications selected",
    artefacts: "Artefacts in OG CaTH",
    jsonPayloads: "JSON publications",
    flatFiles: "Flat files",
    payloadSize: "Total size of JSON publications and flat files, as OG CaTH records it",
    countedAt: "Counted in OG CaTH at"
  },
  generatedFilesHint:
    "These figures come from OG CaTH's list of publications. They count each artefact and its JSON publication or flat file only. Generated PDF and Excel files, and Welsh PDFs, are not counted and their size is not included, because OG CaTH lists them only inside each day's download: the run page counts them as the migration runs. Welsh PDFs are not migrated.",
  warning: "Publications already in AI CaTH are skipped, unless OG CaTH has received them again since, when they are updated.",
  warningIconText: "Warning",
  publicationHeading: "Publication in OG CaTH",
  publication: {
    artefactId: "OG CaTH artefact ID",
    listType: "List type",
    locationId: "Location ID",
    provenance: "Source system",
    type: "Type",
    sensitivity: "Sensitivity",
    language: "Language",
    contentDate: "Content date",
    displayFrom: "Display from",
    displayTo: "Display to",
    lastReceived: "Last received",
    expired: "Expired",
    notSet: "Not set"
  },
  mappingErrorsHeading: "This publication cannot be migrated as it is",
  filesHeading: "Expected files",
  filesCaption: "Files of this publication in OG CaTH",
  filesHint: "Only the JSON publication or flat file is listed. Any PDF, Excel file or Welsh PDF is found when the migration downloads that day's files.",
  file: {
    fileType: "File type",
    fileName: "File name",
    size: "Size"
  },
  fileTypes: {
    JSON: "JSON publication",
    FLAT_FILE: "Flat file"
  },
  confirmButton: "Confirm and start migration",
  cancelButton: "Cancel"
};
