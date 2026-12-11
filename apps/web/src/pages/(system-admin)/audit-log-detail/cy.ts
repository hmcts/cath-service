export const cy = {
  // Audit Log List View
  listTitle: "Gwelydd log archwilio",
  tableHeaders: {
    timestamp: "Amserlin",
    email: "E-bost",
    action: "Gweithred",
    view: "Gweld"
  },
  timestampFormat: "Dyddiad (dd/mm/yyyy) Amser (hh:mm:ss)",
  filters: {
    heading: "Hidlo",
    selectedFilters: "Hidlyddion a ddewiswyd",
    clearFilters: "Clirio hidlyddion",
    applyFilters: "Cymhwyso hidlyddion",
    emailLabel: "E-bost",
    userIdLabel: "ID Defnyddiwr",
    userIdHint: "Rhaid iddo fod yn union yr un fath",
    dateLabel: "Hidlo dyddiad",
    dateHint: "Er enghraifft, 27 3 2007",
    dayLabel: "Diwrnod",
    monthLabel: "Mis",
    yearLabel: "Blwyddyn",
    actionsLabel: "Gweithredoedd"
  },
  viewLink: "Gweld",
  noResults: "Nid oes unrhyw gofnodion log archwilio sy'n cyd-fynd â'ch hidlyddion",
  invalidDate: "Rhowch ddyddiad dilys",
  invalidEmail: "Rhowch gyfeiriad e-bost dilys",
  invalidUserId: "Rhaid i ID Defnyddiwr gynnwys llythrennau, rhifau a llinellau toriad yn unig",
  backToTop: "Yn ôl i'r brig",
  // Shown in place of the actor for entries written by scheduled jobs
  scheduledJobLabel: "[WELSH TRANSLATION REQUIRED: 'Scheduled job']",
  // Shown for the user ID, role and provenance of those entries, which have no user
  notApplicable: "[WELSH TRANSLATION REQUIRED: 'Not applicable']",

  // Audit Log Detail View
  detailTitle: "Manylion cofnod log archwilio",
  detailLabels: {
    userId: "ID Defnyddiwr",
    email: "E-bost",
    role: "Rôl",
    provenance: "Tarddiad",
    action: "Gweithred",
    details: "Manylion",
    timestamp: "Amserlin"
  },
  backToList: "Yn ôl",
  entryNotFound: "Ni ellid dod o hyd i gofnod log archwilio",

  // Access Control
  accessDenied: "Nid oes gennych ganiatâd i gael mynediad at y gwasanaeth hwn",
  detailTableCaption: "Audit log entry details"
};
