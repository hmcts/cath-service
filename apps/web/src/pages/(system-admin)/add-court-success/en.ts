import type { CourtSuccessPageContent } from "../court-maintenance/success-handlers.js";

export const en: CourtSuccessPageContent = {
  pageTitle: "Court added",
  panelTitle: "Court added",
  locationIdText: (locationId: number) => `Location ID: ${locationId}`,
  noReferenceText:
    "This court has no provenance reference yet, so lists from upstream systems cannot be matched to it. Add one with “Update a court or tribunal”.",
  anotherCourtLinkText: "Add another court",
  anotherCourtLinkHref: "/add-court-details?new=true",
  backToReferenceDataText: "Back to reference data"
};
