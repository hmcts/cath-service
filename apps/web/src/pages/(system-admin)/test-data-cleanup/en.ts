export const en = {
  pageTitle: "Test data clean-up",
  intro: "Find test data by prefix and check what matches. Nothing is deleted until you confirm and another System Admin approves your request.",
  prefixLabel: "Prefix",
  prefixHint:
    "Matches the start of user email addresses and provenance IDs, subscription search values, location, list type, region, jurisdiction and sub-jurisdiction names, media application names and emails, and third-party user names. Use at least 5 letters, numbers, hyphens or underscores.",
  dataTypesLegend: "Data types",
  dataTypesHint:
    "Leave blank to include every data type. Subscriptions of matching users, and publications and subscriptions of matching locations and list types, are always included.",
  dateRangeHeading: "Created date range (optional)",
  dateRangeDescription:
    "Publications are filtered on the date they were last received. Locations, regions, jurisdictions and sub-jurisdictions have no created date, so they are left out when you set a date.",
  createdFromLegend: "Created from",
  createdToLegend: "Created to",
  dateHint: "For example, 27 3 2026",
  dateParts: { day: "Day", month: "Month", year: "Year" },
  sourceSystemsLegend: "Source systems",
  sourceSystemsHint: "Only publications are filtered by source system. Leave blank to include all.",
  noSourceSystems: "There are no publications, so there are no source systems to filter by.",
  findButton: "Find test data",
  viewRequestsLink: "View clean-up requests",
  errorMessages: {
    "prefix-required": "Enter a prefix",
    "prefix-too-short": "Prefix must be 5 characters or more",
    "prefix-too-long": "Prefix must be 100 characters or fewer",
    "prefix-invalid-characters": "Prefix must only include letters, numbers, hyphens and underscores",
    "data-type-invalid": "Select a data type from the list",
    "created-from-invalid": "Created from date must be a real date",
    "created-to-invalid": "Created to date must be a real date",
    "created-from-after-to": "Created from date must be the same as or before created to date",
    "source-system-invalid": "Select a source system from the list",
    "source-system-with-parents": "You cannot filter by source system when deleting locations or list types"
  }
};
