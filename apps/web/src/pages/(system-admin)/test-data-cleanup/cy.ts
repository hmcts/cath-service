export const cy = {
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Test data clean-up']",
  intro:
    "[WELSH TRANSLATION REQUIRED: 'Find test data by prefix and check what matches. Nothing is deleted until you confirm and another System Admin approves your request.']",
  prefixLabel: "[WELSH TRANSLATION REQUIRED: 'Prefix']",
  prefixHint:
    "[WELSH TRANSLATION REQUIRED: 'Matches the start of user email addresses and provenance IDs, subscription search values, location, list type, region, jurisdiction and sub-jurisdiction names, media application names and emails, and third-party user names. Use at least 5 letters, numbers, hyphens or underscores.']",
  dataTypesLegend: "[WELSH TRANSLATION REQUIRED: 'Data types']",
  dataTypesHint:
    "[WELSH TRANSLATION REQUIRED: 'Leave blank to include every data type. Subscriptions of matching users, and publications and subscriptions of matching locations and list types, are always included.']",
  dateRangeHeading: "[WELSH TRANSLATION REQUIRED: 'Created date range (optional)']",
  dateRangeDescription:
    "[WELSH TRANSLATION REQUIRED: 'Publications are filtered on the date they were last received. Locations, regions, jurisdictions and sub-jurisdictions have no created date, so they are left out when you set a date.']",
  createdFromLegend: "[WELSH TRANSLATION REQUIRED: 'Created from']",
  createdToLegend: "[WELSH TRANSLATION REQUIRED: 'Created to']",
  dateHint: "Er enghraifft, 27 3 2026",
  dateParts: { day: "Diwrnod", month: "Mis", year: "Blwyddyn" },
  sourceSystemsLegend: "[WELSH TRANSLATION REQUIRED: 'Source systems']",
  sourceSystemsHint: "[WELSH TRANSLATION REQUIRED: 'Only publications are filtered by source system. Leave blank to include all.']",
  noSourceSystems: "[WELSH TRANSLATION REQUIRED: 'There are no publications, so there are no source systems to filter by.']",
  findButton: "[WELSH TRANSLATION REQUIRED: 'Find test data']",
  viewRequestsLink: "[WELSH TRANSLATION REQUIRED: 'View clean-up requests']",
  errorMessages: {
    "prefix-required": "[WELSH TRANSLATION REQUIRED: 'Enter a prefix']",
    "prefix-too-short": "[WELSH TRANSLATION REQUIRED: 'Prefix must be 5 characters or more']",
    "prefix-too-long": "[WELSH TRANSLATION REQUIRED: 'Prefix must be 100 characters or fewer']",
    "prefix-invalid-characters": "[WELSH TRANSLATION REQUIRED: 'Prefix must only include letters, numbers, hyphens and underscores']",
    "data-type-invalid": "[WELSH TRANSLATION REQUIRED: 'Select a data type from the list']",
    "created-from-invalid": "[WELSH TRANSLATION REQUIRED: 'Created from date must be a real date']",
    "created-to-invalid": "[WELSH TRANSLATION REQUIRED: 'Created to date must be a real date']",
    "created-from-after-to": "[WELSH TRANSLATION REQUIRED: 'Created from date must be the same as or before created to date']",
    "source-system-invalid": "[WELSH TRANSLATION REQUIRED: 'Select a source system from the list']",
    "source-system-with-parents": "[WELSH TRANSLATION REQUIRED: 'You cannot filter by source system when deleting locations or list types']"
  }
};
