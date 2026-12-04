import type { CourtSuccessPageContent } from "../court-maintenance/success-handlers.js";

export const cy: CourtSuccessPageContent = {
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Court added']",
  panelTitle: "[WELSH TRANSLATION REQUIRED: 'Court added']",
  locationIdText: (locationId: number) => `[WELSH TRANSLATION REQUIRED: 'Location ID: ${locationId}']`,
  noReferenceText:
    "[WELSH TRANSLATION REQUIRED: 'This court has no provenance reference yet, so lists from upstream systems cannot be matched to it. Add one with “Update a court or tribunal”.']",
  anotherCourtLinkText: "[WELSH TRANSLATION REQUIRED: 'Add another court']",
  anotherCourtLinkHref: "/add-court-details?new=true",
  backToReferenceDataText: "[WELSH TRANSLATION REQUIRED: 'Back to reference data']"
};
