import type { CourtSuccessPageContent } from "../court-maintenance/success-handlers.js";

export const cy: CourtSuccessPageContent = {
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Court updated']",
  panelTitle: "[WELSH TRANSLATION REQUIRED: 'Court updated']",
  locationIdText: (locationId: number) => `[WELSH TRANSLATION REQUIRED: 'Location ID: ${locationId}']`,
  noReferenceText:
    "[WELSH TRANSLATION REQUIRED: 'This court has no provenance reference yet, so lists from upstream systems cannot be matched to it. Add one with “Update a court or tribunal”.']",
  anotherCourtLinkText: "[WELSH TRANSLATION REQUIRED: 'Update another court']",
  anotherCourtLinkHref: "/update-court-search",
  backToReferenceDataText: "[WELSH TRANSLATION REQUIRED: 'Back to reference data']"
};
