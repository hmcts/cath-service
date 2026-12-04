import type { CourtSuccessPageContent } from "../court-maintenance/success-handlers.js";

export const en: CourtSuccessPageContent = {
  pageTitle: "Court updated",
  panelTitle: "Court updated",
  locationIdText: (locationId: number) => `Location ID: ${locationId}`,
  noReferenceText:
    "This court has no provenance reference yet, so lists from upstream systems cannot be matched to it. Add one with “Update a court or tribunal”.",
  anotherCourtLinkText: "Update another court",
  anotherCourtLinkHref: "/update-court-search",
  backToReferenceDataText: "Back to reference data"
};
