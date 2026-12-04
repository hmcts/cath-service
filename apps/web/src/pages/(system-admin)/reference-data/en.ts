export const en = {
  title: "What do you want to do?",
  backLink: "/system-admin-dashboard",
  options: [
    {
      value: "upload-reference-data",
      label: "Upload Reference Data",
      description: "Upload CSV location reference data",
      href: "/reference-data-upload"
    },
    {
      value: "manage-region-data",
      label: "Manage Region Data",
      description: "View, update and remove region data",
      href: "/region-data"
    },
    {
      value: "manage-location-jurisdiction-data",
      label: "Manage Location Jurisdiction and Region Data",
      description: "View and update location jurisdiction and region data",
      href: "/location-jurisdiction-search"
    },
    {
      value: "manage-location-metadata",
      label: "Manage Location Metadata",
      description: "View, update and remove location metadata",
      href: "/location-metadata-search"
    },
    {
      value: "add-court",
      label: "Add a court or tribunal",
      description: "Add one court or tribunal without uploading a CSV file",
      href: "/add-court-details?new=true"
    },
    {
      value: "update-court",
      label: "Update a court or tribunal",
      description: "Change the details of one court or tribunal",
      href: "/update-court-search"
    }
  ],
  continueButtonText: "Continue",
  errorSummaryTitle: "There is a problem",
  noSelectionError: "Please select one option"
};
