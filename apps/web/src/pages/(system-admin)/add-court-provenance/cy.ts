import { courtMaintenanceCy } from "@hmcts/system-admin-pages";
import type { CourtStepPageContent } from "../court-maintenance/details-handlers.js";

export const cy: CourtStepPageContent = {
  ...courtMaintenanceCy,
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Do you want to add a provenance reference?']",
  caption: "[WELSH TRANSLATION REQUIRED: 'Add a court or tribunal']"
};
