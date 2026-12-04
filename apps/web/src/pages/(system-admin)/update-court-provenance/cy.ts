import { courtMaintenanceCy } from "@hmcts/system-admin-pages";
import type { CourtStepPageContent } from "../court-maintenance/details-handlers.js";

export const cy: CourtStepPageContent = {
  ...courtMaintenanceCy,
  pageTitle: "[WELSH TRANSLATION REQUIRED: 'Provenance reference']",
  caption: "[WELSH TRANSLATION REQUIRED: 'Update a court or tribunal']"
};
