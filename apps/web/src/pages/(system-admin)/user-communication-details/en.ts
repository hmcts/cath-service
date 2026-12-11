export const en = {
  addTitle: "Add a user communication",
  changeTitle: "Change user communication",
  typeLegend: "Who should see this communication?",
  rolesLegend: "Select the user roles",
  provenancesLegend: "Select the sign-in providers",
  locationIdsLabel: "Location IDs",
  locationIdsHint: "Enter one or more location IDs, separated by commas",
  subJurisdictionsLegend: "Select the jurisdictions",
  messageLabel: "Message in English",
  welshMessageLabel: "Message in Welsh (optional)",
  welshMessageHint: "If you leave this blank, Welsh users will see the English message",
  characterCount: {
    textareaDescription: "You can enter up to %{count} characters",
    underLimit: { one: "You have %{count} character remaining", other: "You have %{count} characters remaining" },
    atLimit: "You have 0 characters remaining",
    overLimit: { one: "You have %{count} character too many", other: "You have %{count} characters too many" }
  },
  addButton: "Save communication",
  changeButton: "Save changes",
  cancelLink: "Cancel",
  errorSummaryTitle: "There is a problem",
  errorMessages: {
    typeRequired: "Select who should see this communication",
    rolesRequired: "Select at least one user role",
    provenancesRequired: "Select at least one sign-in provider",
    locationsRequired: "Enter at least one location ID",
    locationsInvalid: "Location IDs must be numbers, separated by commas",
    locationsNotFound: "No court or tribunal found for location ID {ids}",
    subJurisdictionsRequired: "Select at least one jurisdiction",
    subJurisdictionsNotFound: "A selected jurisdiction no longer exists. Select the jurisdictions again",
    messageRequired: "Enter a message in English",
    messageTooLong: "Message in English must be 1,000 characters or fewer",
    welshMessageTooLong: "Message in Welsh must be 1,000 characters or fewer"
  }
};
