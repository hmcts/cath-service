export const en = {
  // Audit Log List View
  listTitle: "Audit log viewer",
  tableHeaders: {
    timestamp: "Timestamp",
    email: "Email",
    action: "Action",
    view: "View"
  },
  tableCaption: "Audit log entries",
  timestampFormat: "Date (dd/mm/yyyy) Time (hh:mm:ss)",
  filters: {
    heading: "Filter",
    selectedFilters: "Selected filters",
    clearFilters: "Clear filters",
    applyFilters: "Apply filters",
    showFilters: "Show filters",
    hideFilters: "Hide filters",
    emailLabel: "Email",
    userIdLabel: "User ID",
    userIdHint: "Must be an exact match",
    dateLabel: "Filter date",
    dateHint: "For example, 27 3 2007",
    dayLabel: "Day",
    monthLabel: "Month",
    yearLabel: "Year",
    actionsLabel: "Actions"
  },
  viewLink: "View",
  noResults: "There are no audit log entries that match your filters",
  invalidDate: "Enter a valid date",
  invalidEmail: "Enter a valid email address",
  invalidUserId: "User ID must contain only letters, numbers and dashes",
  backToTop: "Back to top",
  // Shown in place of the actor for entries written by scheduled jobs
  scheduledJobLabel: "Scheduled job",

  // Audit Log Detail View
  detailTitle: "Audit log entry details",
  detailLabels: {
    userId: "User ID",
    email: "Email",
    role: "Role",
    provenance: "Provenance",
    action: "Action",
    details: "Details",
    timestamp: "Timestamp"
  },
  backToList: "Back to audit log list",
  entryNotFound: "Audit log entry could not be found",

  // Access Control
  accessDenied: "You do not have permission to access this service"
};
